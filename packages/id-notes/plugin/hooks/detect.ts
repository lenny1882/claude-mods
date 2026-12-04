// Finds the reference ids a reply uses without saying what they are: an
// F-number from a held-back list (F6), an answer code (1b, 2a), a GSD decision
// id (D-18), a requirement id (ASGN-06), a project's own letter-number ids
// (C3.7, E3, K9), section references (§8.2a), both ends of a range (D1–D9),
// and labels coined in the session: a label noun and a number ("item 12").
//
// What counts as explained. The id is followed by its description ("F17.",
// "F17:", "F17 —", "F17 (…", "D-18 is the …", a list line that starts with it),
// or it sits in parentheses after one ("the generated-files hook (F17)"), or it
// fills a table cell next to a cell of words. Once explained anywhere in the
// reply it may be used bare elsewhere in it. An id explained in the reply before
// this one passes too; one explained only in an earlier reply does not. So does
// an id in quotes or named as an example ("an F-number or D-18"), every id in a
// group one explanation follows ("B3, B7 (the boundary tests)"), and an id or
// label the user typed in the session. A label also passes when it numbers a
// list in the same reply. Code blocks and inline code are ignored.
//
// Jira keys (HBS-53) are not checked; requirement ids are told apart by the
// leading zero GSD gives them. Letter-number words that are not ids (S3, A4,
// H2, M2 …) are left alone.

const CORE = String.raw`(?:[A-Z]{2,8}-0\d|D-\d{1,3}|F\d{1,4}|[A-Z]\d{1,3}(?:\.\d+)*|§\d+(?:\.\d+)*[a-z]?)`
const BEFORE = String.raw`(?<![\w./-])`
const AFTER = String.raw`(?![\w-]|\.\d)`
const DASH = '(?:—|–)'

const LABELS =
  'item|stage|step|part|option|question|point|finding|check|task|round|wave|section|gap|decision'

// Paper sizes, headings, chips, cloud services, quarters, cache levels,
// priorities, language standards.
const COMMON = new Set(
  'A0 A1 A2 A3 A4 A5 A6 B4 B5 H1 H2 H3 H4 H5 H6 S3 M1 M2 M3 M4 M5 Q1 Q2 Q3 Q4 L1 L2 L3 P0 P1 P2 P3 C11 C17 C99 X11 V8'.split(' '),
)

const ANSWER_WORDS =
  /\b(?:option|answer|answers|choice|chose|chosen|picked|pick|recorded|noted|go with|went with|question)\b/i

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
// A case-insensitive spelling of a lower-case word, for use inside a pattern
// whose other parts are case-sensitive.
const anyCase = (w: string) => w.replace(/[a-z]/g, c => `[${c}${c.toUpperCase()}]`)

