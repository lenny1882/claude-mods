// A SessionStart hook's output never reaches the person. Its stdout and its
// `additionalContext` go into the model's context and show only in the ctrl+o
// transcript; its stderr is not shown at all. GSD's notices (its /gsd: prefix
// being renamed to /bm:, its plugin cache going stale) were raised that way
// and never seen. This mod adds each such notice to the conversation as a row
// of its own, at the start, with a red border in the gutter, so it reads as
// part of the conversation.
//
// Only SessionStart output. Every other hook output in a session is addressed
// to the model (UserPromptSubmit context: the related-items list, a skill's
// instructions), and everything else is shown already: toasts, notifications,
// a hook's system message, a blocking hook's reason, the footer's MCP failure.
//
// The notices come from the transcript file, where Claude Code keeps each
// hook run as a `hook_success` row (`stdout`, `stderr`) and each
// `additionalContext` as a `hook_additional_context` row. A hook's stdout that
// is the hook protocol's JSON is skipped: its `additionalContext` comes as a
// row of its own. Two copies of one plugin (GSD's `gsd` and `bm`) raise the
// same text, so a text is shown once.
//
// The rows are added with `$.session.append` as named `system` rows: the
// person sees them, the model never reads them. Each carries its text's key in
// `data`, and the keys already in the transcript are skipped, so a resumed
// session or a reload adds nothing twice. The transcript is read at
// `session.start` and again at each prompt until the hooks' rows are there.
//
// Claude Code writes no transcript file until the first prompt, sometimes
// not until after its UserPromptSubmit hooks, so the file cannot give the
// notices at startup. Each notice is taken from `session.append` instead,
// which hands each SessionStart hook's row over as the hook finishes, as the
// text the model reads ("SessionStart:startup hook success: <stdout>"), and
// its row is added then, at the start of the conversation, where it shows
// before the first prompt. The transcript read adds what that missed, such as
// a hook's stderr, which the model's text leaves out.
//
// Claude Code's upsells (`ui.offer` with kind `upsell`) are declined, so none
// shows.
import type { EngineInterface, Register } from 'claude-code'

const RED = 'red'
// The border down a notice's gutter, one per row: ▕ fills the right eighth of
// the first gutter cell and ▏ the left eighth of the second, so together they
// are a thin line centred in the two-cell gutter, as related-items draws it.
const BAR = '▕▏'
const GUTTER = 2
const NAME = 'notice-log.notice'

export type Notice = { hook: string; text: string; key: string }

type Row = {
  type?: unknown
  isSidechain?: unknown
  attachment?: Record<string, unknown>
}

const str = (v: unknown): string => (typeof v === 'string' ? v.trim() : '')

/** Whether a hook's stdout is the hook protocol's JSON, whose parts come as rows of their own. */
const isJsonObject = (s: string): boolean => {
  if (!s.startsWith('{')) return false
  try {
    const v = JSON.parse(s)
    return typeof v === 'object' && v !== null && !Array.isArray(v)
  } catch {
    return false
  }
}

/** A text's key: the same for the same words, whatever the spacing around them. */
export function keyOf(text: string): string {
  let h = 5381
  const t = text.replace(/\s+/g, ' ').trim()
  for (let i = 0; i < t.length; i++) h = ((h * 33) ^ t.charCodeAt(i)) >>> 0
  return `${t.length}-${h.toString(36)}`
}

/** The SessionStart notices one transcript row holds, if any. */
export function noticesOf(row: Row): Notice[] {
  if (row.type !== 'attachment' || row.isSidechain === true) return []
  const a = row.attachment
  if (!a) return []
  const event = str(a.hookEvent) || str(a.hookName).split(':')[0]
  if (event !== 'SessionStart') return []
  const hook = str(a.hookName) || event
  const out: Notice[] = []
  const add = (text: string) => {
    if (text !== '') out.push({ hook, text, key: keyOf(text) })
  }
  if (a.type === 'hook_success') {
    const stdout = str(a.stdout)
    if (!isJsonObject(stdout)) add(stdout)
    add(str(a.stderr))
  } else if (a.type === 'hook_additional_context') {
    for (const c of Array.isArray(a.content) ? a.content : [a.content]) add(str(c))
  }
  return out
}

