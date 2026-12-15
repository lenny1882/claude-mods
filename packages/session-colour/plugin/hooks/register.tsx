// Each folder Claude Code runs in gets one of eight colours, shared by every
// session in that folder, on the prompt bar and on the status rows under the
// prompt, so a glance tells the folders' sessions apart.
//
// This replaces a shell build: a SessionStart and a SessionEnd hook keeping a
// registry in ~/.claude/session-colors under a mkdir lock, a statusLine
// script, and a `claude` wrapper whose only job was to claim the colour before
// launch and pass `/color`, because no hook field reaches the prompt bar's
// colour. A mod runs `/color` itself (`$.command.run`), in a session started
// any way. `/color` takes Claude Code's eight colour names alone; the terminal
// draws no `$.theme`, so no other colour can reach the bar.
//
// The registry is the mod's `$.store`, a file under the configuration
// directory, so each login (its own CLAUDE_CONFIG_DIR) has its own colours.
// Claims are written with `{ ifVersion }`, which replaces the lock: a write
// that lost a race is read again and retried. A session that ends without
// `session.end` (a crash) must not hold its colour: Claude Code keeps
// `<config dir>/sessions/<pid>.json` with `pid` and `sessionId` for each live
// session, so the mod finds its own pid there and drops any claim whose pid
// `kill -0` no longer finds. That file's format is undocumented.
//
// `/clear` ends the conversation but not the process, which goes on under a
// new session id with no `session.start`. `session.end` (reason `clear`) keeps
// the claim, and `session.load`, around the swap, moves it to the new id. The
// `/clear` then puts the bar back on its default, so `/color` runs again once
// the `/clear` returns, before any prompt, and the new transcript records the
// colour for a later resume. `/resume`, `/branch` and a rewind pass the same `session.load`.
//
// The status rows are built as SGR-styled text a row, with an OSC 8 link
// around each clickable icon; the `StatusLine` hook then draws each row as
// `Text` runs (a `Link` around each icon's) in a `Box`, the right group pushed
// to the right edge by the layout rather than by a counted run of spaces:
//
//   ROW 1  folder → branch               ◀ context ◀ model  effort
//   ROW 2  GSD phase                      ◀ 5h% / ↑rate reset ◀ 7d% reset
//   ROW 3            session-colour ↑ v1.2.0            (only when one is waiting)
//
// Not carried over: the ✻ extended-thinking marker (no reader in the mod API)
// and the RC badge. Effort comes from `turn.step` on the main loop, so it is
// unknown until the session's first request.
import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { Registry, View } from '../types'

const view = atom({ plugin: 'session-colour', key: 'view' } as const, {} as View)

export const PALETTE = ['red', 'blue', 'green', 'yellow', 'purple', 'orange', 'pink', 'cyan'] as const

// RGB for the eight /color names, from Claude Code's theme table (the
// <name>_FOR_SUBAGENTS_ONLY entries, which is what /color sets). The dark and
// light themes define the same eight.
export const RGB: Record<string, string> = {
  red: '220;38;38',
  blue: '106;155;204',
  green: '22;163;74',
  yellow: '202;138;4',
  purple: '130;125;189',
  orange: '217;119;87',
  pink: '196;102;134',
  cyan: '8;145;178',
}

const STORE_KEY = 'registry'

/** The commands that swap the session, after which the queued colour goes on the bar. */
const SWAP_COMMANDS = new Set(['clear', 'resume', 'branch', 'rewind'])

// --- the registry --------------------------------------------------------------

/** The registry without sessions whose pid is gone, and without colours left with none. */
export function sweep(reg: Registry, isAlive: (pid: number) => boolean): Registry {
  const out: Registry = {}
  for (const [colour, claim] of Object.entries(reg)) {
    const sessions: Record<string, number> = {}
    for (const [sid, pid] of Object.entries(claim.sessions)) if (isAlive(pid)) sessions[sid] = pid
    if (Object.keys(sessions).length > 0) out[colour] = { dir: claim.dir, sessions }
  }
  return out
}

/**
 * Joins the folder's colour or claims one: the colour the folder already
 * holds; else the colour Claude Code restores the prompt bar to on a resume,
 * if no other folder holds it; else an unheld colour at random. Null when all
 * eight are held by other folders: the bar keeps Claude Code's default rather
 * than two folders sharing a colour. Every other claim this session held is
 * dropped first.
 */
export function claim(
  reg: Registry,
  dir: string,
  sid: string,
  pid: number,
  restored: string | null,
  random: () => number,
): { reg: Registry; colour: string | null } {
  const next: Registry = {}
  for (const [colour, c] of Object.entries(reg)) {
    const sessions = { ...c.sessions }
    delete sessions[sid]
    if (Object.keys(sessions).length > 0 || c.dir === dir) next[colour] = { dir: c.dir, sessions }
  }
  const held = Object.entries(next).find(([, c]) => c.dir === dir)?.[0]
  const free = (c: string) => next[c] === undefined
  let colour: string | null = held ?? null
  if (!colour && restored && (PALETTE as readonly string[]).includes(restored) && free(restored)) colour = restored
  if (!colour) {
    const open = PALETTE.filter(free)
    if (open.length > 0) colour = open[Math.floor(random() * open.length)] as string
  }
  for (const [c, v] of Object.entries(next)) if (Object.keys(v.sessions).length === 0 && c !== colour) delete next[c]
  if (!colour) return { reg: next, colour: null }
  next[colour] = { dir, sessions: { ...(next[colour]?.sessions ?? {}), [sid]: pid } }
  return { reg: next, colour }
}