/** Drops fenced blocks and inline code. */
export function stripCode(text: string): string {
  return text.replace(/```[\s\S]*?```/g, '').replace(/`[^`\n]*`/g, '')
}

function explained(text: string, q: string): boolean {
  const tests = [
    new RegExp(String.raw`^[^\w\n]*(?:\*\*)?${q}(?:\*\*)?[.:)]`, 'm'),
    new RegExp(
      String.raw`${q}(?:\*\*)?\s*(?:[:(]|${DASH}\s|\s-\s|\s(?:is|was) (?:the|a|an)\s|\smeans\s)`,
    ),
    new RegExp(String.raw`${q}(?:\*\*)?,\s+(?:the|a|an)\s`),
    new RegExp(String.raw`\w+\W+\w+\W+\w+[^.\n]*\(${q}\)`),
    new RegExp(String.raw`\b(?:like|such as|e\.g\.,?|for example)\s+${q}`, 'i'),
    new RegExp(String.raw`\b(?:an?|any)\s+\S+\s+or\s+${q}`, 'i'),
    new RegExp(String.raw`(?:"|“)(?:\*\*)?${q}(?:\*\*)?(?:"|”)`),
    new RegExp(String.raw`^[ \t]*\|(?:[^|\n]*\|)*?[ \t]*(?:\*\*)?${q}(?:\*\*)?[ \t]*\|[^|\n]*[a-z]{3}`, 'm'),
    new RegExp(String.raw`^[ \t]*\|(?:[^|\n]*\|)*?[^|\n]*[a-z]{3}[^|\n]*\|[ \t]*(?:\*\*)?${q}(?:\*\*)?[ \t]*\|`, 'm'),
  ]
  return tests.some(t => t.test(text))
}

// A group of ids with one explanation after it: "B3, B7 (the boundary tests)",
// "B3 and B7: …", "B3 and B7 are the …". Every id in it is explained.
function grouped(text: string): Set<string> {
  const out = new Set<string>()
  const grp = new RegExp(
    String.raw`${BEFORE}${CORE}(?:(?:\s*,\s*(?:and\s+|or\s+)?|\s+(?:and|or)\s+)${CORE})+${AFTER}`,
    'g',
  )
  const after = new RegExp(
    String.raw`^(?:\*\*)?(?:\s*[:(]|\s*${DASH}\s|\s-\s|\s(?:are|were) (?:the|a|an|both|two|three)\s)`,
  )
  for (const m of text.matchAll(grp)) {
    if (after.test(text.slice((m.index ?? 0) + m[0].length))) {
      for (const id of m[0].match(new RegExp(CORE, 'g')) ?? []) out.add(id)
    }
  }
  return out
}

/**
 * The ids `reply` uses without saying what they are, sorted.
 *
 * @param reply the reply's text
 * @param said what the user typed in the session
 * @param previous the reply before this one: its text and Bash commands
 */
export function bareIds(reply: string, said = '', previous = ''): string[] {
  const msg = stripCode(reply)
  const prev = stripCode(previous)

  const seen = new Set<string>()
  const ok = new Set<string>()
  const pat = new Map<string, string>()
  const range = new Map<string, string>()

  for (const m of msg.matchAll(new RegExp(`${BEFORE}(${CORE})${AFTER}`, 'g'))) {
    const id = m[1] as string
    if (COMMON.has(id)) continue
    seen.add(id)
    pat.set(id, escape(id))
  }
  // A range ("D1–D9", "F25-F28"): both ends are ids, and explaining it once
  // explains both.
  const rangeRe = new RegExp(String.raw`${BEFORE}(${CORE})\s*(?:–|-|\s+to\s+)\s*(${CORE})${AFTER}`, 'g')
  for (const m of msg.matchAll(rangeRe)) {
    const a = m[1] as string
    const b = m[2] as string
    if (COMMON.has(a) || COMMON.has(b)) continue
    for (const id of [a, b]) {
      seen.add(id)
      pat.set(id, escape(id))
    }
    range.set(a, b)
    range.set(b, a)
  }
  // Session labels: a label noun and a number ("item 12", "Stage 0").
  const labRe = new RegExp(String.raw`\b(${LABELS})s?\s+(\d{1,3}(?:\.\d+)*[a-z]?)\b`, 'gi')
  for (const m of msg.matchAll(labRe)) {
    const w = (m[1] as string).toLowerCase()
    const n = m[2] as string
    const k = `${w} ${n}`
    seen.add(k)
    pat.set(k, String.raw`${anyCase(w)}s?\s+${escape(n)}(?![\w.])`)
    // Numbering a list in this reply ("1. Add the skip") explains it.
    if (new RegExp(String.raw`^[^\w\n]*(?:\*\*)?(?:${anyCase(w)}\s+)?${escape(n)}(?:\*\*)?[.):]`, 'm').test(msg)) ok.add(k)
    // The user typed it, so it is theirs.
    if (new RegExp(String.raw`\b${anyCase(w)}s?\s+${escape(n)}\b`).test(said)) ok.add(k)
  }
  // An answer code ("1b") only counts as one when the sentence is about
  // answers or holds two of them; otherwise "3d" or "4b" is just a word.
  const ansRe = new RegExp(String.raw`${BEFORE}[1-9][a-e](?![\w-])`, 'g')
  for (const s of msg.split(/(?<=[.!?])\s+|\n/)) {
    const codes = s.match(ansRe) ?? []
    if (codes.length === 0) continue
    if (codes.length < 2 && !ANSWER_WORDS.test(s)) continue
    for (const c of codes) {
      seen.add(c)
      pat.set(c, escape(c))
    }
  }

  const groups = new Set([...grouped(msg), ...grouped(prev)])
  for (const r of seen) {
    const q = pat.get(r) as string
    if (explained(msg, q) || groups.has(r)) ok.add(r)
    // Explained in the reply before this one.
    if (explained(prev, q)) ok.add(r)
    // The user typed it.
    if (new RegExp(`${BEFORE}${q}${AFTER}`).test(said)) ok.add(r)
  }
  for (const [r, other] of range) if (ok.has(other)) ok.add(r)

  return [...seen].filter(r => !ok.has(r)).sort()
}

type Entry = {
  type?: string
  isMeta?: boolean
  message?: { content?: unknown }
}
type Part = { type?: string; text?: string; name?: string; input?: { command?: string } }

const parse = (jsonl: string): Entry[] =>
  jsonl.split('\n').flatMap(line => {
    if (line.trim() === '') return []
    try {
      return [JSON.parse(line) as Entry]
    } catch {
      return []
    }
  })

/**
 * What the user typed in the session, from the transcript's JSONL. A
 * background task's notification is left out: it names ids the user never
 * typed.
 */
export function userTyped(jsonl: string): string {
  return parse(jsonl)
    .filter(e => e.type === 'user' && !e.isMeta)
    .map(e => {
      const c = e.message?.content
      if (typeof c === 'string') return c
      if (Array.isArray(c)) return (c as Part[]).filter(p => p?.type === 'text').map(p => p.text ?? '').join('\n')
      return ''
    })
    .filter(t => !t.startsWith('<task-notification>'))
    .join('\n')
}

/**
 * The reply before this one, from the transcript's JSONL: the assistant text
 * and Bash commands between the last two typed user messages.
 */
export function previousReply(jsonl: string): string {
  const entries = parse(jsonl.split('\n').slice(-2000).join('\n'))
  const users = entries.flatMap((e, i) =>
    e.type === 'user' && !e.isMeta && typeof e.message?.content === 'string' ? [i] : [],
  )
  if (users.length < 2) return ''
  return entries
    .slice((users.at(-2) as number) + 1, users.at(-1))
    .filter(e => e.type === 'assistant' && Array.isArray(e.message?.content))
    .flatMap(e =>
      (e.message?.content as Part[]).map(p =>
        p?.type === 'text' ? (p.text ?? '') : p?.type === 'tool_use' && p.name === 'Bash' ? (p.input?.command ?? '') : '',
      ),
    )
    .filter(t => t !== '')
    .join('\n')
}
