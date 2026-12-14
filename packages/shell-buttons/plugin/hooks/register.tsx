// Replies give you blocks to copy or run: a command (`cd … && git push …`,
// `! git push …`), or text to paste into a file or another session. Using one
// means selecting it by hand (the terminal's selection runs past the block, or
// catches the fence), pasting, and for a command to run here typing it into
// the prompt. This mod draws Copy under every such block, and Run under the
// ones that are commands: Copy puts it on the clipboard (a command without its
// `! ` or `$ `); Run gets the command into the prompt in bash mode.
//
// Which blocks: untagged, shell-tagged and `markdown` fences. A fence tagged
// with another language (`python`, `json`, ...) is code to read and is left to
// Claude Code. A block is a command when it is shell-tagged, or its first line
// starts with `!` or `$`, a command word, an environment assignment or a path.
// Claude Code raises the code-block hook only for top-level fences, so a fence
// inside a list item is first lifted out of the list (`liftFences`).
//
// An untagged fence that is no command and no slash command holds either text
// to copy (a message for another session, lines for a file) or text to read (a
// banner, output, a listing, a mock-up), and nothing in its shape tells which.
// So it is recognised: `$.model.classify` reads the fence with the line before
// it in the reply, which the reply hook records for each fence before Claude
// Code asks about it. Text to copy gets Copy. Text to read is not code, so it
// is drawn as its own lines, as written, with no code-block styling and no
// button. A failed or unclear answer keeps Copy, as before. The answer waits
// about a second, and what follows the fence waits with it; each answer is
// kept, so a redraw asks nothing.
//
// A block with a button is marked by a cyan border in the reply's gutter, the
// two columns left of its text under the reply's bullet, one `▕▏` beside each
// row of its code and its button row, as related-items borders its list: a
// Box draws a border on all four sides or none, so a left border alone is a
// column of bars, placed left of the block's own space. The code is drawn by
// Claude Code's highlighter (`Code`), so a tagged block keeps its colours, at
// the reply's text column and short of the right gutter. Lines wider than that
// wrap, and the bar count follows the wrapping, worked out from each line's
// length and that width.
//
// A mod cannot put the prompt into bash mode: only a typed `!` does, and a
// filled `!cmd` is sent to Claude as text. So Run holds the command and a
// toast in the top right says "Type ! to run". The hint line under the prompt
// changes its wording in bash mode, and that is the only sign of it a mod can
// see: once it does, the mod inserts the bare command, which keeps bash mode,
// and Enter runs it in Claude Code's own `!` shell. Any other key cancels,
// with a second toast: typing raises `prompt.edit` for every key except a `!`
// into an empty prompt. A toast takes no colour and cannot be taken down
// early; the notification bar's keyed line can be, but sits at the bottom
// right, where it goes unnoticed. The empty prompt's placeholder cannot carry
// the message: Claude Code shows it only in a new session, before the first
// prompt.
//
// A draw hook may not write the mod's state, so the held command is a module
// variable, which the press handler, the hint-line hook and `prompt.edit` share.
//
// Copy says how it went in a toast: "Copied!", or "Copy failed" when Claude
// Code reports the clipboard was not written.
//
// The buttons are clicked: in the terminal a click reaches a Button in the
// transcript only in the fullscreen layout, which is where this is used.
import type { Register } from 'claude-code'

const SHELLS = new Set(['bash', 'sh', 'shell', 'zsh', 'console'])

// The buttons are drawn as cyan glyphs, not words: two overlapping squares for
// Copy, a play triangle for Run. Their labels name them for a screen reader.
// `cyan` is the terminal's own ANSI cyan, so it follows the terminal's palette.
const CYAN = 'cyan'

// A space either side of each glyph, inside the button, so its highlight
// (inverse under the pointer or focus) pads the glyph on both sides.
const COPY = ' ⧉ '
const RUN = ' ▶ '

// The border down a block's gutter, one per row: ▕ fills the right eighth of
// the first gutter cell and ▏ the left eighth of the second, so together they
// are a thin line centred in the two-cell gutter, as related-items draws it.
const BAR = '▕▏'
const GUTTER = 2