/** The registry with this session dropped, and its colour released when no session holds it. */
export function release(reg: Registry, sid: string): Registry {
  const out: Registry = {}
  for (const [colour, c] of Object.entries(reg)) {
    const sessions = { ...c.sessions }
    delete sessions[sid]
    if (Object.keys(sessions).length > 0) out[colour] = { dir: c.dir, sessions }
  }
  return out
}

/**
 * The registry with one session's claim moved to another id, as after a
 * `/clear`, its pid kept; and the colour it holds, or null when it held none.
 */
export function rekey(reg: Registry, from: string, to: string): { reg: Registry; colour: string | null } {
  const out: Registry = {}
  let colour: string | null = null
  for (const [c, v] of Object.entries(reg)) {
    const sessions = { ...v.sessions }
    if (from in sessions) {
      sessions[to] = sessions[from] as number
      delete sessions[from]
      colour = c
    }
    out[c] = { dir: v.dir, sessions }
  }
  return { reg: out, colour }
}

/** The colour a folder holds, if any. */
export function colourOf(reg: Registry, dir: string): string | null {
  return Object.entries(reg).find(([, c]) => c.dir === dir)?.[0] ?? null
}

// --- the fields ----------------------------------------------------------------

/**
 * The GSD block's text from a STATE.md: the milestone, the phase (the
 * milestone left out where the phase line repeats it), and the plan running
 * now as `2/4`. Empty when the file names neither.
 */
export function gsdText(md: string): string {
  const lines = md.split('\n')
  let fm = false
  let ms = ''
  let ph = ''
  let pc = 0
  let pt = 0
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] as string
    if (i === 0 && line === '---') {
      fm = true
      continue
    }
    if (fm && line === '---') {
      fm = false
      continue
    }
    if (fm && /^milestone:\s/.test(line)) {
      ms = line.replace(/^milestone:\s*/, '').replace(/"/g, '')
      continue
    }
    if (!fm && ph === '' && /^Phase:\s/.test(line)) {
      ph = line.replace(/^Phase:\s*/, '')
      continue
    }
    if (!fm && ph !== '' && pt === 0 && /^Plan:\s/.test(line)) {
      const m = /(\d+)\s+of\s+(\d+)/.exec(line)
      if (m) {
        pc = Number(m[1])
        pt = Number(m[2])
      }
      continue
    }
    if (!fm && ph !== '' && /^## /.test(line)) break
  }
  if (ms === '' && ph === '') return ''
  let out = ph !== '' ? (ms !== '' && !ph.includes(ms) ? `${ms} · ${ph}` : ph) : ms
  if (pt > 0) out += ` · ${pc}/${pt}`
  return out
}

export type Sample = [number, number]

/**
 * The five-hour climb rate per hour, `↑3%`, from samples taken across the last two
 * hours, and the samples to keep. A drop in the percentage is a new window:
 * samples before it are discarded. A sample is kept at most every 20 seconds,
 * and a rate is shown once the samples span ten minutes, only upward and from
 * 0.5%/h.
 */
export function burnRate(samples: Sample[], now: number, pct: number): { samples: Sample[]; text: string } {
  let start = 0
  samples.forEach(([, p], i) => {
    if (p > pct + 0.5) start = i + 1
  })
  const kept = samples.slice(start).filter(([t]) => now - t <= 7200)
  const out = [...kept]
  if (kept.length === 0 || now - (kept[kept.length - 1] as Sample)[0] >= 20) out.push([now, pct])
  let text = ''
  if (kept.length > 0) {
    const [t0, p0] = kept[0] as Sample
    const span = now - t0
    if (span >= 600) {
      const rate = ((pct - p0) * 3600) / span
      if (rate >= 0.5) text = `↑${Math.floor(rate + 0.5)}%`
    }
  }
  return { samples: out, text }
}

/**
 * The shell build's five-hour samples for a session, from its
 * `~/.claude/statusline-state/<session id>.5h` (`<epoch> <percent>` a line),
 * so a session that moves to the mod keeps its climb rate.
 */
export function parseSamples(text: string): Sample[] {
  const out: Sample[] = []
  for (const line of text.split('\n')) {
    const m = /^(\d+) (\d+(?:\.\d+)?)$/.exec(line.trim())
    if (m) out.push([Number(m[1]), Number(m[2])])
  }
  return out
}

/** `older` samples from before the first of `own`, then `own`. */
export function mergeSamples(older: Sample[], own: Sample[]): Sample[] {
  const first = own.length > 0 ? (own[0] as Sample)[0] : Number.POSITIVE_INFINITY
  return [...older.filter(([t]) => t < first), ...own]
}

const pad2 = (n: number) => String(n).padStart(2, '0')
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

