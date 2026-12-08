import { expect, test } from 'claude-code/testing'

import { cardSize } from '../hooks/register'

const REPLY = [
  '## Status of F6',
  '',
  'F6 is still open, and **1b** needs your answer. The **generated-files check** stays, *D-18* holds and [K9](https://example.com) is linked.',
  '',
  '- Bullet with F83',
  '  - Nested C3.7',
  '1. Numbered item 12',
  '',
  '> Quote with ASGN-06',
  '',
  '| Id | Note |',
  '|---|---|',
  '| §8.2a | cell |',
  '',
  'Run `git log F6..main` first.',
  '',
  '```',
  'F6 in a fence',
  '```',
].join('\n')

const IDS = ['F6', '1b', 'D-18', 'K9', 'F83', 'C3.7', 'item 12', 'ASGN-06', '§8.2a']

const MESSAGE = {
  plugin: 'id-notes',
  component: 'AssistantMessage',
  requestId: 'reply-1',
  props: { text: REPLY, isFirstOfReply: true },
} as const

test('the engine draws the block with ids bold, and a chip row follows it', async ($, on) => {
  on('state.get', () => ({
    value: { value: [{ answer: REPLY, notes: Object.fromEntries(IDS.map(id => [id, `what ${id} is`])) }], version: 1 },
  }))
  // Stands for the engine: draws the text it is handed.
  on('ui.render', ($, e) => {
    const { Text } = $.ui.resolve(e)
    return <Text>{'text' in e.props ? String(e.props.text) : ''}</Text>
  })

  for (const surface of ['terminal', 'desktop', 'vscode', 'mobile'] as const) {
    const ui = await $.ui.mount({ ...MESSAGE, surface })
    const engine = await ui.find({ type: 'Text', text: /Status of/ })
    expect(engine?.text).toContain('**F6** is still open')
    expect(engine?.text).toContain('The **generated-files check** stays')
    for (const id of IDS) {
      expect([id, (await ui.findAll({ type: 'Text', text: id })).length > 0]).toEqual([id, true])
      expect([id, (await ui.find({ type: 'Text', text: `: what ${id} is` })) !== undefined]).toEqual([id, true])
    }
    await ui.unmount()
  }
})

test('a block with no marked id is left to the engine', async ($, on) => {
  on('state.get', () => ({ value: { value: [{ answer: 'Nothing here.', notes: { F6: 'x' } }], version: 1 } }))
  on('ui.render', ($, e) => {
    const { Text } = $.ui.resolve(e)
    return <Text>engine</Text>
  })
  const ui = await $.ui.mount({ ...MESSAGE, props: { text: 'Nothing here.', isFirstOfReply: true }, surface: 'terminal' })
  expect(await ui.drawn()).toMatchObject({ type: 'Text' })
  await ui.unmount()
})

// The reply that first showed the squeeze: about 20 criteria rows named at once.
const MANY = Array.from({ length: 20 }, (_, k) => `C${k + 1}.${(k % 3) + 1}`)
const LONG_NOTE = 'a criteria row that the WorkSpace reruns bring back to current, with its script named'

type Node = { type: string; props: Record<string, unknown>; children: unknown[] }
const kids = (n: Node) => n.children.filter((c): c is Node => typeof c === 'object' && c !== null)
// What a drawn element shows: its strings, and its children's, in order.
const textOf = (n: unknown): string =>
  typeof n === 'string' ? n : typeof n === 'object' && n !== null ? ((n as Node).children ?? []).map(textOf).join('') : ''

test('many chips wrap onto lines that fit, each card above its own line and inside the screen', async ($, on) => {
  const reply = `Rows ${MANY.join(', ')} are stale.`
  on('state.get', () => ({
    value: { value: [{ answer: reply, notes: Object.fromEntries(MANY.map(id => [id, LONG_NOTE])) }], version: 1 },
  }))
  on('ui.render', ($, e) => {
    const { Text } = $.ui.resolve(e)
    return <Text>{'text' in e.props ? String(e.props.text) : ''}</Text>
  })

  const columns = 40
  const room = columns - 2
  const ui = await $.ui.mount({
    ...MESSAGE,
    props: { text: reply, isFirstOfReply: true },
    surface: 'terminal',
    viewport: { columns, rows: 24 },
  })
  const lines = ((await ui.findAll({ type: 'Box' })) as Node[]).filter(
    b => b.props.flexDirection === 'row' && b.props.columnGap === 2,
  )
  expect(lines.length).toBeGreaterThan(1)
  // An orange bar in the gutter beside each chip line.
  const bars = ((await ui.findAll({ type: 'Text' })) as Node[]).filter(t => textOf(t) === '▕▏')
  expect(bars.length).toBe(lines.length)
  for (const b of bars) expect(b.props).toMatchObject({ color: '#ff8700', bold: true })

  const seen: string[] = []
  for (const line of lines) {
    const chips = kids(line).filter(c => c.props.position !== 'absolute')
    const cards = kids(line).filter(c => c.props.position === 'absolute')
    const ids = chips.map(textOf)
    seen.push(...ids)
    // Every chip keeps its width, and the line fits the screen.
    for (const c of chips) expect(c.props.flexShrink).toBe(0)
    expect(ids.join('  ').length).toBeLessThanOrEqual(room)
    // One card per chip on this line, at the left margin, no wider than the
    // screen, and tall enough that its bottom sits just above the line.
    expect(cards.map(c => textOf(c).split(':')[0])).toEqual(ids)
    for (const card of cards) {
      expect(card.props.left).toBe(0)
      expect(card.props.width as number).toBeLessThanOrEqual(room)
      expect(card.props.top).toBe(-cardSize(textOf(card).split(':')[0], LONG_NOTE, room).rows)
    }
  }
  expect(seen).toEqual(MANY)
  await ui.unmount()
})

