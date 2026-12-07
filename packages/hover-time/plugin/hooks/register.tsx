// A long session gives no sense of when anything happened: the transcript
// shows no times, so "how long ago did I ask that" or "was this reply before
// or after lunch" means scrolling for clues or asking. This mod shows the time
// each row was written, as a dim stamp on the blank line above it, only while
// the pointer is over it, so the transcript is unchanged otherwise. A tool
// call's stamp also says how long the call ran.
//
// Every row the transcript draws is stamped: prompts and other user-side
// messages, every block of a reply, tool calls, folded runs of tool calls,
// slash-command output and the startup notices under the logo.
//
// The render props carry no time, so the mod keeps its own:
// - A `session.append` hook records when each prompt and reply row is stored,
//   by the row's uuid, and a `tool.call` hook when each call starts and ends,
//   by its tool_use_id.
// - Rows loaded by --resume never pass those hooks; their times are read from
//   the transcript file: each row's `timestamp`, under its uuid, a reply's
//   API `message.id`, and the id of each tool_use block in it (a tool_result
//   block's row gives the call's end). A row is drawn under its "message id",
//   which may be the row's uuid or the API message id: both are looked up.
// - A slash command's output is not in the transcript under an id the row is
//   drawn with, so it takes the time it is first drawn; rows first drawn in the
//   burst after the mod loads (a resume, a reload) are old, so they get none
//   rather than a wrong one.
// - The startup notices are all written as the session starts.
//
// Claude Code still draws each row (`await next(e)`): the hook only wraps it in
// a keyed Box, which makes the row a hover scope, and adds the stamp as an
// absolute Box over the row's own top line. It is not placed above the row,
// where the row's site would cut it off.
import { atom, read, update } from 'claude-code'
import type { Register } from 'claude-code'

import type { Times } from '../types'

const times = atom({ plugin: 'hover-time', key: 'times' } as const, {} as Times)
const ends = atom({ plugin: 'hover-time', key: 'ends' } as const, {} as Times)
const started = atom({ plugin: 'hover-time', key: 'started' } as const, 0)

// How many live times are kept; older rows fall back to the transcript.
const KEEP = 1000
// The transcript is read again for a row it lacks at most this often.
const REREAD_MS = 2000
// Cells before a row's text: the reply's bullet or the prompt's mark, and a space.
const GUTTER = 2
// Rows first drawn this soon after the mod loads are taken as old rows being
// drawn again, not new ones.
const SETTLE_MS = 5000

/**
 * How far above a row its stamp goes. Most rows open with a blank line of
 * their own, which holds it (0). Slash-command output opens on its text, under
 * the `/command args` echo, so its stamp goes on the blank line above the echo:
 * one line above each line the echo takes at `columns` wide.
 */
export function stampTop(component: string, command = '', args = '', columns?: number): number {
  if (component !== 'CommandOutput') return 0
  const echo = GUTTER + 1 + command.length + (args === '' ? 0 : 1 + args.length)
  const lines = columns !== undefined && columns > 0 ? Math.max(1, Math.ceil(echo / columns)) : 1
  return -(lines + 1)
}

const pad = (n: number) => String(n).padStart(2, '0')

