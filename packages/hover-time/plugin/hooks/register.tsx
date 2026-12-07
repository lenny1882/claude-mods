// A long session gives no sense of when anything happened: the transcript
// shows no times, so "how long ago did I ask that" or "was this reply before
// or after lunch" means scrolling for clues or asking. This mod shows the time
// a prompt or reply was sent, as a dim stamp on the blank line above it, only
// while the pointer is over it, so the transcript is unchanged otherwise.
//
// The render props carry no time, so the mod keeps its own. A `session.append`
// hook records the time each row is stored, by the row's uuid. Rows loaded by
// --resume never pass that hook; their times are read from the `timestamp`
// field of the transcript file. A row is drawn under its "message id", which
// may be the row's uuid or, for a reply, the API message id the transcript
// keeps as `message.id`: both are looked up.
//
// Claude Code still draws each row (`await next(e)`): the hook only wraps it in
// a keyed Box, which makes the row a hover scope, and adds the stamp as an
// absolute Box over the row's own top line. It is not placed above the row,
// where the row's site would cut it off.
import { atom, read, update } from 'claude-code'
import type { Register } from 'claude-code'

import type { Times } from '../types'

const times = atom({ plugin: 'hover-time', key: 'times' } as const, {} as Times)

// How many live times are kept; older rows fall back to the transcript.
const KEEP = 1000
// The transcript is read again for a row it lacks at most this often.
const REREAD_MS = 2000

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const pad = (n: number) => String(n).padStart(2, '0')

/** `14:02` for today, `5 Dec 14:02` for another day, in local time. */
export function stamp(ms: number, now: number = Date.now()): string {
  const d = new Date(ms)
  const t = `${pad(d.getHours())}:${pad(d.getMinutes())}`
  return new Date(now).toDateString() === d.toDateString() ? t : `${d.getDate()} ${MONTHS[d.getMonth()]} ${t}`
}

/**
 * Times from a transcript's JSONL: each row's `uuid`, and a reply's API
 * `message.id`, mapped to its `timestamp`. A message id spread over several
 * rows takes its first row's time.
 */
export function transcriptTimes(jsonl: string): Map<string, number> {
  const out = new Map<string, number>()
  for (const line of jsonl.split('\n')) {
    if (line.trim() === '') continue
    let row: { uuid?: unknown; timestamp?: unknown; message?: { id?: unknown } }
    try {
      row = JSON.parse(line)
    } catch {
      continue
    }
    const at = typeof row.timestamp === 'string' ? Date.parse(row.timestamp) : NaN
    if (Number.isNaN(at)) continue
    for (const id of [row.uuid, row.message?.id]) {
      if (typeof id === 'string' && !out.has(id)) out.set(id, at)
    }
  }
  return out
}

export const register: Register = on => {
  // The transcript's times, read when a drawn row has no live time.
  let fromFile = new Map<string, number>()
  let readAt = 0

  // The transcript's time for a row, reading the file again when it lacks the
  // row, at most once every REREAD_MS.
  const fileTime = async (
    transcriptPath: () => Promise<string>,
    readFile: (path: string) => Promise<unknown>,
    id: string,
  ) => {
    if (fromFile.has(id) || Date.now() - readAt < REREAD_MS) return fromFile.get(id)
    readAt = Date.now()
    const path = await transcriptPath()
    if (path === '') return undefined
    const jsonl = await readFile(path).catch(() => '')
    if (typeof jsonl === 'string') fromFile = transcriptTimes(jsonl)
    return fromFile.get(id)
  }

  on('session.append', async ($, e, next) => {
    const result = await next(e)
    if (e.agentId === undefined && (e.message.type === 'user' || e.message.type === 'assistant')) {
      const at = Date.now()
      await update($, times, t => Object.fromEntries([...Object.entries(t).slice(-(KEEP - 1)), [e.uuid, at]]))
    }
    return result
  }).catch(($, e, next) =>
    // A failure here must never stop a row being stored; at worst it has no stamp.
    next(e),
  )

  on('ui.render', { component: ['UserMessage', 'AssistantMessage'] }, async ($, e, next) => {
    const drawn = await next(e)
    // A reply is drawn in blocks; only the block that opens it gets the time.
    if (e.component === 'AssistantMessage' && (!e.props.isFirstOfReply || e.props.isSummary)) return drawn

    const at =
      (await read($, times))[e.requestId] ??
      (await fileTime(
        async () => (await $.session.info()).transcriptPath,
        path => $.fs.read(path),
        e.requestId,
      ))
    if (at === undefined) return drawn

    const { Box, Text } = $.ui.resolve(e)
    // The keyed Box makes the row a hover scope: the stamp shows while the
    // pointer is anywhere over the row, over the row's own top line.
    return (
      <Box key={`hover-time.${e.requestId}`.slice(0, 64)} flexDirection="column">
        {drawn}
        <Box position="absolute" top={0} left={0} display="none" hover={{ display: 'flex' }}>
          <Text dimColor>{stamp(at)}</Text>
        </Box>
      </Box>
    )
  })
}