/**
 * When a window resets, in local 24-hour time: `HH:MM` today, `HH:MM Thu`
 * within six days, `HH:MM 18/12` beyond that, `now` once past. Seconds.
 */
export function atStr(ts: number, now: number): string {
  if (ts <= now) return 'now'
  const d = new Date(ts * 1000)
  const n = new Date(now * 1000)
  const hm = `${pad2(d.getHours())}:${pad2(d.getMinutes())}`
  if (d.getFullYear() === n.getFullYear() && d.getMonth() === n.getMonth() && d.getDate() === n.getDate()) return hm
  if (ts - now < 518400) return `${hm} ${DAYS[d.getDay()]}`
  return `${hm} ${pad2(d.getDate())}/${pad2(d.getMonth() + 1)}`
}

/** A token count as 847, 130.5k or 1M: one decimal, a trailing .0 dropped. */
export function fmtTokens(n: number): string {
  if (n < 1000) return String(Math.floor(n))
  let v = n >= 1000000 ? n / 1000000 : n / 1000
  let u = n >= 1000000 ? 'M' : 'k'
  let s = v.toFixed(1)
  if (u === 'k' && Number(s) >= 1000) {
    v = n / 1000000
    u = 'M'
    s = v.toFixed(1)
  }
  return s.replace(/\.0$/, '') + u
}

/**
 * A model id as the shell build's status line named the model:
 * `claude-opus-5-5` as `Opus 5.5`, `claude-sonnet-4-5-20250929[1m]` as
 * `Sonnet 4.5`. Anything else, such as an alias or a gateway's name, as given.
 */
export function modelName(id: string): string {
  const m = /^claude-([a-z]+)-(\d+)(?:-(\d{1,2}))?(?:-\d{8})?(?:\[[^\]]*\])?$/.exec(id)
  if (!m) return id
  const family = (m[1] as string).charAt(0).toUpperCase() + (m[1] as string).slice(1)
  return `${family} ${m[2]}${m[3] !== undefined ? `.${m[3]}` : ''}`
}

/** Whether version `a` sorts after `b`, as `sort -V` orders them. */
export function isNewer(a: string, b: string): boolean {
  const parts = (v: string) => v.split(/([0-9]+)/).filter(x => x !== '')
  const pa = parts(a)
  const pb = parts(b)
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const x = pa[i]
    const y = pb[i]
    if (x === undefined) return false
    if (y === undefined) return true
    if (/^\d+$/.test(x) && /^\d+$/.test(y)) {
      if (Number(x) !== Number(y)) return Number(x) > Number(y)
    } else if (x !== y) return x > y
  }
  return false
}

// --- the rows ------------------------------------------------------------------

const ESC = '\x1b['
const R = `${ESC}0m`
const BOLD = `${ESC}1m`
const SEP_LEFT = ''
const SEP = ''
const GIT_GLYPH = ''
const CLOCK_GLYPH = '\u{F0150}'
const CAL_GLYPH = '\u{F00ED}'
const CTX_GLYPH = '\u{F01BC}'
const MODEL_GLYPH = '\u{F061A}'
const EFFORT_GLYPH = '\u{F04C5}'

// The commands a status-row icon opens. A click on one reaches the system's
// handler for sessioncolour:// links, which records the URL in the state
// directory's `clicks`; the session it names reads it there and runs the
// command (see `clickCommand`).
export const CLICK_COMMANDS = ['model', 'effort', 'autocompact'] as const

/** `s` as an OSC 8 link opening `command` in session `sid`; plain without a session. */
const clickable = (sid: string, command: (typeof CLICK_COMMANDS)[number], s: string) =>
  sid === '' ? s : `\x1b]8;;sessioncolour://${command}?s=${sid}\x1b\\${s}\x1b]8;;\x1b\\`

/** The command of the last click in `log` that names session `sid`, or null. */
export function clickCommand(log: string, sid: string): string | null {
  let last: string | null = null
  for (const m of log.matchAll(/sessioncolour:\/\/([a-z]+)\?s=([\w-]+)/g))
    if (m[2] === sid && (CLICK_COMMANDS as readonly string[]).includes(m[1] as string)) last = m[1] as string
  return last
}

const PL_GREY = '51;51;51'
const PL_LIGHTGREY = '153;153;153'
const PL_MIDGREY = '74;74;74'
const PL_WHITE = '255;255;255'
const PL_BLUE = '45;119;206'
const PL_WARN = '255;179;0'
const PL_CRIT = '255;82;82'
const PL_GIT_ALT = '78;107;31'
const PL_DEFAULT = '46;125;50'

const fg = (rgb: string) => `${ESC}38;2;${rgb}m`
const bg = (rgb: string) => `${ESC}48;2;${rgb}m`

/** Visible width: characters, SGR escapes left out. */
export function visw(s: string): number {
  return [...s.replace(/\x1b\]8;;[^\x1b]*\x1b\\/g, '').replace(/\x1b\[[0-9;]*m/g, '')].length
}

const fgForPct = (p: number) => (p >= 85 ? PL_CRIT : p >= 60 ? PL_WARN : PL_LIGHTGREY)

const WEEK = 7 * 86400

