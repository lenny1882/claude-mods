import { expect, test } from 'claude-code/testing'

import { apply, fromTranscript, lastFromTranscript, likeness, openItems, openList, parse, parseArgs, strip } from '../hooks/register'

type Node = { type: string; props: Record<string, unknown>; children: unknown[] }
const textOf = (n: unknown): string =>
  typeof n === 'string' ? n : typeof n === 'object' && n !== null ? ((n as Node).children ?? []).map(textOf).join('') : ''

const REPLY = [
  'Built it. The tests pass.',
  '',
  '⎸ F21. The push command for main, the branch and the tag in one line.  ',
  '⎸ F22. A version that pins the card to the left edge.  ',
  '⎸F460. A later one, once the count has climbed.  ',
].join('\n')

const engine = ($: never, e: { props: Record<string, unknown> }) => {
  const { Text } = ($ as { ui: { resolve: (e: unknown) => { Text: (p: unknown) => unknown } } }).ui.resolve(e)
  return <Text>{String(e.props.text ?? '')}</Text>
}

test('parse reads the item lines, whatever the padding before the tag', () => {
  expect(parse(REPLY).items).toEqual([
    { n: 21, text: 'The push command for main, the branch and the tag in one line.' },
    { n: 22, text: 'A version that pins the card to the left edge.' },
    { n: 460, text: 'A later one, once the count has climbed.' },
  ])
})

test('parse reads picked and dropped lines; other lines are not items', () => {
  const p = parse(
    ['See F21 above.', '1. Not an item.', '⎸ Picked: F21 f24  ', '⎸ Dropped: F26 — the hook it fixed is gone  '].join('\n'),
  )
  expect(p).toEqual({ items: [], picked: [21, 24], dropped: [{ n: 26, why: 'the hook it fixed is gone' }] })
})

test('strip removes the lines and keeps the rest of the reply', () => {
  expect(strip(REPLY)).toBe('Built it. The tests pass.')
  expect(strip('⎸ Picked: F3  ')).toBe('')
})

test('a re-offer under a new number with most of the same words is folded into the open item', () => {
  let all = apply({}, parse('⎸ F21. The push command for main, the branch and the tag in one line.'))
  all = apply(all, parse('⎸ F30. The push command for main, the release branch and the tag in one line.'))
  expect(all['30']?.same).toBe(21)
  expect(openItems(all).map(it => it.n)).toEqual([21])
  expect(likeness('Make the update script log to a file', 'Stamp tool rows with their duration')).toBeLessThan(0.6)
})

test('a re-offer under its own number keeps one item; picked and dropped close items', () => {
  let all = apply({}, parse(REPLY))
  all = apply(all, parse('⎸ F22. A version that pins the card to the left edge of the screen.'))
  expect(Object.keys(all).sort()).toEqual(['21', '22', '460'])
  all = apply(all, parse('⎸ Picked: f21\n⎸ Dropped: F460 — no longer applies'))
  expect(all['21']?.state).toBe('picked')
  expect(all['460']).toMatchObject({ state: 'dropped', why: 'no longer applies' })
  expect(openItems(all).map(it => it.n)).toEqual([22])
})

test('picking a folded number picks the item it was folded into', () => {
  let all = apply({}, parse('⎸ F21. The push command for main, the branch and the tag in one line.'))
  all = apply(all, parse('⎸ F30. The push command for main, the release branch and the tag in one line.'))
  all = apply(all, parse('⎸ Picked: F30'))
  expect(all['21']?.state).toBe('picked')
  expect(openItems(all)).toEqual([])
})

test("a transcript's replies rebuild the items in order; subagents' are left out", () => {
  const row = (text: string, isSidechain = false) =>
    JSON.stringify({ type: 'assistant', isSidechain, message: { content: [{ type: 'text', text }] } })
  const all = fromTranscript(
    [row(REPLY), row('⎸ F99. A subagent item.', true), row('⎸ Picked: F21'), 'not json'].join('\n'),
  )
  expect(openItems(all).map(it => it.n)).toEqual([22, 460])
  expect(all['99']).toBeUndefined()
})

test('the open list told to the model names each open item the last reply offered, with its number', () => {
  const all = apply(apply({}, parse(REPLY)), parse('⎸ Picked: F21'))
  const t = openList(all, [21, 22, 460])
  expect(t).toContain('F22. A version that pins the card to the left edge.')
  expect(t).not.toContain('F21.')
  expect(openList({}, [])).toBe('')
})