// A held command older than this is ignored, so a stray `!` later pastes nothing.
const HOLD_MS = 60_000

// Fences that may hold something to copy: untagged, a shell, or markdown.
// Any other tag names a language, and that code is there to be read.
const COPYABLE = new Set(['', ...SHELLS, 'markdown', 'md'])

// First words that make a block a command to run.
const COMMANDS = new Set(
  (
    'cd ls cat echo printf git ssh scp rsync sftp mkdir rm rmdir mv cp ln touch chmod chown find grep rg sed awk ' +
    'jq curl wget tar zip unzip gzip gunzip sudo su systemctl journalctl service docker podman kubectl helm ' +
    'aws gcloud az terraform npm npx pnpm yarn node bun deno python python3 pip pip3 uv pipx go cargo rustc make ' +
    'cmake bash sh zsh source export unset env set alias kill pkill pgrep ps top htop df du free id whoami ' +
    'hostname uname getent tailscale ssh-keygen ssh-add ssh-copy-id open xdg-open claude flutter dart pod ' +
    'xcrun xcodebuild adb brew apt apt-get dnf yum snap test diff patch tee head tail less more wc sort uniq ' +
    'xargs time timeout watch nohup command type which history clear reboot shutdown rrcd'
  ).split(' '),
)

/**
 * What a closed fence gets: `command` (Copy and Run), `text` (Copy) or `null`
 * (left to Claude Code).
 */
