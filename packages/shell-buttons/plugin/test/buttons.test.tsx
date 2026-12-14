import { expect, test } from 'claude-code/testing'

import { asText, buttonsFor, codeRows, forRun, forTerminal, isBashHint, liftFences, wrappedRows } from '../hooks/register'

type Node = { type: string; props: Record<string, unknown>; children: unknown[] }

// The engine's code block reaches a mod sealed, as `{ type: "engine" }`; this
// stands in for it, drawing the source plain, so a test can tell it apart.
const engine = ($: never, e: { props: Record<string, unknown> }) => {
  const { Text } = ($ as { ui: { resolve: (e: unknown) => { Text: (p: unknown) => unknown } } }).ui.resolve(e)
  return <Text>{String(e.props.source ?? '')}</Text>
}

const BLOCK = (language: string, source: string, isClosed = true, columns = 80) => ({
  plugin: 'shell-buttons',
  component: 'CodeBlock',
  requestId: `b-${language}-${source.length}-${columns}`,
  props: { language, source, isClosed },
  surface: 'terminal',
  viewport: { columns, rows: 40, isFullscreen: true },
})

const textOf = (n: unknown): string =>
  typeof n === 'string' ? n : typeof n === 'object' && n !== null ? ((n as Node).children ?? []).map(textOf).join('') : ''

test('commands get Copy and Run, text to paste gets Copy, code in another language gets nothing', () => {
  // Shell-tagged, or untagged and starting with !, $, a command word, an assignment or a path.
  expect(buttonsFor('bash', 'anything at all')).toBe('command')
  expect(buttonsFor('console', '$ make')).toBe('command')
  expect(buttonsFor('', '! git -C /repo push origin main')).toBe('command')
  expect(buttonsFor('', '\ncd /repo && git push origin main\n')).toBe('command')
  expect(buttonsFor('', 'ssh -t dev-box sudo reboot')).toBe('command')
  expect(buttonsFor('', 'FAULT=x scripts/setup-test.sh')).toBe('command')
  expect(buttonsFor('', '/mnt/tools/id-notes/update.sh --pre')).toBe('command')
  expect(buttonsFor('', '~/bin/thing --flag')).toBe('command')
  expect(buttonsFor('', 'scripts/ad-user-access-test.sh up && scripts/x.sh')).toBe('command')
  expect(buttonsFor('', '{ systemctl show sssd.service; } > /tmp/out.log')).toBe('command')
  expect(buttonsFor('', 'voice-decision-pipeline decisions extract --second')).toBe('command')
  // Untagged or markdown, not a command: text to paste.
  expect(buttonsFor('', '## 10. Replace the hook')).toBe('text')
  expect(buttonsFor('markdown', '**A note.** Some text')).toBe('text')
  expect(buttonsFor('markdown', '! looks like a command')).toBe('text')
  expect(buttonsFor('', 'Take your instructions from maestro-drive-02')).toBe('text')
  // A Claude Code slash command is typed at the prompt, not run in bash.
  expect(buttonsFor('', '/plugin disable id-notes@id-notes')).toBe('text')
  expect(buttonsFor('', '/reload-plugins')).toBe('text')
  // Another language: left to Claude Code; an empty block gets nothing.
  expect(buttonsFor('python', 'print(1)')).toBeNull()
  expect(buttonsFor('json', '{"a": 1}')).toBeNull()
  expect(buttonsFor('ts', '! notACommand')).toBeNull()
  expect(buttonsFor('', '   \n')).toBeNull()
})

test('wrapped rows: at spaces where possible, mid-word for a word wider than the row', () => {
  expect(wrappedRows('', 10)).toBe(1)
  expect(wrappedRows('0123456789', 10)).toBe(1)
  expect(wrappedRows('01234567890', 10)).toBe(2)
  expect(wrappedRows('aaaa bbbb cccc', 10)).toBe(2)
  expect(wrappedRows('a'.repeat(25), 10)).toBe(3)
  expect(wrappedRows('日本語日本語', 10)).toBe(2)
  expect(codeRows('one\n\nthree', 10)).toBe(3)
  expect(codeRows('aaaa bbbb cccc\nx', 10)).toBe(3)
})

test('Copy takes the command without its ! or $', () => {
  expect(forTerminal('! git push origin main\n')).toBe('git push origin main')
  expect(forTerminal('$ make test')).toBe('make test')
  expect(forTerminal('ls -la')).toBe('ls -la')
})

test('Run joins a command continued with a trailing \\ into one line; Copy keeps its lines', () => {
  const source = '! git -C /repo \\\n    push --atomic \\\n    origin main v1.2.0\n'
  expect(forRun(source)).toBe('git -C /repo push --atomic origin main v1.2.0')
  expect(forTerminal(source)).toBe('git -C /repo \\\n    push --atomic \\\n    origin main v1.2.0')
  expect(forRun('make \\\r\n  test')).toBe('make test')
  expect(forRun('echo one\necho two')).toBe('echo one\necho two')
})