test('an open item the last reply did not offer is not told to the model', () => {
  const all = apply({}, parse(REPLY))
  const t = openList(all, [22])
  expect(t).toContain('F22.')
  expect(t).not.toContain('F21.')
  expect(t).not.toContain('F460.')
  expect(openList(all, [])).toBe('')
  expect(openItems(all).map(it => it.n)).toEqual([21, 22, 460])
})

test('a re-offer folded into an open item tells the model the older number', () => {
  const all = apply(apply({}, parse(REPLY)), parse('⎸ F30. A version that pins the card to the left edge, again.'))
  expect(openList(all, [30])).toContain('F22. A version that pins the card')
})

test("the transcript's last reply gives the numbers it offered", () => {
  const row = (text: string) => JSON.stringify({ type: 'assistant', message: { content: [{ type: 'text', text }] } })
  expect(lastFromTranscript([row(REPLY), row('⎸ F22. Again.')].join('\n'))).toEqual([22])
  expect(lastFromTranscript([row(REPLY), row('Done.')].join('\n'))).toEqual([])
})

test('a reply is drawn without its lines, then one bordered row per line with state marks', async ($, on) => {
  on('ui.render', engine as never)
  const all = apply(apply({}, parse(REPLY)), parse('⎸ Picked: F21\n⎸ Dropped: F460 — gone'))
  on('state.get', () => ({ value: { value: all, version: 1 } }))
  const ui = await $.ui.mount({
    plugin: 'related-items',
    component: 'AssistantMessage',
    requestId: 'r1',
    props: { text: REPLY, isFirstOfReply: true },
    surface: 'terminal',
  } as never)
  const texts = ((await ui.findAll({ type: 'Text' })) as Node[]).map(textOf)
  expect(texts).toContain('Built it. The tests pass.')
  expect(texts.some(t => t.includes('⎸'))).toBe(false)
  // A thin stripe centred in the two-cell gutter: right eighth, then left eighth.
  const bars = ((await ui.findAll({ type: 'Text' })) as Node[]).filter(t => textOf(t) === '▕▏')
  expect(bars).toHaveLength(3)
  for (const b of bars) expect(b.props).toMatchObject({ bold: true, color: '#af87ff' })
  // The border sits in the gutter: the list's row Box has no left margin.
  const listRow = ((await ui.findAll({ type: 'Box' })) as Node[]).find(
    b => b.props.flexDirection === 'row' && (b.children as Node[]).length === 2,
  )
  expect(listRow?.props.marginLeft).toBeUndefined()
  const labels = ((await ui.findAll({ type: 'Text' })) as Node[]).filter(
    t => /^F\d+\. *$/.test(textOf(t)) && t.props.bold === true,
  )
  // From column 2, each padded on its right to the widest label.
  expect(labels.map(textOf)).toEqual(['F21. ', 'F22. ', 'F460.'])
  for (const l of labels) expect(l.props).toMatchObject({ bold: true, color: '#af87ff' })
  expect(texts.some(t => t.startsWith('F21.  ✓ '))).toBe(true)

  const struck = ((await ui.findAll({ type: 'Text' })) as Node[]).find(
    t => textOf(t) === 'A later one, once the count has climbed.',
  )
  expect(struck?.props.strikethrough).toBe(true)
  // The dropped item's label is struck too, without the padding after it; the
  // picked and open ones are not.
  const tags = ((await ui.findAll({ type: 'Text' })) as Node[]).filter(
    t => /^F\d+\.$/.test(textOf(t)) && t.props.bold !== true,
  )
  expect(tags.map(t => [textOf(t), t.props.strikethrough])).toEqual([
    ['F21.', false],
    ['F22.', false],
    ['F460.', true],
  ])
  await ui.unmount()
})

test('a reply with no list is left to the engine', async ($, on) => {
  on('ui.render', engine as never)
  const ui = await $.ui.mount({
    plugin: 'related-items',
    component: 'AssistantMessage',
    requestId: 'r2',
    props: { text: 'Nothing held back.', isFirstOfReply: true },
    surface: 'terminal',
  } as never)
  expect(((await ui.drawn()) as unknown as Node).type).toBe('Text')
  await ui.unmount()
})