/** `2026-12-07 14.02`: the date and time, in local time. */
export function stamp(ms: number): string {
  const d = new Date(ms)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}.${pad(d.getMinutes())}`
}

// The terminal draws every character at one size, so the stamp is written in
// subscript characters, which most fonts draw shorter and lower in the cell.
// The date's hyphens become subscript minus signs; there is no subscript
// full stop or space, so those stay as they are.
const SUB: Record<string, string> = Object.fromEntries(
  [...'0123456789'].map((c, k) => [c, String.fromCodePoint(0x2080 + k)]).concat([
    ['-', '₋'],
    ['s', 'ₛ'],
    ['m', 'ₘ'],
    ['h', 'ₕ'],
  ]),
)

/** `₂₀₂₆₋₁₂₋₀₇ ₁₄.₀₂`: digits, hyphens and a duration's s, m and h in subscript. */
export function subscript(text: string): string {
  return [...text].map(c => SUB[c] ?? c).join('')
}

/** How long something ran: `0.4s`, `12s`, `3m 05s`, `1h 02m`. */
export function duration(ms: number): string {
  if (ms < 10_000) return `${(Math.max(0, ms) / 1000).toFixed(1)}s`
  const s = Math.round(ms / 1000)
  if (s < 60) return `${s}s`
  if (s < 3600) return `${Math.floor(s / 60)}m ${pad(s % 60)}s`
  return `${Math.floor(s / 3600)}h ${pad(Math.floor((s % 3600) / 60))}m`
}

type Block = { type?: unknown; id?: unknown; tool_use_id?: unknown }

/**
 * Times from a transcript's JSONL. `starts`: each row's `uuid`, a reply's API
 * `message.id` and each tool_use block's id, mapped to the row's `timestamp`;
 * an id seen on several rows takes the first. `ends`: each tool_result
 * block's `tool_use_id`, mapped to the time of the row that carries it.
 */
export function transcriptTimes(jsonl: string): { starts: Map<string, number>; ends: Map<string, number> } {
  const starts = new Map<string, number>()
  const ends = new Map<string, number>()
  for (const line of jsonl.split('\n')) {
    if (line.trim() === '') continue
    let row: { uuid?: unknown; timestamp?: unknown; message?: { id?: unknown; content?: unknown } }
    try {
      row = JSON.parse(line)
    } catch {
      continue
    }
    const at = typeof row.timestamp === 'string' ? Date.parse(row.timestamp) : NaN
    if (Number.isNaN(at)) continue
    const content = Array.isArray(row.message?.content) ? (row.message?.content as Block[]) : []
    const ids = [row.uuid, row.message?.id, ...content.filter(b => b?.type === 'tool_use').map(b => b.id)]
    for (const id of ids) if (typeof id === 'string' && !starts.has(id)) starts.set(id, at)
    for (const b of content) {
      if (b?.type === 'tool_result' && typeof b.tool_use_id === 'string' && !ends.has(b.tool_use_id)) {
        ends.set(b.tool_use_id, at)
      }
    }
  }
  return { starts, ends }
}

const keep = (t: Times, id: string, at: number): Times =>
  Object.fromEntries([...Object.entries(t).filter(([k]) => k !== id).slice(-(KEEP - 1)), [id, at]])

export const register: Register = on => {
  const loadedAt = Date.now()
  // The transcript's times, read when a drawn row has no live time.
  let fromFile = transcriptTimes('')
  let readAt = 0
  // When each row with no other time (slash-command output) was first drawn.
  const firstSeen = new Map<string, number>()

  // The transcript's times for a row, reading the file again when it lacks the
  // row, at most once every REREAD_MS.
  const fileTimes = async (
    transcriptPath: () => Promise<string>,
    readFile: (path: string) => Promise<unknown>,
    id: string,
  ) => {
    if (!fromFile.starts.has(id) && Date.now() - readAt >= REREAD_MS) {
      readAt = Date.now()
      const path = await transcriptPath()
      const jsonl = path === '' ? '' : await readFile(path).catch(() => '')
      if (typeof jsonl === 'string' && jsonl !== '') fromFile = transcriptTimes(jsonl)
    }
    return { at: fromFile.starts.get(id), end: fromFile.ends.get(id) }
  }

  on('session.start', async ($, e, next) => {
    const result = await next(e)
    // A reload runs this again; the session started at the first run.
    if ((await read($, started)) === 0) await update($, started, () => loadedAt)
    return result
  })

  on('session.append', async ($, e, next) => {
    const result = await next(e)
    if (e.agentId === undefined && (e.message.type === 'user' || e.message.type === 'assistant')) {
      const at = Date.now()
      await update($, times, t => keep(t, e.uuid, at))
    }
    return result
  }).catch(($, e, next) =>
    // A failure here must never stop a row being stored; at worst it has no stamp.
    next(e),
  )

  on('tool.call', async ($, e, next) => {
    const id = e.tool_use_id
    await update($, times, t => keep(t, id, Date.now()))
    const result = await next(e)
    await update($, ends, t => keep(t, id, Date.now()))
    return result
  }).catch(($, e, next) =>
    // A failure here must never stop or change a tool call; at worst no stamp.
    next(e),
  )

  on(
    'ui.render',
    { component: ['UserMessage', 'AssistantMessage', 'ToolUse', 'ToolGroup', 'CommandOutput', 'InfoNotice'] },
    async ($, e, next) => {
      const drawn = await next(e)

      // The id the row's time is kept under: a folded run's is its first call's.
      const id =
        e.component === 'ToolGroup'
          ? (e.props.calls.find(c => c.tool_use_id !== undefined)?.tool_use_id ?? e.requestId)
          : e.component === 'ToolUse'
            ? e.props.tool_use_id
            : e.requestId

      let at: number | undefined
      let end: number | undefined
      if (e.component === 'InfoNotice') {
        at = (await read($, started)) || undefined
      } else {
        at = (await read($, times))[id]
        end = (await read($, ends))[id]
        if (at === undefined) {
          const f = await fileTimes(
            async () => (await $.session.info()).transcriptPath,
            path => $.fs.read(path),
            id,
          )
          at = f.at
          end ??= f.end
        }
        if (at === undefined && e.component === 'CommandOutput') {
          if (!firstSeen.has(id)) firstSeen.set(id, Date.now())
          const seen = firstSeen.get(id) as number
          if (seen - loadedAt >= SETTLE_MS) at = seen
        }
      }
      if (at === undefined) return drawn

      // A tool call says how long it ran, once it has ended.
      const isTool = e.component === 'ToolUse' && !e.props.isRunning
      const text = subscript(
        isTool && end !== undefined && end >= at ? `${stamp(at)} · ${duration(end - at)}` : stamp(at),
      )

      const top =
        e.component === 'CommandOutput'
          ? stampTop(e.component, e.props.command, e.props.args, e.viewport?.columns)
          : 0
      const { Box, Text } = $.ui.resolve(e)
      // The keyed Box makes the row a hover scope: the stamp shows while the
      // pointer is anywhere over the row, over the row's own top line (above the
      // echo for slash-command output), starting where the row's text does, past
      // the bullet or prompt mark's gutter. The terminal has one text size, so
      // subscript and the theme's grey are what set it apart from the text. The
      // grey is a colour, not `dimColor`: a folded run brightens its dim text
      // while hovered, and that would turn a dim stamp white.
      return (
        <Box key={`hover-time.${e.component}.${e.requestId}`.slice(0, 64)} flexDirection="column">
          {drawn}
          <Box position="absolute" top={top} left={GUTTER} display="none" hover={{ display: 'flex' }}>
            <Text color="inactive">
              {text}
            </Text>
          </Box>
        </Box>
      )
    },
  )
}