/**
 * The weekly percentage expected at the reset, at the rate the window has been
 * used so far: `pct × week ÷ time gone`. Never below the percentage already
 * used, and the percentage itself until twelve hours of the window have gone,
 * when one early hour would otherwise project far past 100%.
 */
export function weekProjection(pct: number, reset: number | null, now: number): number {
  if (reset === null) return pct
  const gone = WEEK - Math.max(0, reset - now)
  if (gone < 12 * 3600) return pct
  return Math.max(pct, (pct * WEEK) / gone)
}

const WK_GREEN = '46;125;50'
const WK_YELLOW = '150;120;0'
const WK_ORANGE = '178;84;0'
const WK_RED = '183;28;28'

/** The weekly block's background for its projected percentage. */
export const weekBg = (projected: number) =>
  projected >= 90 ? WK_RED : projected >= 75 ? WK_ORANGE : projected >= 50 ? WK_YELLOW : WK_GREEN

export type Fields = {
  project: string
  colour: string | null
  branch: string
  gsd: string
  model: string
  effort: string
  ctxUsed: number | null
  ctxMax: number | null
  ctxPct: number | null
  fhPct: number | null
  fhReset: number | null
  wkPct: number | null
  wkReset: number | null
  burn: string
  badge: string
  /** The session the icons' links name; none, no links. */
  sid: string
  now: number
}

type Seg = { bg: string; fg: string; text: string; lead: string }

function renderLeft(segs: Seg[]): { s: string; w: number } {
  let s = ''
  let w = 0
  let prev = ''
  segs.forEach((g, i) => {
    if (g.lead !== '') {
      s += bg(g.bg) + fg(g.fg) + g.lead
      w += 1
    } else if (i > 0) {
      s += fg(prev) + bg(g.bg) + SEP
      w += 1
    }
    s += `${bg(g.bg)}${fg(g.fg)} ${g.text} ${R}`
    w += visw(g.text) + 2
    prev = g.bg
  })
  if (s !== '') {
    s += fg(prev) + SEP + R
    w += 1
  }
  return { s, w }
}

function shrink(t: string, shave: number, floor: number): string {
  if (shave <= 0) return t
  const chars = [...t]
  let max = chars.length - shave
  if (max < floor) max = floor
  return chars.length > max ? `${chars.slice(0, max - 1).join('')}…` : t
}

// `bg` defaults to the grey block; `tight` drops the column before the block;
// `arrow` opens the block with a left-facing arrow in its own colour, on the
// colour of the block it meets (the terminal's, for the first).
type Right = { fg: string; text: string; bg?: string; tight?: boolean; arrow?: boolean }[]

const rightWidth = (r: Right) =>
  r.reduce((w, x, i) => w + visw(x.text) + 2 + (i > 0 && !x.tight ? 1 : 0) + (x.arrow ? 1 : 0), 0)
const renderRight = (r: Right) =>
  r
    .map((x, i) => {
      const own = x.bg ?? PL_GREY
      const meets = i > 0 && x.tight ? (r[i - 1]?.bg ?? PL_GREY) : null
      const arrow = x.arrow ? `${meets !== null ? bg(meets) : R}${fg(own)}${SEP_LEFT}` : ''
      return `${i > 0 && !x.tight ? ' ' : ''}${arrow}${bg(own)}${fg(x.fg)} ${x.text} ${R}`
    })
    .join('')

function rightCtx(f: Fields, level: number): Right {
  let head = ''
  let tail = ''
  if (f.model !== '' && level >= 1) {
    head = `${clickable(f.sid, 'model', MODEL_GLYPH)} ${f.model.replace(/ \([^()]*context\)$/, '')}`
    if (level >= 2 && f.effort !== '') head += `  ${clickable(f.sid, 'effort', EFFORT_GLYPH)} ${f.effort}`
  }
  if (f.ctxUsed !== null && f.ctxMax !== null) {
    tail = `${clickable(f.sid, 'autocompact', CTX_GLYPH)} ${fg(f.ctxPct === null ? PL_LIGHTGREY : fgForPct(f.ctxPct))}`
    tail += `${fmtTokens(f.ctxUsed)} / ${fmtTokens(f.ctxMax)}`
  }
  // The context in a lighter block of its own, then the model against it.
  const out: Right = []
  if (tail !== '') out.push({ fg: PL_LIGHTGREY, text: tail, bg: PL_MIDGREY, arrow: true })
  if (head !== '') out.push({ fg: PL_LIGHTGREY, text: head, tight: true, arrow: true })
  return out
}

function meter(
  label: string,
  pct: number | null,
  reset: number | null,
  level: number,
  rate: string,
  now: number,
  ink?: string,
  faint?: string,
): string | null {
  if (pct === null) return null
  const dim = ink ?? PL_LIGHTGREY
  let out = `${fg(dim)}${label} ${fg(ink ?? fgForPct(pct))}${pct}%`
  if (level >= 2 && reset !== null) out += `${fg(faint ?? dim)} ${atStr(reset, now)}`
  if (level >= 1 && rate !== '') out += `${fg(dim)} ${rate}`
  return out
}