test('in the fullscreen layout the count floats at the right, inset by the gutter, on the row against the prompt bar', async ($, on) => {
  on('ui.render', ($, e) => {
    const { Box } = ($ as never as { ui: { resolve: (e: unknown) => { Box: (p: unknown) => unknown } } }).ui.resolve(e)
    return <Box />
  })
  on('state.get', () => ({ value: { value: apply({}, parse(REPLY)), version: 1 } }))
  const ui = await $.ui.mount({
    plugin: 'related-items',
    component: 'BesidePrompt',
    props: { maxColumns: 20, floatRows: 5, floatColumns: 40, isWorking: false, view: { isScrolledBack: false } },
    surface: 'terminal',
    viewport: { columns: 105, rows: 40, isFullscreen: true },
  } as never)
  const float = ((await ui.findAll({ type: 'Box' })) as Node[]).find(b => b.props.position === 'absolute')
  expect(float?.props).toMatchObject({ anchor: 'above', bottom: -1, right: 2 })
  expect(textOf(float)).toBe('Related items: 3')
  await ui.unmount()
})

test('on the main screen the band says how many items are open, and is not drawn when none are', async ($, on) => {
  on('ui.render', ($, e) => {
    const { Text } = ($ as never as { ui: { resolve: (e: unknown) => { Text: (p: unknown) => unknown } } }).ui.resolve(e)
    return <Text>engine band</Text>
  })
  let state = apply({}, parse(REPLY))
  on('state.get', () => ({ value: { value: state, version: 1 } }))
  const MAIN = { columns: 105, rows: 40, isFullscreen: false }
  const ui = await $.ui.mount({ plugin: 'related-items', component: 'AbovePrompt', props: {}, surface: 'terminal', viewport: MAIN } as never)
  const band = (await ui.find({ type: 'Text' })) as unknown as Node
  expect(textOf(band)).toBe('Related items: 3')
  expect(band.props).toMatchObject({ bold: true, color: '#af87ff' })
  // In line with the text above it, past the two-cell gutter.
  const boxes = (await ui.findAll({ type: 'Box' })) as Node[]
  expect(boxes.some(b => b.props.paddingLeft === 2 && textOf(b) === 'Related items: 3')).toBe(true)
  await ui.unmount()

  state = apply(state, parse('⎸ Picked: F21 F22\n⎸ Dropped: F460'))
  const none = await $.ui.mount({ plugin: 'related-items', component: 'AbovePrompt', props: {}, surface: 'terminal', viewport: MAIN } as never)
  expect(textOf(await none.drawn())).toBe('engine band')
  await none.unmount()
})

test('after a turn the reply\'s items are kept, and each prompt carries the open list', async ($, on) => {
  on('turn.complete', (_, e) => ({ text: (e as { answer: string }).answer, reason: 'answer' }) as never)
  on('session.info', () => ({ value: { transcriptPath: '' } as never }))
  on('classic.UserPromptSubmit', () => ({}) as never)
  await $.turn.complete({ answer: REPLY, durationMs: 1, isAborted: false, turnId: 't1', reason: 'answer' } as never)
  let r: { additionalContext?: string[] } = {}
  for (let k = 0; k < 50; k++) {
    r = (await $.classic.UserPromptSubmit({ prompt: 'do F21' } as never)) as never
    if (r.additionalContext?.length) break
    await new Promise(res => setTimeout(res, 5))
  }
  expect(r.additionalContext?.[0]).toContain('F21. The push command for main')
})

test('a reply that does not offer an item again drops it from what the next prompt carries', async ($, on) => {
  on('turn.complete', (_, e) => ({ text: (e as { answer: string }).answer, reason: 'answer' }) as never)
  on('session.info', () => ({ value: { transcriptPath: '' } as never }))
  on('classic.UserPromptSubmit', () => ({}) as never)
  await $.turn.complete({ answer: REPLY, durationMs: 1, isAborted: false, turnId: 't1', reason: 'answer' } as never)
  await $.turn.complete({
    answer: 'Answered.\n\n⎸ F22. A version that pins the card to the left edge.  ',
    durationMs: 1,
    isAborted: false,
    turnId: 't2',
    reason: 'answer',
  } as never)
  let r: { additionalContext?: string[] } = {}
  for (let k = 0; k < 50; k++) {
    r = (await $.classic.UserPromptSubmit({ prompt: 'next?' } as never)) as never
    if (r.additionalContext?.[0]?.includes('F22.') && !r.additionalContext[0].includes('F21.')) break
    await new Promise(res => setTimeout(res, 5))
  }
  expect(r.additionalContext?.[0]).toContain('F22.')
  expect(r.additionalContext?.[0]).not.toContain('F21.')
  expect(r.additionalContext?.[0]).not.toContain('F460.')
  await $.turn.complete({ answer: 'Done.', durationMs: 1, isAborted: false, turnId: 't3', reason: 'answer' } as never)
  for (let k = 0; k < 50; k++) {
    r = (await $.classic.UserPromptSubmit({ prompt: 'next?' } as never)) as never
    if (!r.additionalContext?.length) break
    await new Promise(res => setTimeout(res, 5))
  }
  expect(r.additionalContext ?? []).toEqual([])
})

