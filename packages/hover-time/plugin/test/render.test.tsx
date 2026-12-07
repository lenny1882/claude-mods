import { expect, test } from 'claude-code/testing'

import { stamp, transcriptTimes } from '../hooks/register'

type Node = { type: string; props: Record<string, unknown>; children: unknown[] }
const kids = (n: Node) => n.children.filter((c): c is Node => typeof c === 'object' && c !== null)
const textOf = (n: unknown): string =>
  typeof n === 'string' ? n : typeof n === 'object' && n !== null ? ((n as Node).children ?? []).map(textOf).join('') : ''

// The hidden stamp: an absolute Box shown only on hover, holding the time.
const stampOf = async (ui: { findAll: (q: { type: string }) => Promise<unknown[]> }) =>
  ((await ui.findAll({ type: 'Box' })) as Node[]).find(
    b => b.props.position === 'absolute' && b.props.display === 'none',
  )

const engine = ($: never, e: { props: Record<string, unknown> }) => {
  const { Text } = ($ as { ui: { resolve: (e: unknown) => { Text: (p: unknown) => unknown } } }).ui.resolve(e)
  return <Text>{String(e.props.text ?? '')}</Text>
}

const PROMPT = {
  plugin: 'hover-time',
  component: 'UserMessage',
  props: { text: 'What changed?', origin: { kind: 'prompt' }, isExpanded: false },
} as const

const REPLY = {
  plugin: 'hover-time',
  component: 'AssistantMessage',
  props: { text: 'Nothing changed.', isFirstOfReply: true },
} as const

test('stamp shows the time for today, and the day and month for another day', () => {
  const now = new Date(2026, 11, 7, 18, 30).getTime()
  expect(stamp(new Date(2026, 11, 7, 9, 5).getTime(), now)).toBe('09:05')
  expect(stamp(new Date(2026, 11, 5, 14, 2).getTime(), now)).toBe('5 Dec 14:02')
})

test('transcript times are keyed by row uuid and by a reply\'s message id, first row first', () => {
  const jsonl = [
    JSON.stringify({ type: 'user', uuid: 'u1', timestamp: '2026-12-05T14:02:00.000Z' }),
    'not json',
    JSON.stringify({ type: 'assistant', uuid: 'a1', timestamp: '2026-12-05T14:03:00.000Z', message: { id: 'msg_1' } }),
    JSON.stringify({ type: 'assistant', uuid: 'a2', timestamp: '2026-12-05T14:04:00.000Z', message: { id: 'msg_1' } }),
    JSON.stringify({ type: 'summary', uuid: 'x' }),
  ].join('\n')
  const t = transcriptTimes(jsonl)
  expect(t.get('u1')).toBe(Date.parse('2026-12-05T14:02:00.000Z'))
  expect(t.get('msg_1')).toBe(Date.parse('2026-12-05T14:03:00.000Z'))
  expect(t.get('a2')).toBe(Date.parse('2026-12-05T14:04:00.000Z'))
  expect(t.has('x')).toBe(false)
})

test('a prompt stored in this session gets a hidden stamp with its time, and stays drawn by the engine', async ($, on) => {
  on('ui.render', engine as never)
  on('session.info', () => ({ value: { transcriptPath: '' } as never }))
  const before = Date.now()
  await $.session.append({
    uuid: 'u-live',
    door: 'prompt',
    origin: { kind: 'person' },
    message: { type: 'user', role: 'user', content: [{ type: 'text', text: 'What changed?' }] },
  } as never)

  // The mod is for the CLI; other surfaces are out of its scope.
  for (const surface of ['terminal'] as const) {
    const ui = await $.ui.mount({ ...PROMPT, requestId: 'u-live', surface } as never)
    const outer = (await ui.drawn()) as unknown as Node
    expect(outer.type).toBe('Box')
    expect(outer.props.key).toBe('hover-time.u-live')
    expect(textOf(kids(outer)[0])).toBe('What changed?')
    const s = await stampOf(ui)
    // Hidden until hovered. The kit leaves \`hover\` out of the props it
    // reports, so showing it on hover is checked in a live terminal only.
    expect(s?.props.display).toBe('none')
    expect(s?.props.top).toBe(0)
    expect([stamp(before), stamp(Date.now())]).toContain(textOf(s))
    await ui.unmount()
  }
})

test('a reply loaded by --resume takes its time from the transcript, under its message id', async ($, on) => {
  const at = '2026-12-05T14:03:00.000Z'
  on('ui.render', engine as never)
  on('session.info', () => ({ value: { transcriptPath: '/t/session.jsonl' } as never }))
  on('fs.read', () => ({
    value: JSON.stringify({ type: 'assistant', uuid: 'a1', timestamp: at, message: { id: 'msg_1' } }) as never,
  }))
  const ui = await $.ui.mount({ ...REPLY, requestId: 'msg_1', surface: 'terminal' } as never)
  expect(textOf(await stampOf(ui))).toBe(stamp(Date.parse(at)))
  await ui.unmount()
})

test('only the block that opens a reply is stamped', async ($, on) => {
  on('ui.render', engine as never)
  on('session.info', () => ({ value: { transcriptPath: '' } as never }))
  await $.session.append({
    uuid: 'a-live',
    door: 'response',
    origin: { kind: 'model', model: 'm' },
    message: { type: 'assistant', role: 'assistant', content: [{ type: 'text', text: 'x' }] },
  } as never)
  const later = await $.ui.mount({
    ...REPLY,
    requestId: 'a-live',
    props: { text: 'More.', isFirstOfReply: false },
    surface: 'terminal',
  } as never)
  expect(((await later.drawn()) as unknown as Node).type).toBe('Text')
  await later.unmount()
})

test('a row with no known time is left exactly as the engine draws it', async ($, on) => {
  on('ui.render', engine as never)
  on('session.info', () => ({ value: { transcriptPath: '' } as never }))
  const ui = await $.ui.mount({ ...PROMPT, requestId: 'nobody', surface: 'terminal' } as never)
  expect(((await ui.drawn()) as unknown as Node).type).toBe('Text')
  await ui.unmount()
})