// A colour 45% of the way from `text` to `block`: the reset times, dimmed so
// the percentage reads first.
const fade = (text: string, block: string) => {
  const t = text.split(';').map(Number)
  const b = block.split(';').map(Number)
  return t.map((v, i) => Math.round(v + ((b[i] as number) - v) * 0.45)).join(';')
}

function rightUsage(f: Fields, level: number): Right {
  const out: Right = []
  // Five hours: usage / climb rate, then the reset time.
  let fh: string | null = null
  if (f.fhPct !== null) {
    fh = `${fg(PL_LIGHTGREY)}${CLOCK_GLYPH} ${fg(fgForPct(f.fhPct))}${f.fhPct}%`
    if (level >= 1 && f.burn !== '') fh += `${fg(PL_LIGHTGREY)} / ${f.burn}`
    if (level >= 2 && f.fhReset !== null) fh += `${fg(fade(PL_LIGHTGREY, PL_MIDGREY))} ${atStr(f.fhReset, f.now)}`
  }
  if (fh !== null) out.push({ fg: PL_LIGHTGREY, text: fh, bg: PL_MIDGREY, arrow: true })
  const wkBg = f.wkPct !== null ? weekBg(weekProjection(f.wkPct, f.wkReset, f.now)) : PL_GREY
  const wk = meter(CAL_GLYPH, f.wkPct, f.wkReset, level, '', f.now, PL_WHITE, fade(PL_WHITE, wkBg))
  if (wk !== null) out.push({ fg: PL_WHITE, text: wk, bg: wkBg, tight: true, arrow: true })
  return out
}

/**
 * One row: the right group stepped down its verbosity levels until both fit,
 * then the left group's elastic field cut, then the left group dropped.
 */
function fitRow(avail: number, left: (shave: number) => Seg[], right: (level: number) => Right): RowParts {
  let r: Right = []
  let rw = 0
  let l = { s: '', w: 0 }
  for (let level = 2; level >= 0; level--) {
    r = right(level)
    rw = rightWidth(r)
    l = renderLeft(left(0))
    if (avail - l.w - rw >= 1) return emit(l.s, avail - l.w - rw, renderRight(r))
  }
  l = renderLeft(left(l.w + rw + 1 - avail))
  let gap = avail - l.w - rw
  if (gap < 1) {
    l = { s: '', w: 0 }
    gap = Math.max(1, avail - rw)
  }
  return emit(l.s, gap, renderRight(r))
}

/**
 * One row: its left group and right group as SGR-styled text, the spaces
 * between them, and whether it is the centred update row.
 */
export type RowParts = { left: string; gap: number; right: string; isCentred: boolean }

const emit = (left: string, gap: number, right: string, isCentred = false): RowParts => ({ left, gap, right, isCentred })

// As text, a row with no left group opens with a reset, so the run of spaces
// after it is not trimmed away and the right group stays at the right.
const rowText = (p: RowParts) => `${p.left === '' ? R : ''}${p.left}${' '.repeat(p.gap)}${p.right}`

/** The status rows as the shell build printed them, one per line. */
export function statusText(f: Fields, columns: number): string {
  return statusRows(f, columns).map(rowText).join('\n')
}

/** The status rows for the StatusLine site's `columns`. */
export function statusRows(f: Fields, columns: number): RowParts[] {
  const avail = columns
  const project = f.colour && RGB[f.colour] ? (RGB[f.colour] as string) : PL_DEFAULT
  const rows: RowParts[] = []
  rows.push(
    fitRow(
      avail,
      shave => [
        { bg: project, fg: PL_WHITE, text: `${BOLD}${f.project}`, lead: '' },
        ...(f.branch !== '' ? [{ bg: PL_BLUE, fg: PL_WHITE, text: shrink(f.branch, shave, 8), lead: GIT_GLYPH }] : []),
      ],
      level => rightCtx(f, level),
    ),
  )
  if (f.gsd !== '' || f.fhPct !== null || f.wkPct !== null) {
    rows.push(
      fitRow(
        avail,
        shave => (f.gsd !== '' ? [{ bg: PL_GIT_ALT, fg: PL_WHITE, text: shrink(f.gsd, shave, 12), lead: '' }] : []),
        level => rightUsage(f, level),
      ),
    )
  }
  if (f.badge !== '') {
    const r: Right = [{ fg: PL_WARN, text: f.badge }]
    rows.push(emit('', Math.max(0, Math.floor((avail - rightWidth(r)) / 2)), renderRight(r), true))
  }
  return rows
}

/** One styled run of a row: its text, colours as `#rrggbb`, and weight. */
export type Run = { text: string; color?: string; backgroundColor?: string; bold?: boolean; href?: string }

const hex = (r: string, g: string, b: string) => `#${[r, g, b].map(x => Number(x).toString(16).padStart(2, '0')).join('')}`