test('a bare id has an orange chip, an explained one a dim chip', async ($, on) => {
  on('state.get', () => ({
    value: {
      value: [{ answer: REPLY, notes: Object.fromEntries(IDS.map(id => [id, `what ${id} is`])), explained: ['K9'] }],
      version: 1,
    },
  }))
  on('ui.render', ($, e) => {
    const { Text } = $.ui.resolve(e)
    return <Text>{'text' in e.props ? String(e.props.text) : ''}</Text>
  })
  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount({ ...MESSAGE, surface })
    const k9 = (await ui.findAll({ type: 'Text', text: 'K9' })).filter(t => t.text === 'K9')
    const f6 = (await ui.findAll({ type: 'Text', text: 'F6' })).filter(t => t.text === 'F6')
    expect(k9.length).toBeGreaterThan(0)
    for (const t of k9) expect([t.props.dimColor, t.props.color]).toEqual([true, undefined])
    expect(f6.length).toBeGreaterThan(0)
    for (const t of f6) expect([t.props.bold, t.props.color]).toEqual([true, '#ff8700'])
    await ui.unmount()
  }
})

test('after a turn, every id is marked; the model is asked only for ids the reply gave no note', async ($, on) => {
  const answer = 'G6 is still open. C3.7 (the skip for committed text) is built.'
  const prompts: string[] = []
  on('session.info', () => ({ value: { transcriptPath: '' } as never }))
  on('model.fork', (_, e) => {
    prompts.push(String((e as { prompt?: unknown }).prompt))
    return { value: { isAnswered: true, text: 'G6: the held-back fix', usage: {} } as never }
  })
  on('turn.complete', (_, e) => ({ text: e.answer, reason: 'answer' }) as never)
  on('ui.render', ($, e) => {
    const { Text } = $.ui.resolve(e)
    return <Text>{'text' in e.props ? String(e.props.text) : ''}</Text>
  })

  await $.turn.complete({ answer, durationMs: 1, isAborted: false, turnId: 't1', reason: 'answer' } as never)

  // The marking runs after the turn, unawaited, so the reply is never held
  // back: wait for its note to be drawn.
  const drawnNote = async () => {
    const ui = await $.ui.mount({ ...MESSAGE, props: { text: answer, isFirstOfReply: true }, surface: 'terminal' })
    const found = await ui.find({ type: 'Text', text: ': the held-back fix' })
    await ui.unmount()
    return found !== undefined
  }
  for (let k = 0; k < 200 && !(await drawnNote()); k++) await new Promise(r => setTimeout(r, 5))

  expect(prompts).toHaveLength(1)
  expect(prompts[0]).toContain('references: G6.')
  expect(prompts[0]).not.toContain('references: C3.7')

  const ui = await $.ui.mount({ ...MESSAGE, props: { text: answer, isFirstOfReply: true }, surface: 'terminal' })
  expect((await ui.find({ type: 'Text', text: /still open/ }))?.text).toContain('**G6** is still open. **C3.7** (the skip')
  expect(await ui.find({ type: 'Text', text: ': the held-back fix' })).not.toBeUndefined()
  expect(await ui.find({ type: 'Text', text: ': the skip for committed text' })).not.toBeUndefined()
  const chips = (id: string) => ui.findAll({ type: 'Text', text: id }).then(ts => ts.filter(t => t.text === id))
  expect((await chips('C3.7')).map(t => t.props.dimColor)).toEqual([true, true])
  expect((await chips('G6')).map(t => t.props.color)).toEqual(['#ff8700', '#ff8700'])
  await ui.unmount()
})

test('a block another mod re-laid out (a fence lifted out of a list) still finds its reply', async ($, on) => {
  const stored = ['Then step D-18:', '', '1. Pull first.', '   ```bash', '   git pull', '   ```', '2. Then item 12.'].join('\n')
  const drawn = ['Then step D-18:', '', '1. Pull first.', '', '```bash', 'git pull', '```', '', '2. Then item 12.'].join('\n')
  on('state.get', () => ({
    value: { value: [{ answer: stored, notes: { 'D-18': 'the decision', 'item 12': 'the item' } }], version: 1 },
  }))
  on('ui.render', ($, e) => {
    const { Text } = $.ui.resolve(e)
    return <Text>{'text' in e.props ? String(e.props.text) : ''}</Text>
  })
  const ui = await $.ui.mount({ ...MESSAGE, requestId: 'lifted', props: { text: drawn, isFirstOfReply: true }, surface: 'terminal' })
  expect((await ui.find({ type: 'Text', text: /Then step/ }))?.text).toContain('**D-18**')
  expect((await ui.findAll({ type: 'Text', text: 'item 12' })).length).toBeGreaterThan(0)
  await ui.unmount()
})