test("picked and dropped rows put their mark where the labels' F sits", async ($, on) => {
  on('ui.render', engine as never)
  const marks = '⎸ Picked: F21\n⎸ Dropped: F22 — gone'
  on('state.get', () => ({ value: { value: apply(apply({}, parse(REPLY)), parse(marks)), version: 1 } }))
  const draw = async (text: string) => {
    const ui = await $.ui.mount({
      plugin: 'related-items',
      component: 'AssistantMessage',
      requestId: `r-${text.length}`,
      props: { text, isFirstOfReply: true },
      surface: 'terminal',
    } as never)
    const texts = ((await ui.findAll({ type: 'Text' })) as Node[]).map(textOf)
    await ui.unmount()
    return texts
  }
  // Labels start in column 2, so the mark is in the label column's first cell,
  // and the text after it lines up with the items' texts.
  const two = await draw(['⎸  F21. One.', '⎸  F22. Two.', marks].join('\n'))
  expect(two).toContain('✓    picked F21')
  expect(two).toContain('✗    dropped F22 — gone')
  // With a three-digit label in the list, the column is one cell wider.
  const three = await draw([REPLY, marks].join('\n'))
  expect(three).toContain('✓     picked F21')
})

test('/items answers the open items alone, past the gutter, labels padded to the widest', async ($, on) => {
  on('state.get', () => ({ value: { value: apply(apply({}, parse(REPLY)), parse('⎸ Picked: F21')), version: 1 } }))
  on('command.run', () => ({ text: '' }) as never)
  const r = (await $.command.run({ command: 'items', args: '' } as never)) as { text: string }
  // Past the two-cell gutter, each label padded on its right to the widest.
  expect(r.text).toBe(['  F22.  A version that pins the card to the left edge.', '  F460. A later one, once the count has climbed.'].join('\n'))
})

test('/items is drawn as the bordered list alone, with no heading', async ($, on) => {
  on('ui.render', engine as never)
  on('state.get', () => ({ value: { value: apply({}, parse(REPLY)), version: 1 } }))
  const ui = await $.ui.mount({
    plugin: 'related-items',
    component: 'CommandOutput',
    requestId: 'c1',
    props: { command: 'items', args: '', text: 'x', isErrored: false },
    surface: 'terminal',
  } as never)
  const texts = (await ui.findAll({ type: 'Text' })) as Node[]
  expect(texts.some(t => textOf(t).includes('Related items'))).toBe(false)
  expect(texts.filter(t => textOf(t) === '▕▏')).toHaveLength(3)
  expect(texts.map(textOf)).toContain('F21.  The push command for main, the branch and the tag in one line.')
  await ui.unmount()
})

test("another command's output is left to the engine", async ($, on) => {
  on('ui.render', engine as never)
  const ui = await $.ui.mount({
    plugin: 'related-items',
    component: 'CommandOutput',
    requestId: 'c2',
    props: { command: 'cost', args: '', text: 'Total cost: 0', isErrored: false },
    surface: 'terminal',
  } as never)
  expect(textOf(await ui.drawn())).toBe('Total cost: 0')
  await ui.unmount()
})

test('/items done and drop read their numbers, with or without the F', () => {
  expect(parseArgs('done F21 f22 23')).toEqual({ action: 'picked', ns: [21, 22, 23] })
  expect(parseArgs('DROP F26')).toEqual({ action: 'dropped', ns: [26] })
  expect(parseArgs('')).toBeNull()
  expect(parseArgs('list')).toBeNull()
})

test('/items done closes items by hand, and says which numbers it does not know', async ($, on) => {
  on('command.run', () => ({ text: '' }) as never)
  on('turn.complete', (_, e) => ({ text: (e as { answer: string }).answer, reason: 'answer' }) as never)
  on('session.info', () => ({ value: { transcriptPath: '' } as never }))
  await $.turn.complete({ answer: REPLY, durationMs: 1, isAborted: false, turnId: 't1', reason: 'answer' } as never)
  let r = (await $.command.run({ command: 'items', args: 'done F21 F99' } as never)) as { text: string }
  for (let k = 0; k < 50 && r.text.startsWith('No item F21'); k++) {
    await new Promise(res => setTimeout(res, 5))
    r = (await $.command.run({ command: 'items', args: 'done F21 F99' } as never)) as { text: string }
  }
  expect(r.text).toBe('Done: F21. No item F99.')
  const drop = (await $.command.run({ command: 'items', args: 'drop F22' } as never)) as { text: string }
  expect(drop.text).toBe('Dropped: F22.')
  const list = (await $.command.run({ command: 'items', args: '' } as never)) as { text: string }
  expect(list.text).toBe('  F460. A later one, once the count has climbed.')
})