export function buttonsFor(language: string, source: string): 'command' | 'text' | null {
  if (!COPYABLE.has(language)) return null
  if (source.trim() === '') return null
  if (SHELLS.has(language)) return 'command'
  // Markdown is text to paste, whatever it starts with.
  if (language !== '') return 'text'
  const first = (source.split('\n').find(l => l.trim() !== '') ?? '').trim()
  if (/^[!$] ?\S/.test(first)) return 'command'
  const word = first.split(/\s+/)[0] ?? ''
  if (COMMANDS.has(word)) return 'command'
  if (/^[A-Za-z_][A-Za-z0-9_]*=\S/.test(word)) return 'command'
  // A Claude Code slash command (`/plugin disable x`): typed at the prompt,
  // not run in bash, so it gets Copy alone.
  if (/^\/[\w:-]+$/.test(word)) return 'text'
  // A path to a program: absolute, home, relative (`scripts/x.sh`).
  if (/^(~?\/|\.\.?\/)\S/.test(word) || /^[\w.-]+\/[\w./-]+$/.test(word)) return 'command'
  // A group (`{ cmd; }`, `( cmd )`) around a command word.
  const inner = /^[{(]\s*(\S+)/.exec(first)?.[1] ?? ''
  if (COMMANDS.has(inner)) return 'command'
  // A lower-case program name followed by an option (`tool sub --flag`).
  if (/^[a-z][a-z0-9._-]*$/.test(word) && /\s--?[a-z]/.test(first)) return 'command'
  return 'text'
}

/** Whether the block's first word is a Claude Code slash command. */
export function isSlash(source: string): boolean {
  const first = (source.split('\n').find(l => l.trim() !== '') ?? '').trim()
  return /^\/[\w:-]+$/.test(first.split(/\s+/)[0] ?? '')
}

/**
 * Each top-level fence in a reply, as `[source, line]`: its source as `asText`
 * gives it, and the last non-blank line before it ('' when none).
 */
export function fenceLines(text: string): [string, string][] {
  const lines = text.split('\n')
  const out: [string, string][] = []
  let prev = ''
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] as string
    const open = /^(`{3,}|~{3,})/.exec(line)
    if (!open) {
      if (line.trim() !== '') prev = line.trim()
      continue
    }
    const mark = open[1] as string
    const body: string[] = []
    for (i++; i < lines.length && (lines[i] as string).trimEnd() !== mark; i++) body.push(lines[i] as string)
    out.push([asText(body.join('\n')), prev])
    prev = ''
  }
  return out
}

// What the classifier is asked, and its two labels.
const LABELS = ['to-copy', 'to-read']
function question(line: string, text: string): string {
  return (
    'A reply showed this fenced block. Is the reader meant to copy it somewhere ' +
    '(paste into a file, a setting, another session, a prompt), or only to read it ' +
    '(output, a listing, an example, a preview, a heading)?\n\n' +
    `Line before the block: ${line}\n\nBlock:\n${text.slice(0, 4000)}`
  )
}

// The line before each fence, from the replies the reply hook has seen, and
// each answer the classifier gave; both keyed by content and cleared past a
// bound so a long session does not grow them without end.
const BOUND = 500
const before = new Map<string, string>()
const answers = new Map<string, Promise<'copy' | 'read'>>()
function remember<V>(map: Map<string, V>, key: string, value: V): void {
  if (map.size >= BOUND) map.clear()
  map.set(key, value)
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
    const fits = word.replace(/ +$/, '')
    let wFit = 0
    for (const ch of fits) wFit += cells(ch)
    if (used > 0 && used + wFit > width) {
      rows++
      used = 0
    }
    if (used === 0 && wFit > width) {
      // A word wider than the row is cut across rows.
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

/** The rows a block's code takes at `width` cells: each line wrapped on its own. */
export function codeRows(text: string, width: number): number {
  return text.split('\n').reduce((n, line) => n + wrappedRows(line, width), 0)
}

/** The command for your own terminal: the source without a leading `! ` or `$ `. */
export function forTerminal(source: string): string {
  return source.replace(/^\s*[!$] ?/, '').replace(/\s+$/, '')
}

/**
 * The command Run puts in the prompt: the terminal form with `\`-continued
 * lines joined into one, so bash mode gets a single line to run.
 */
export function forRun(source: string): string {
  return forTerminal(source).replace(/[ \t]*\\\r?\n[ \t]*/g, ' ')
}

/** Whether the hint line says the prompt is in bash mode. */
export function isBashHint(hint: string, hintAtClick: string): boolean {
  return hint !== hintAtClick && /\b(bash|shell)\b/i.test(hint)
}

/** The fence's source as a Text may hold it: tabs as four spaces, no other control characters but newlines, no trailing newline. */
export function asText(source: string): string {
  return source
    .replace(/\t/g, '    ')
    .replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, '')
    .replace(/\n+$/, '')
}

/**
 * The reply's text with every fence that sits inside a list item lifted to the
 * top level: unindented, with a blank line before and after. Claude Code
 * raises the code-block hook only for top-level fences, so a command given as
 * a numbered step would otherwise get no buttons. A numbered list carries on
 * after the fence from the number its next item gives.
 */
export function liftFences(text: string): string {
  const lines = text.split('\n')
  const out: string[] = []
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] as string
    const open = /^( +)(`{3,}|~{3,})(.*)$/.exec(line)
    if (!open) {
      out.push(line)
      // A top-level fence is passed on whole, so nothing inside it is lifted.
      const top = /^(`{3,}|~{3,})/.exec(line)
      if (top) {
        const mark = top[1] as string
        for (i++; i < lines.length; i++) {
          out.push(lines[i] as string)
          if ((lines[i] as string).trimEnd() === mark) break
        }
      }
      continue
    }
    const start = i
    const indent = (open[1] as string).length
    const mark = open[2] as string
    const body: string[] = [`${mark}${open[3]}`]
    let closed = false
    for (i++; i < lines.length; i++) {
      const l = lines[i] as string
      const lead = (/^ */.exec(l)?.[0] ?? '').length
      const bare = l.slice(Math.min(indent, lead))
      body.push(bare)
      if (bare.trimEnd() === mark) {
        closed = true
        break
      }
    }
    if (!closed) {
      // An unclosed fence is left as written.
      out.push(...lines.slice(start))
      break
    }
    if (out.length > 0 && (out[out.length - 1] as string).trim() !== '') out.push('')
    out.push(...body)
    if (i + 1 < lines.length && (lines[i + 1] as string).trim() !== '') out.push('')
  }
  return out.join('\n')
}

export const register: Register = on => {
  // The command Run is holding until bash mode, and the hint line's wording.
  let held: { command: string; hintAtClick: string; at: number } | null = null
  let hint = ''

  // The hint line is the only sign of bash mode a mod can see.
  on('ui.render', { component: 'PromptHint' }, async ($, e, next) => {
    hint = e.props.hint
    if (held !== null && Date.now() - held.at <= HOLD_MS && isBashHint(hint, held.hintAtClick)) {
      const { command } = held
      held = null
      void $.prompt.fill({ text: command, mode: 'insert' })
    }
    return next(e)
  })

  // Any key but a `!` into an empty prompt: Run's wait is cancelled.
  on('prompt.edit', async ($, e, next) => {
    const result = await next(e)
    if (held !== null) {
      held = null
      $.ui.toast('Run cancelled')
    }
    return result
  })

  // Fences inside list items are lifted to the top level, so the code-block
  // hook below is raised for them too; and the line before each fence is
  // kept for the classifier.
  on('ui.render', { component: 'AssistantMessage' }, async ($, e, next) => {
    if (e.props.isSummary) return next(e)
    const lifted = liftFences(e.props.text)
    for (const [source, line] of fenceLines(lifted)) remember(before, source, line)
    return lifted === e.props.text ? next(e) : next({ ...e, props: { ...e.props, text: lifted } })
  })

  on('ui.render', { component: 'CodeBlock' }, async ($, e, next) => {
    const { language, source, isClosed } = e.props
    const kind = isClosed ? buttonsFor(language, source) : null
    if (kind === null) return next(e)
    const { Box, Button, Code, Text } = $.ui.resolve(e)
    const text = asText(source)
    // Claude Code draws a code block from the reply's text column, past the
    // left gutter, and keeps a gutter of the same width at the right. The code
    // gets the room between the two, and wraps there.
    const width = Math.max(1, (e.viewport?.columns ?? 80) - 2 * GUTTER)
    // An untagged fence that is no command: text to copy, or text to read.
    if (kind === 'text' && language === '' && !isSlash(source)) {
      const line = before.get(text) ?? ''
      const key = `${line}\n${text}`
      let answer = answers.get(key)
      if (answer === undefined) {
        answer = $.model.classify(question(line, text), LABELS).then(
          label => (label === 'to-read' ? 'read' : 'copy'),
          () => 'copy' as const,
        )
        remember(answers, key, answer)
      }
      // Text to read is not code: its own lines, as written.
      if ((await answer) === 'read') {
        return (
          <Box flexDirection="column" width={width}>
            <Text>{text}</Text>
          </Box>
        )
      }
    }
    // One bar per row of code, and one for the button row under it.
    const rows = codeRows(text, width) + 1
    const copied = kind === 'command' ? forTerminal(source) : text
    // The bars sit in the reply's gutter, left of the block's own space, where
    // related-items draws its list's. They are laid out in the flow, beside
    // the code, with the row pulled `GUTTER` cells left: an absolutely placed
    // Box outside the block is moved onto the screen's top row when the block
    // scrolls part way off, so it would follow the scroll.
    return (
      <Box flexDirection="row" marginLeft={-GUTTER} width={width + GUTTER}>
        <Box flexDirection="column">
          {Array.from({ length: rows }, () => (
            <Text color={CYAN}>{BAR}</Text>
          ))}
        </Box>
        <Box flexDirection="column" width={width}>
          <Code source={text} language={language === '' ? undefined : language} />
          <Box flexDirection="row" columnGap={1}>
            <Button
              key="copy"
              label="Copy"
              plain
              onPress={async press => {
                const result = await $.ui.copy({ text: copied, surface: press.surface })
                $.ui.toast(result?.isCopied ? 'Copied!' : 'Copy failed')
              }}
            >
              <Text color={CYAN}>{COPY}</Text>
            </Button>
            {kind === 'command' ? (
              <Button
                key="run"
                label="Run"
                plain
                onPress={async () => {
                  held = { command: forRun(source), hintAtClick: hint, at: Date.now() }
                  $.ui.toast('Type ! to run')
                }}
              >
                <Text color={CYAN}>{RUN}</Text>
              </Button>
            ) : null}
          </Box>
        </Box>
      </Box>
    )
  })
}