/** SGR-styled text as runs: truecolour foreground and background, bold, reset, and OSC 8 links. */
export function runs(s: string): Run[] {
  const out: Run[] = []
  let style: Omit<Run, 'text'> = {}
  let i = 0
  const re = /\x1b\[([0-9;]*)m|\x1b\]8;;([^\x1b]*)\x1b\\/g
  for (let m = re.exec(s); m !== null; m = re.exec(s)) {
    if (m.index > i) out.push({ text: s.slice(i, m.index), ...style })
    i = m.index + m[0].length
    if (m[2] !== undefined) {
      const { href: _, ...rest } = style
      style = m[2] === '' ? rest : { ...rest, href: m[2] }
      continue
    }
    const codes = (m[1] as string).split(';')
    for (let k = 0; k < codes.length; k++) {
      const c = codes[k]
      // A colour reset ends the colours, not the link.
      if (c === '0' || c === '') style = style.href === undefined ? {} : { href: style.href }
      else if (c === '1') style = { ...style, bold: true }
      else if ((c === '38' || c === '48') && codes[k + 1] === '2') {
        const colour = hex(codes[k + 2] as string, codes[k + 3] as string, codes[k + 4] as string)
        style = c === '38' ? { ...style, color: colour } : { ...style, backgroundColor: colour }
        k += 4
      }
    }
  }
  if (i < s.length) out.push({ text: s.slice(i), ...style })
  return out.filter(x => x.text !== '')
}

// --- the engine's side ---------------------------------------------------------

/** The configuration directory: the transcript's path up to `/projects/`. */
async function configDir($: EngineInterface): Promise<string> {
  const { transcriptPath } = await $.session.info()
  const i = transcriptPath.lastIndexOf('/projects/')
  return i > 0 ? transcriptPath.slice(0, i) : ''
}

/** This session's pid, from Claude Code's `<config dir>/sessions/<pid>.json`; 0 when none matches. */
async function ownPid($: EngineInterface, dir: string, sid: string): Promise<number> {
  try {
    for (const entry of await $.fs.list(`${dir}/sessions`)) {
      if (!/^\d+\.json$/.test(entry.name)) continue
      const text = await $.fs.read(`${dir}/sessions/${entry.name}`).catch(() => '')
      try {
        const v = JSON.parse(String(text)) as { pid?: unknown; sessionId?: unknown }
        if (v.sessionId === sid && typeof v.pid === 'number') return v.pid
      } catch {
        // Not a session file.
      }
    }
  } catch {
    // No sessions directory.
  }
  return 0
}

/** The pids among `pids` that `kill -0` finds. A pid of 0 (unknown) counts as alive. */
async function livePids($: EngineInterface, pids: number[]): Promise<Set<number>> {
  const out = new Set<number>()
  for (const pid of pids) {
    if (pid === 0) {
      out.add(pid)
      continue
    }
    const r = await $.process.run(['kill', '-0', String(pid)], { timeoutMs: 2000 }).catch(() => null)
    if (r && r.exitCode === 0) out.add(pid)
  }
  return out
}

/** The colour the transcript's last `agent-color` record restores the prompt bar to. */
async function restoredColour($: EngineInterface): Promise<string | null> {
  try {
    const { transcriptPath } = await $.session.info()
    const text = String(await $.fs.read(transcriptPath).catch(() => ''))
    let colour: string | null = null
    for (const line of text.split('\n')) {
      if (!line.startsWith('{"type":"agent-color"')) continue
      try {
        const c = (JSON.parse(line) as { agentColor?: unknown }).agentColor
        if (typeof c === 'string') colour = c
      } catch {
        // A cut line.
      }
    }
    return colour
  } catch {
    return null
  }
}

/** Reads, changes and writes the registry until no other session's write came between. */
async function changeRegistry($: EngineInterface, change: (reg: Registry) => Promise<Registry>): Promise<Registry> {
  for (let attempt = 0; attempt < 20; attempt++) {
    const held = await $.store.get(STORE_KEY, { isVersioned: true })
    const reg = (held.value ?? {}) as Registry
    const next = await change(reg)
    const { isSet } = await $.store.set(STORE_KEY, next, { ifVersion: held.version })
    if (isSet) return next
  }
  return {}
}

/**
 * Claims the folder's colour and puts the prompt bar on it, or, with `defer`,
 * leaves that for the end of the next turn.
 */
async function claimColour($: EngineInterface, defer = false): Promise<void> {
  const dir = await $.session.root()
  const sid = await $.session.id()
  const cfg = await configDir($)
  const pid = cfg === '' ? 0 : await ownPid($, cfg, sid)
  const restored = await restoredColour($)
  let colour: string | null = null
  await changeRegistry($, async reg => {
    const pids = Object.values(reg).flatMap(c => Object.values(c.sessions))
    const alive = await livePids($, pids)
    const result = claim(sweep(reg, p => alive.has(p)), dir, sid, pid, restored, Math.random)
    colour = result.colour
    return result.reg
  })
  // `session.start` runs again on every reload of the mod, and `$.state`
  // outlives a reload: the bar is set only when this session has not set it
  // to this colour already, and a resumed one is not already on it.
  const before = (await read($, view)).barColour
  await update($, view, v => ({ ...v, colour }))
  if (colour !== null && colour !== before && colour !== restored) {
    if (defer) await update($, view, v => ({ ...v, pendingColour: colour }))
    else await setBar($, colour)
  } else if (colour !== null) await update($, view, v => ({ ...v, barColour: colour, pendingColour: null }))
}

/**
 * Runs `/color` and records the bar's colour once it has run. A failure goes
 * to the debug log and leaves the colour queued for the end of the next turn.
 */
