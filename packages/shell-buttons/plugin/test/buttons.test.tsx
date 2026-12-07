import { expect, test } from 'claude-code/testing'

import { forTerminal, isBashHint, isShell } from '../hooks/register'

type Node = { type: string; props: Record<string, unknown>; children: unknown[] }

const engine = ($: never, e: { props: Record<string, unknown> }) => {
  const { Text } = ($ as { ui: { resolve: (e: unknown) => { Text: (p: unknown) => unknown } } }).ui.resolve(e)
  return <Text>{String(e.props.source ?? '')}</Text>
}

const BLOCK = (language: string, source: string, isClosed = true) => ({
  plugin: 'shell-buttons',
  component: 'CodeBlock',
  requestId: `b-${language}-${source.length}`,
  props: { language, source, isClosed },
  surface: 'terminal',
})

test('shell fences and bare fences starting with "! " get buttons; other code does not', () => {
  expect(isShell('bash', 'ls -la')).toBe(true)
  expect(isShell('console', '$ make')).toBe(true)
  expect(isShell('', '! git -C /repo push origin main')).toBe(true)
  expect(isShell('', '\n! ls\n')).toBe(true)
  expect(isShell('', 'just some text')).toBe(false)
  expect(isShell('ts', '! notACommand')).toBe(false)
  expect(isShell('python', 'print(1)')).toBe(false)
})

test('Copy takes the command without its ! or $', () => {
  expect(forTerminal('! git push origin main\n')).toBe('git push origin main')
  expect(forTerminal('$ make test')).toBe('make test')
  expect(forTerminal('ls -la')).toBe('ls -la')
})

test('bash mode is read off the hint line: a change of wording that names bash or shell', () => {
  expect(isBashHint('! for bash mode · ? for shortcuts', '? for shortcuts')).toBe(true)
  expect(isBashHint('shell mode', '? for shortcuts')).toBe(true)
  expect(isBashHint('? for shortcuts', '? for shortcuts')).toBe(false)
  expect(isBashHint('esc to interrupt', '? for shortcuts')).toBe(false)
})

test('a closed shell fence is drawn as usual with Copy and Run under it, past the gutter', async ($, on) => {
  on('ui.render', engine as never)
  const ui = await $.ui.mount(BLOCK('', '! git push origin main') as never)
  const buttons = (await ui.findAll({ type: 'Button' })) as Node[]
  expect(buttons.map(b => b.props.label)).toEqual(['Copy', 'Run'])
  // Drawn as blue glyphs, not words.
  const glyphs = ((await ui.findAll({ type: 'Text' })) as Node[]).filter(t => t.props.color === '#5fafff')
  // A space either side, so the highlight pads the glyph.
  expect(glyphs.map(t => (t.children as string[]).join(''))).toEqual([' ⧉ ', ' ▶ '])
  // One cell of padding plus the button's own leading space puts the glyph in column 2.
  const row = ((await ui.findAll({ type: 'Box' })) as Node[]).find(b => b.props.paddingLeft === 1)
  expect(row).not.toBeUndefined()
  expect((await ui.find({ type: 'Text', text: '! git push origin main' })) !== undefined).toBe(true)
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

test('other code, and a fence still streaming, are left to the engine', async ($, on) => {
  on('ui.render', engine as never)
  for (const b of [BLOCK('python', 'print(1)'), BLOCK('bash', '', false)]) {
    const ui = await $.ui.mount(b as never)
    expect(await ui.findAll({ type: 'Button' })).toEqual([])
    await ui.unmount()
  }
})