test('bash mode is read off the hint line: a change of wording that names bash or shell', () => {
  expect(isBashHint('! for bash mode · ? for shortcuts', '? for shortcuts')).toBe(true)
  expect(isBashHint('shell mode', '? for shortcuts')).toBe(true)
  expect(isBashHint('? for shortcuts', '? for shortcuts')).toBe(false)
  expect(isBashHint('esc to interrupt', '? for shortcuts')).toBe(false)
})

test('a command block: highlighted code, a cyan bar per row, Copy and Run under it', async ($, on) => {
  on('ui.render', engine as never)
  const ui = await $.ui.mount(BLOCK('', '! git push origin main') as never)
  const buttons = (await ui.findAll({ type: 'Button' })) as Node[]
  expect(buttons.map(b => b.props.label)).toEqual(['Copy', 'Run'])
  // The code goes to the engine's highlighter, with no colour of the mod's.
  const code = (await ui.findAll({ type: 'Code' })) as Node[]
  expect(code.map(c => c.props.source)).toEqual(['! git push origin main'])
  expect(code[0]?.props.language).toBeUndefined()
  // A bar for the code's one row and one for the button row, in cyan; the
  // glyphs cyan, a space either side.
  const texts = (await ui.findAll({ type: 'Text' })) as Node[]
  for (const t of texts) expect(t.props.color).toBe('cyan')
  expect(texts.map(textOf)).toEqual(['▕▏', '▕▏', ' ⧉ ', ' ▶ '])
  // The code and buttons sit between the gutters: 80 columns less 2 each side.
  const inner = ((await ui.findAll({ type: 'Box' })) as Node[]).find(b => b.props.width === 76)
  expect(inner).not.toBeUndefined()
  // The bars sit in the reply's gutter: the row is pulled two columns left,
  // in the flow, with nothing placed absolutely.
  const boxes = (await ui.findAll({ type: 'Box' })) as Node[]
  expect(boxes.find(b => b.props.marginLeft === -2)?.props.width).toBe(78)
  expect(boxes.filter(b => b.props.position === 'absolute')).toEqual([])
  await ui.unmount()
})

test('the border runs one bar per row, long lines wrapped between the gutters, and one for the buttons', async ($, on) => {
  on('ui.render', engine as never)
  // 30 columns: 2 for each gutter, 26 for the code. 'a'*60 takes 3 rows, 'cd x'
  // one, the buttons one.
  const ui = await $.ui.mount(BLOCK('bash', 'a'.repeat(60) + '\ncd x\n', true, 30) as never)
  const bars = ((await ui.findAll({ type: 'Text' })) as Node[]).filter(t => textOf(t) === '▕▏')
  expect(bars.length).toBe(5)
  const box = ((await ui.findAll({ type: 'Box' })) as Node[]).find(b => b.props.width === 26)
  expect(box).not.toBeUndefined()
  expect(((await ui.findAll({ type: 'Code' })) as Node[])[0]?.props.language).toBe('bash')
  await ui.unmount()
})

test('text to paste gets Copy alone, and Copy takes it whole', async ($, on) => {
  on('ui.render', engine as never)
  on('model.classify', () => ({ value: 'to-copy' }) as never)
  const copied: string[] = []
  on('ui.copy', (_, e) => (copied.push((e as { text: string }).text), { value: { isCopied: true } }) as never)
  const ui = await $.ui.mount(BLOCK('markdown', '! not a command, a heading\n## 10. Next\n') as never)
  expect(((await ui.findAll({ type: 'Button' })) as Node[]).map(b => b.props.label)).toEqual(['Copy'])
  await ui.unmount()
  const paste = await $.ui.mount(BLOCK('', '## 10. Replace the hook\nBody text\n') as never)
  expect(((await paste.findAll({ type: 'Button' })) as Node[]).map(b => b.props.label)).toEqual(['Copy'])
  await paste.press({ key: 'copy' })
  expect(copied).toEqual(['## 10. Replace the hook\nBody text'])
  await paste.unmount()
})

const REPLY = (text: string) => ({
  plugin: 'shell-buttons',
  component: 'AssistantMessage',
  requestId: `a-${text.length}`,
  props: { text, isFirstOfReply: true },
  surface: 'terminal',
})