async function setBar($: EngineInterface, colour: string): Promise<void> {
  try {
    await $.command.run({ command: 'color', args: colour })
    await update($, view, v => ({ ...v, barColour: colour, pendingColour: null }))
  } catch (err) {
    $.ui.log(`session-colour: /color ${colour} failed: ${String(err)}`, { to: 'debug' })
    await update($, view, v => ({ ...v, pendingColour: colour }))
  }
}

/** Releases this session's claim; the colour goes when no session of the folder is left. */
async function releaseColour($: EngineInterface): Promise<void> {
  const sid = await $.session.id()
  await changeRegistry($, async reg => release(reg, sid))
}

/**
 * Moves the claim of the session the process left to the one it is in now,
 * and queues its colour for when the swapping command returns, or else the
 * end of the next turn; claims afresh when the
 * old id held none (a `/resume`, whose `session.end` released it).
 *
 * A `/clear` puts the bar back on its default after this hook has run, so a
 * `/color` here does not hold, and the bar's saved colour no longer says
 * what the bar shows.
 */
async function followSwap($: EngineInterface, from: string): Promise<void> {
  const to = await $.session.id()
  if (to === from) return
  let colour: string | null = null
  await changeRegistry($, async reg => {
    const r = rekey(reg, from, to)
    colour = r.colour
    return r.reg
  })
  await update($, view, v => ({ ...v, barColour: null }))
  if (colour === null) return claimColour($, true)
  await update($, view, v => ({ ...v, colour, pendingColour: colour }))
}

/** Reads the fields that change outside a turn: the branch, the GSD position, the update badge. */
async function refresh($: EngineInterface): Promise<void> {
  const dir = await $.session.root()
  const git = await $.process.run(['git', '-C', dir, 'rev-parse', '--abbrev-ref', 'HEAD'], { timeoutMs: 3000 }).catch(() => null)
  const branch = git && git.exitCode === 0 ? git.stdout.trim() : ''
  let gsd = ''
  let d = dir
  for (let i = 0; i < 8 && d !== '' && d !== '/'; i++) {
    const md = await $.fs.read(`${d}/.planning/STATE.md`).catch(() => null)
    if (typeof md === 'string') {
      gsd = gsdText(md)
      break
    }
    d = d.slice(0, d.lastIndexOf('/'))
  }
  const home = (await $.env.get('HOME')) ?? ''
  const stateDir = `${(await $.env.get('XDG_STATE_HOME')) ?? `${home}/.local/state`}/session-colour`
  const av = String(await $.fs.read(`${stateDir}/available`).catch(() => '')).trim()
  const inst = String(await $.fs.read(`${stateDir}/installed`).catch(() => '')).trim()
  const badge = av !== '' && inst !== '' && av !== inst && isNewer(av, inst) ? `session-colour ↑ v${av}` : ''
  const usage = await $.session.usage().catch(() => null)
  const fh = usage?.rateLimits.find(l => l.kind === 'five_hour')
  const now = Math.floor((await $.clock.now()) / 1000)
  // Once a session: the shell build's samples for it, older than the mod's
  // own, go in front of them.
  let seed: Sample[] | null = null
  if (!(await read($, view)).seeded) {
    const sid = await $.session.id()
    seed = parseSamples(String(await $.fs.read(`${home}/.claude/statusline-state/${sid}.5h`).catch(() => '')))
  }
  await update($, view, v => {
    const next: View = { ...v, branch, gsd, badge }
    let samples = v.samples ?? []
    if (seed !== null && !v.seeded) {
      samples = mergeSamples(seed, samples)
      next.seeded = true
    }
    if (fh) {
      const b = burnRate(samples, now, fh.percentUsed)
      next.samples = b.samples
      next.burn = b.text
    }
    return next
  })
}

/** Starts the daily release check in the background; it writes the files the badge reads. */
async function startUpdateCheck($: EngineInterface): Promise<void> {
  const home = (await $.env.get('HOME')) ?? ''
  await $.process.run([`${home}/.local/share/session-colour/update-check.sh`, 'check'], { timeoutMs: 60000 }).catch(() => null)
}

/**
 * Reads the click record the sessioncolour:// handler appends to, when it has
 * grown, and runs the command of this session's last new click: /model,
 * /effort or /autocompact.
 */
