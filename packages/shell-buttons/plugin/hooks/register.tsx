// Replies often end with a command to run: `! git push ...` in a fence. Using
// it means selecting it by hand (the terminal's selection runs past the block,
// or catches the fence), pasting, and for a `!` command typing it into the
// prompt. This mod draws two buttons under every shell fence: Copy puts the
// command on the clipboard for your own terminal, without the `! `; Run gets
// it into the prompt in bash mode, ready to send.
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
// right, where it goes unnoticed. The empty prompt's placeholder cannot carry the message: Claude Code
// shows it only in a new session, before the first prompt.
//
// A draw hook may not write the mod's state, so the held command is a module
// variable, which the press handler, the hint-line hook and `prompt.edit` share.
//
// The buttons are clicked: in the terminal a click reaches a Button in the
// transcript only in the fullscreen layout, which is where this is used.
//
// A closed shell fence is drawn in cyan; other code keeps the engine's syntax
// highlighting. The engine's own drawing reaches a mod sealed
// (`{ type: "engine" }`), so its colours cannot be changed in place: the mod
// draws the fence's source itself, as cyan Text in column 2, past the two-cell
// gutter, like the reply's text. Line breaks and indentation are the source's
// own; the shell fence's highlighting is gone.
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

// A held command older than this is ignored, so a stray `!` later pastes nothing.
const HOLD_MS = 60_000

/** Whether a fence is a shell command: a shell language, or a bare fence whose first line starts with `! `. */
export function isShell(language: string, source: string): boolean {
  if (SHELLS.has(language)) return true
  return language === '' && /^\s*! ?\S/.test(source.split('\n').find(l => l.trim() !== '') ?? '')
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

  on('ui.render', { component: 'CodeBlock' }, async ($, e, next) => {
    const { language, source, isClosed } = e.props
    if (!isClosed || !isShell(language, source)) return next(e)
    const { Box, Button, Text } = $.ui.resolve(e)
    const code = (
      <Box paddingLeft={2}>
        <Text color={CYAN}>{asText(source)}</Text>
      </Box>
    )
    // The first glyph lands in column 2, in line with the reply's text: the
    // button's own padding space sits in the gutter's second cell.
    return (
      <Box flexDirection="column">
        {code}
        <Box flexDirection="row" paddingLeft={1} columnGap={1}>
          <Button
            key="copy"
            label="Copy"
            plain
            onPress={press => $.ui.copy({ text: forTerminal(source), surface: press.surface })}
          >
            <Text color={CYAN}>{COPY}</Text>
          </Button>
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
        </Box>
      </Box>
    )
  })
}