test('an untagged fence read as display text is drawn as its own lines, with no code block or button', async ($, on) => {
  on('ui.render', engine as never)
  const asked: string[] = []
  on('model.classify', (_, e) => (asked.push((e as { text: string }).text), { value: 'to-read' }) as never)
  const ui = await $.ui.mount(BLOCK('', 'GSD ► RESEARCH DECISION\n') as never)
  expect(await ui.findAll({ type: 'Button' })).toEqual([])
  expect(await ui.findAll({ type: 'Code' })).toEqual([])
  // The lines as written, uncoloured, without the trailing newline the
  // engine's own drawing would keep.
  const texts = (await ui.findAll({ type: 'Text' })) as Node[]
  expect(texts.map(textOf)).toEqual(['GSD ► RESEARCH DECISION'])
  for (const t of texts) expect(t.props.color).toBeUndefined()
  expect(asked.length).toBe(1)
  await ui.unmount()
  // Commands, slash commands, markdown and other languages are never asked about.
  for (const b of [
    BLOCK('', '! git push origin main'),
    BLOCK('bash', 'ls'),
    BLOCK('', '/plugin disable id-notes@id-notes'),
    BLOCK('markdown', '**A note.**'),
    BLOCK('python', 'print(1)'),
  ]) {
    const other = await $.ui.mount(b as never)
    await other.unmount()
  }
  expect(asked.length).toBe(1)
})

test('text read as for copying keeps Copy, asked with the line before the fence; a failed answer keeps Copy', async ($, on) => {
  on('ui.render', engine as never)
  const asked: string[] = []
  on('model.classify', (_, e) => {
    const text = (e as { text: string }).text
    asked.push(text)
    if (text.includes('no answer')) throw new Error('request failed')
    return { value: 'to-copy' } as never
  })
  const reply = REPLY('Paste this into the new session:\n\n```\nTake your instructions from maestro-drive-02\n```\n')
  const message = await $.ui.mount(reply as never)
  const ui = await $.ui.mount(BLOCK('', 'Take your instructions from maestro-drive-02\n') as never)
  expect(((await ui.findAll({ type: 'Button' })) as Node[]).map(b => b.props.label)).toEqual(['Copy'])
  expect(asked.length).toBe(1)
  expect(asked[0]).toContain('Line before the block: Paste this into the new session:')
  expect(asked[0]).toContain('Take your instructions from maestro-drive-02')
  await ui.unmount()
  await message.unmount()
  const failed = await $.ui.mount(BLOCK('', 'no answer for this one\n') as never)
  expect(((await failed.findAll({ type: 'Button' })) as Node[]).map(b => b.props.label)).toEqual(['Copy'])
  await failed.unmount()
})

test('Copy says "Copy failed" when the clipboard was not written', async ($, on) => {
  on('ui.render', engine as never)
  const toasts: string[] = []
  on('ui.copy', () => ({ value: { isCopied: false } }) as never)
  on('ui.toast', (_, e) => (toasts.push(String((e as { text?: string }).text)), { value: undefined }) as never)
  const ui = await $.ui.mount(BLOCK('', '! git push origin main') as never)
  await ui.press({ key: 'copy' })
  expect(toasts).toEqual(['Copy failed'])
  await ui.unmount()
})

const HINT = (hint: string) => ({
  plugin: 'shell-buttons',
  component: 'PromptHint',
  requestId: 'prompt-hint',
  props: { hint, isDraft: false, isWorking: false },
  surface: 'terminal',
})

test('Copy copies the terminal form; Run asks for !, then inserts the bare command once in bash mode', async ($, on) => {
  on('ui.render', engine as never)
  const copied: string[] = []
  const filled: { text: string; mode?: string }[] = []
  const toasts: string[] = []
  on('ui.copy', (_, e) => (copied.push((e as { text: string }).text), { value: { isCopied: true } }) as never)
  on('prompt.fill', (_, e) => (filled.push(e as { text: string; mode?: string }), { isFilled: true }) as never)
  const raised: string[] = []
  on('ui.toast', (_, e) => {
    toasts.push(String((e as { text?: string }).text))
    raised.push(JSON.stringify(e))
    return { value: undefined } as never
  })

  const normal = await $.ui.mount(HINT('? for shortcuts') as never)
  const ui = await $.ui.mount(BLOCK('', '! git push origin main') as never)
  await ui.press({ key: 'copy' })
  expect(copied).toEqual(['git push origin main'])
  expect(toasts).toEqual(['Copied!'])
  toasts.length = 0

  await ui.press({ key: 'run' })
  expect(toasts).toEqual(['Type ! to run'])
  expect(filled).toEqual([])

  // The person types `!`: the hint line's wording changes to bash mode.
  const bash = await $.ui.mount({ ...HINT('! for bash mode'), requestId: 'prompt-hint-2' } as never)
  const again = await $.ui.mount({ ...HINT('! for bash mode'), requestId: 'prompt-hint-3' } as never)
  expect(filled.map(f => [f.text, f.mode])).toEqual([['git push origin main', 'insert']])
  expect(toasts).toEqual(['Type ! to run'])
  // A toast box in the top right, not the notification bar.
  for (const r of raised) expect(r).not.toContain('"bar"')
  for (const u of [normal, ui, bash, again]) await u.unmount()
})