async function watchClicks($: EngineInterface): Promise<void> {
  const home = (await $.env.get('HOME')) ?? ''
  const file = `${(await $.env.get('XDG_STATE_HOME')) ?? `${home}/.local/state`}/session-colour/clicks`
  let seen = (await $.fs.stat(file).catch(() => null))?.size ?? 0
  let busy = false
  $.clock.every(400, () => {
    if (busy) return
    busy = true
    void (async () => {
      const st = await $.fs.stat(file).catch(() => null)
      if (st === null || st.size === seen) return
      const text = String(await $.fs.read(file).catch(() => ''))
      const fresh = st.size > seen ? text.slice(seen) : text
      seen = st.size
      // Read each time: a `/clear` puts the session under a new id.
      const command = clickCommand(fresh, await $.session.id())
      if (command !== null) await $.command.run({ command }).catch(() => undefined)
    })().finally(() => {
      busy = false
    })
  })
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    const result = await next(e)
    void claimColour($).catch(() => undefined)
    void refresh($).catch(() => undefined)
    void startUpdateCheck($).catch(() => undefined)
    $.clock.every(15000, () => void refresh($).catch(() => undefined))
    void watchClicks($).catch(() => undefined)
    return result
  })

  // A `/clear` keeps the process, so the claim stays for `session.load` to move.
  on('session.end', async ($, e, next) => {
    if (e.reason !== 'clear') await releaseColour($).catch(() => undefined)
    return next(e)
  })

  on('session.load', async ($, e, next) => {
    const from = await $.session.id()
    const result = await next(e)
    if (result.skip === undefined) await followSwap($, from).catch(() => undefined)
    return result
  }).catch(($, e, next) => next(e)) // a failure here never stops the swap

  // The colour a swap queued goes on the bar once the command that swapped
  // returns, before any prompt: by then the command has finished whatever it
  // does to the bar. It is not awaited, so the command's own run never waits
  // on the `/color` started inside it. A swap no command made (`/rewind`'s
  // picker, a plan) still gets its colour as the next turn ends.
  on('command.run', async ($, e, next) => {
    const result = await next(e)
    if (SWAP_COMMANDS.has(e.command)) {
      void (async () => {
        const pending = (await read($, view)).pendingColour
        if (typeof pending === 'string') await setBar($, pending)
      })().catch(() => undefined)
    }
    return result
  }).catch(($, e, next) => next(e)) // a failure here never stops the command

  // Effort, as the main loop's requests name it.
  on('turn.step', async function* ($, e, next) {
    if (e.agentId === undefined && e.effort !== undefined) {
      const effort = String(e.effort)
      void update($, view, v => (v.effort === effort ? v : { ...v, effort })).catch(() => undefined)
    }
    return yield* next(e)
  })

  on('turn.complete', async ($, e, next) => {
    const result = await next(e)
    void refresh($).catch(() => undefined)
    // The colour a swap no command made queued, or a failed /color left, goes
    // on the bar as the main loop's turn ends: the engine refuses
    // `$.command.run` from a `prompt.submit` hook, which holds the turn it
    // would wait on.
    if (e.agentId === undefined) {
      const pending = (await read($, view).catch(() => ({}) as View)).pendingColour
      if (typeof pending === 'string') await setBar($, pending).catch(() => undefined)
    }
    return result
  })

  on('ui.render', { component: 'StatusLine' }, async ($, e, next) => {
    const v = await read($, view)
    const sid = await $.session.id().catch(() => '')
    const usage = await $.session.usage().catch(() => null)
    const model = await $.session.model().catch(() => '')
    const root = await $.session.root().catch(() => '')
    const rl = (kind: string) => usage?.rateLimits.find(l => l.kind === kind)
    const fh = rl('five_hour')
    const wk = rl('seven_day')
    const secs = (iso?: string) => (iso ? Math.floor(Date.parse(iso) / 1000) : null)
    const f: Fields = {
      project: root.slice(root.lastIndexOf('/') + 1),
      colour: v.colour ?? null,
      branch: v.branch ?? '',
      gsd: v.gsd ?? '',
      model: modelName(model),
      effort: v.effort ?? '',
      ctxUsed: usage?.context.tokens ?? null,
      ctxMax: usage?.context.window ?? null,
      ctxPct: usage?.context.percent ?? null,
      fhPct: fh ? Math.floor(fh.percentUsed) : null,
      fhReset: secs(fh?.resetsAt),
      wkPct: wk ? Math.floor(wk.percentUsed) : null,
      wkReset: secs(wk?.resetsAt),
      // From the samples and the reading drawn now, as the shell build did, so
      // a window that has just reset shows no rate from the old one.
      burn: fh ? burnRate(v.samples ?? [], Math.floor(Date.now() / 1000), fh.percentUsed).text : '',
      badge: v.badge ?? '',
      sid,
      now: Math.floor(Date.now() / 1000),
    }
    const { Box, Text, Link } = $.ui.resolve(e)
    const draw = (s: string) =>
      runs(s).map(x => {
        const t = (
          <Text color={x.color} backgroundColor={x.backgroundColor} bold={x.bold} wrap="truncate-end">
            {x.text}
          </Text>
        )
        return x.href === undefined ? t : <Link href={x.href}>{t}</Link>
      })
    // Each row a line of its own: the left group, then the right group pushed
    // to the right edge by the space left between them, or centred alone.
    return (
      <Box flexDirection="column" width={e.props.columns}>
        {statusRows(f, e.props.columns)
          .slice(0, Math.max(0, e.props.maxRows))
          .map(row =>
            row.isCentred ? (
              <Box flexDirection="row" justifyContent="center">
                {draw(row.right)}
              </Box>
            ) : (
              <Box flexDirection="row">
                <Box flexDirection="row" flexShrink={1}>
                  {draw(row.left)}
                </Box>
                <Box flexGrow={1} minWidth={1} />
                <Box flexDirection="row" flexShrink={0}>
                  {draw(row.right)}
                </Box>
              </Box>
            ),
          )}
      </Box>
    )
  })
}