test('a mod loaded mid-session rebuilds the items from the transcript on the first prompt', async ($, on) => {
  const row = (text: string) => JSON.stringify({ type: 'assistant', message: { content: [{ type: 'text', text }] } })
  on('session.info', () => ({ value: { transcriptPath: '/t/session.jsonl' } as never }))
  on('fs.read', () => ({
    value: [row(REPLY), row('⎸ F22. A version that pins the card to the left edge.  \n⎸ Picked: F21')].join('\n') as never,
  }))
  on('classic.UserPromptSubmit', () => ({}) as never)
  // No session.start: the mod was loaded after it.
  const r = (await $.classic.UserPromptSubmit({ prompt: 'next?' } as never)) as { additionalContext?: string[] }
  expect(r.additionalContext?.[0]).toContain('F22. A version that pins the card to the left edge.')
  expect(r.additionalContext?.[0]).not.toContain('F21.')
})

test('a failed rebuild does not stop a reply\'s items being kept', async ($, on) => {
  on('turn.complete', (_, e) => ({ text: (e as { answer: string }).answer, reason: 'answer' }) as never)
  on('classic.UserPromptSubmit', () => ({}) as never)
  // Nothing answers session.info: the rebuild fails.
  await $.turn.complete({ answer: REPLY, durationMs: 1, isAborted: false, turnId: 't1', reason: 'answer' } as never)
  let r: { additionalContext?: string[] } = {}
  for (let k = 0; k < 50; k++) {
    r = (await $.classic.UserPromptSubmit({ prompt: 'next?' } as never)) as never
    if (r.additionalContext?.length) break
    await new Promise(res => setTimeout(res, 5))
  }
  expect(r.additionalContext?.[0]).toContain('F21. The push command for main')
})

test('a Picked line takes only whole F-numbers, not the f28 inside a commit hash', () => {
  expect(parse('⎸ Picked: F21 — committed as 732ff28 and 7ab6f18').picked).toEqual([21])
  expect(parse('⎸ Picked: item 6, committed as 732ff28').picked).toEqual([])
  expect(parse('⎸ Picked: f3, F12 and F460.').picked).toEqual([3, 12, 460])
})

test('a Dropped line may put a full stop after the number', () => {
  expect(parse('⎸ Dropped: F3. The release choice covers it.').dropped).toEqual([
    { n: 3, why: 'The release choice covers it.' },
  ])
  expect(parse('⎸ Dropped: F3 — gone').dropped).toEqual([{ n: 3, why: 'gone' }])
})

// One test per width, each a top-level `test(`: test/run-tests.sh counts those
// lines to check every test ran.
const widestLabel = (n: number) => async ($: Parameters<Parameters<typeof test>[1]>[0], on: Parameters<Parameters<typeof test>[1]>[1]) => {
  on('ui.render', engine as never)
  const reply = [`⎸${`F${n}.`.padStart(5)} The item.  `, `⎸ Picked: F${n} — committed as 732ff28`, '⎸ Dropped: F1. Gone.'].join('\n')
  on('state.get', () => ({ value: { value: apply({}, parse(reply)), version: 1 } }))
  const ui = await $.ui.mount({
    plugin: 'related-items',
    component: 'AssistantMessage',
    requestId: `w${n}`,
    props: { text: reply, isFirstOfReply: true },
    surface: 'terminal',
  } as never)
  const cells = ((await ui.findAll({ type: 'Text' })) as Node[]).map(textOf)
  const label = cells.find(c => /^F\d+\. *$/.test(c)) as string
  const marks = cells.filter(c => /^ *[✓✗] *$/.test(c))
  expect(marks).toHaveLength(2)
  for (const m of marks) expect(m.search(/[✓✗]/)).toBe(label.indexOf('F'))
  expect(cells.some(c => c.includes('F28') && n !== 28)).toBe(false)
  await ui.unmount()
}

test('with F8 the widest label, the picked and dropped marks sit under its F', widestLabel(8))
test('with F28 the widest label, the picked and dropped marks sit under its F', widestLabel(28))
test('with F460 the widest label, the picked and dropped marks sit under its F', widestLabel(460))