test('any other key cancels Run: nothing is inserted when bash mode comes later', async ($, on) => {
  on('ui.render', engine as never)
  const filled: string[] = []
  const toasts: string[] = []
  on('prompt.fill', (_, e) => (filled.push((e as { text: string }).text), { isFilled: true }) as never)
  on('ui.toast', (_, e) => (toasts.push(String((e as { text?: string }).text)), { value: undefined }) as never)
  on('prompt.edit', (_, e) => e as never)

  const normal = await $.ui.mount(HINT('? for shortcuts') as never)
  const ui = await $.ui.mount(BLOCK('', '! git push origin main') as never)
  await ui.press({ key: 'run' })
  await $.prompt.edit({ text: '', inputText: 'x', cursor: 0, start: 0, end: 0, origin: { kind: 'person' } } as never)
  expect(toasts).toEqual(['Type ! to run', 'Run cancelled'])
  const bash = await $.ui.mount({ ...HINT('! for bash mode'), requestId: 'prompt-hint-4' } as never)
  expect(filled).toEqual([])
  for (const u of [normal, ui, bash]) await u.unmount()
})

test('code in another language, and a fence still streaming, are left to the engine', async ($, on) => {
  on('ui.render', engine as never)
  for (const b of [BLOCK('python', 'print(1)'), BLOCK('json', '{"a": 1}'), BLOCK('bash', '', false)]) {
    const ui = await $.ui.mount(b as never)
    expect(await ui.findAll({ type: 'Button' })).toEqual([])
    expect(await ui.findAll({ type: 'Code' })).toEqual([])
    for (const t of (await ui.findAll({ type: 'Text' })) as Node[]) expect(t.props.color).toBeUndefined()
    await ui.unmount()
  }
})

test('the fence source goes to Code with tabs as spaces, no other control characters, no trailing newline', () => {
  expect(asText('a\n\tb\n')).toBe('a\n    b')
  expect(asText('x\u0007y\r\n')).toBe('xy')
  expect(asText('  kept indent\n    deeper')).toBe('  kept indent\n    deeper')
})

test('a fence inside a list item is lifted to the top level, unindented, with blank lines round it', () => {
  const reply = [
    'Then three commands:',
    '',
    '1. **The fail-first run.** It pulls and runs the checks.',
    '   ```bash',
    '   ssh -t dev-box "bash -lc \'cd ~/repos && git pull\'"',
    '   ```',
    '2. **Install.** It installs Chrome.',
    '   ```bash',
    '   ssh -t dev-box "setup.sh --yes"',
    '     indented further',
    '   ```',
    'After.',
  ].join('\n')
  expect(liftFences(reply)).toBe(
    [
      'Then three commands:',
      '',
      '1. **The fail-first run.** It pulls and runs the checks.',
      '',
      '```bash',
      'ssh -t dev-box "bash -lc \'cd ~/repos && git pull\'"',
      '```',
      '',
      '2. **Install.** It installs Chrome.',
      '',
      '```bash',
      'ssh -t dev-box "setup.sh --yes"',
      '  indented further',
      '```',
      '',
      'After.',
    ].join('\n'),
  )
})

test('top-level fences, text with no fences and an unclosed fence are left as written', () => {
  const top = ['Run this:', '', '```bash', '  ! git push', '```'].join('\n')
  expect(liftFences(top)).toBe(top)
  expect(liftFences('No code here.\n- a list item')).toBe('No code here.\n- a list item')
  const open = ['1. Step', '   ```bash', '   ls'].join('\n')
  expect(liftFences(open)).toBe(open)
})

test('the reply hook passes the lifted text on, and leaves other replies alone', async ($, on) => {
  const seen: string[] = []
  on('ui.render', ($, e) => {
    seen.push(String((e as { props: { text?: string } }).props.text ?? ''))
    const { Text } = ($ as never as { ui: { resolve: (e: unknown) => { Text: (p: unknown) => unknown } } }).ui.resolve(e)
    return <Text>x</Text>
  })
  const reply = ['1. Step', '   ```bash', '   ls -la', '   ```'].join('\n')
  for (const text of [reply, 'Plain text.']) {
    const ui = await $.ui.mount({
      plugin: 'shell-buttons',
      component: 'AssistantMessage',
      requestId: `a-${text.length}`,
      props: { text, isFirstOfReply: true },
      surface: 'terminal',
    } as never)
    await ui.unmount()
  }
  expect(seen).toEqual([['1. Step', '', '```bash', 'ls -la', '```'].join('\n'), 'Plain text.'])
})