/**
 * The notice a SessionStart hook row carries, from the text `session.append`
 * hands over: the `<system-reminder>` tags and Claude Code's
 * "SessionStart:startup hook success: " or "SessionStart hook additional
 * context: " before it taken off. Empty when the hook printed nothing, or
 * printed the hook protocol's JSON, whose context comes as a row of its own.
 */
export function fromRendering(rendered: string): string {
  const t = rendered
    .replace(/<\/?system-reminder>/g, '')
    .trim()
    .replace(/^SessionStart(?::[\w-]+)? hook (?:success|additional context):[ \t]*/, '')
    .trim()
  return isJsonObject(t) ? '' : t
}

/** The keys of the notices added to every transcript line given. */
export function postedIn(jsonl: string): Set<string> {
  const keys = new Set<string>()
  for (const line of jsonl.split('\n')) for (const k of postedKeys(line)) keys.add(k)
  return keys
}

/** The keys of the notices this mod has already added, found in its own rows' `data`. */
function postedKeys(line: string): string[] {
  if (!line.includes(NAME)) return []
  const keys: string[] = []
  const walk = (v: unknown, depth: number) => {
    if (depth > 12 || typeof v !== 'object' || v === null) return
    const k = (v as { noticeKey?: unknown }).noticeKey
    if (typeof k === 'string') keys.push(k)
    for (const x of Object.values(v)) walk(x, depth + 1)
  }
  try {
    walk(JSON.parse(line), 0)
  } catch {
    // Not a row.
  }
  return keys
}

/**
 * The SessionStart notices in a transcript's JSONL not yet added to the
 * conversation, in order, each text once.
 */
export function pending(jsonl: string): Notice[] {
  const posted = new Set<string>()
  const found: Notice[] = []
  for (const line of jsonl.split('\n')) {
    if (line.trim() === '') continue
    for (const k of postedKeys(line)) posted.add(k)
    let row: Row
    try {
      row = JSON.parse(line)
    } catch {
      continue
    }
    if (typeof row === 'object' && row !== null) found.push(...noticesOf(row))
  }
  const out: Notice[] = []
  for (const n of found) {
    if (posted.has(n.key)) continue
    posted.add(n.key)
    out.push(n)
  }
  return out
}

/** The cells a character takes: two for wide East Asian characters and emoji, else one. */
function cells(ch: string): number {
  const c = ch.codePointAt(0) ?? 0
  return (c >= 0x1100 && c <= 0x115f) ||
    (c >= 0x2e80 && c <= 0xa4cf) ||
    (c >= 0xac00 && c <= 0xd7a3) ||
    (c >= 0xf900 && c <= 0xfaff) ||
    (c >= 0xfe30 && c <= 0xfe4f) ||
    (c >= 0xff00 && c <= 0xff60) ||
    (c >= 0xffe0 && c <= 0xffe6) ||
    (c >= 0x1f300 && c <= 0x1faff) ||
    (c >= 0x20000 && c <= 0x3fffd)
    ? 2
    : 1
}

/**
 * The rows a line takes when wrapped to `width` cells: broken at spaces where
 * it can be, and mid-word where a word alone is wider than the row.
 */
export function wrappedRows(line: string, width: number): number {
  if (width < 1) return 1
  let rows = 1
  let used = 0
  for (const word of line.split(/(?<= )/)) {
    let w = 0
    for (const ch of word) w += cells(ch)
    let wFit = 0
    for (const ch of word.replace(/ +$/, '')) wFit += cells(ch)
    if (used > 0 && used + wFit > width) {
      rows++
      used = 0
    }
    if (used === 0 && wFit > width) {
      let left = 0
      for (const ch of word) {
        const c = cells(ch)
        if (left + c > width) {
          rows++
          left = 0
        }
        left += c
      }
      used = left
      continue
    }
    used += w
  }
  return rows
}

/** The text as a Text may hold it: tabs as four spaces, no control characters but newlines. */
export function asText(text: string): string {
  return text.replace(/\t/g, '    ').replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, '')
}

/**
 * Adds the notices not yet in the conversation, as named system rows. `seen`
 * says whether the SessionStart hooks' rows have been found: until they have,
 * each prompt reads the transcript again.
 */
async function post($: EngineInterface, seen: Seen): Promise<void> {
  if (seen.found) return
  try {
    const { transcriptPath } = await $.session.info()
    if (transcriptPath === '') return
    const jsonl = await $.fs.read(transcriptPath).catch(() => '')
    if (typeof jsonl !== 'string' || jsonl === '') return
    for (const k of postedIn(jsonl)) seen.posted.add(k)
    if (jsonl.includes('"SessionStart')) seen.found = true
    for (const n of pending(jsonl)) {
      if (seen.posted.has(n.key)) continue
      seen.posted.add(n.key)
      await $.session.append({
        message: {
          type: 'system',
          name: 'notice-log.notice',
          content: [{ type: 'text', text: n.text }],
          data: { noticeKey: n.key, hook: n.hook },
        },
      })
    }
  } catch {
    // Nothing is added; the next prompt tries again.
    seen.found = false
  }
}

type Seen = {
  found: boolean
  // The keys of the notices in the conversation: those this mod added, and a
  // resumed session's, found in its transcript.
  posted: Set<string>
  // The first read of the transcript's keys, which every notice waits on.
  loaded?: Promise<void>
}

/** Reads, once, the keys of the notices a resumed session's transcript already holds. */
function load($: EngineInterface, seen: Seen): Promise<void> {
  seen.loaded ??= (async () => {
    const { transcriptPath } = await $.session.info()
    if (transcriptPath === '') return
    const jsonl = await $.fs.read(transcriptPath).catch(() => '')
    if (typeof jsonl === 'string') for (const k of postedIn(jsonl)) seen.posted.add(k)
  })().catch(() => {})
  return seen.loaded
}

export const register: Register = on => {
  const seen: Seen = { found: false, posted: new Set() }

  on('session.start', async ($, e, next) => {
    const result = await next(e)
    await load($, seen)
    await post($, seen)
    return result
  })

  // Each SessionStart hook's row, as the hook finishes: its notice is added
  // as a row, each text once.
  on('session.append', { door: 'hook-context' }, async ($, e, next) => {
    const result = await next(e)
    try {
      const o = e.origin as { kind?: string; event?: string }
      if (e.agentId !== undefined || o.kind !== 'hook' || o.event !== 'SessionStart') return result
      const rendered = e.message.content.map(b => (b.type === 'text' ? b.text : '')).join('\n')
      const text = fromRendering(rendered)
      if (text === '') return result
      await load($, seen)
      const key = keyOf(text)
      if (seen.posted.has(key)) return result
      seen.posted.add(key)
      void $.session
        .append({
          message: {
            type: 'system',
            name: NAME,
            content: [{ type: 'text', text }],
            data: { noticeKey: key, hook: 'SessionStart' },
          },
        })
        .catch(() => seen.posted.delete(key))
    } catch {
      // The hook's row is kept either way; the transcript read at a prompt
      // adds the notice.
    }
    return result
  }).catch(($, e, next) => next(e))

  on('classic.UserPromptSubmit', async ($, e, next) => {
    await post($, seen)
    return next(e)
  }).catch(($, e, next) => next(e))

  // A notice: its text from column 2, a red bar beside each of its rows in the
  // gutter, columns 0 and 1.
  on('ui.render', { plugin: 'notice-log', component: 'notice' }, async ($, e) => {
    const { Box, Text } = $.ui.resolve(e)
    const text = asText(String(e.props.text ?? '').trim())
    const width = Math.max(1, (e.viewport?.columns ?? 80) - 2 * GUTTER)
    const rows = text.split('\n').reduce((n, line) => n + wrappedRows(line, width), 0)
    return (
      <Box flexDirection="row">
        <Box flexDirection="column">
          {Array.from({ length: rows }, () => (
            <Text color={RED}>{BAR}</Text>
          ))}
        </Box>
        <Box flexDirection="column" width={width}>
          <Text>{text}</Text>
        </Box>
      </Box>
    )
  })

  on('ui.offer', { kind: 'upsell' }, () => ({ isShown: false }))
}
