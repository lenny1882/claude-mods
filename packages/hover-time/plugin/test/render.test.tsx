import { expect, test } from 'claude-code/testing'

import { duration, stamp, stampTop, subscript, transcriptTimes } from '../hooks/register'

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

test('stamp is the full date and time, in local time', () => {
  expect(stamp(new Date(2026, 11, 7, 9, 5).getTime())).toBe('2026-12-07 09.05')
  expect(stamp(new Date(2026, 0, 30, 14, 2).getTime())).toBe('2026-01-30 14.02')
})

test('subscript turns digits, hyphens and the units of a duration into subscript characters', () => {
  expect(subscript('2026-12-07 14.02')).toBe('₂₀₂₆₋₁₂₋₀₇ ₁₄.₀₂')
  expect(subscript('2026-12-07 14.02 · 3m 05s')).toBe('₂₀₂₆₋₁₂₋₀₇ ₁₄.₀₂ · ₃ₘ ₀₅ₛ')
  expect(subscript('3.4s')).toBe('₃.₄ₛ')
})

test('duration reads as tenths under ten seconds, then seconds, minutes and hours', () => {
  expect(duration(400)).toBe('0.4s')
  expect(duration(12_300)).toBe('12s')
  expect(duration(185_000)).toBe('3m 05s')
  expect(duration(3_720_000)).toBe('1h 02m')
})

test("transcript times are keyed by row uuid, a reply's message id and its tool calls' ids", () => {
  const jsonl = [
    JSON.stringify({ type: 'user', uuid: 'u1', timestamp: '2026-12-05T14:02:00.000Z' }),
    'not json',
    JSON.stringify({ type: 'assistant', uuid: 'a1', timestamp: '2026-12-05T14:03:00.000Z', message: { id: 'msg_1' } }),
    JSON.stringify({
      type: 'assistant',
      uuid: 'a2',
      timestamp: '2026-12-05T14:04:00.000Z',
      message: { id: 'msg_1', content: [{ type: 'tool_use', id: 'tu_1' }] },
    }),
    JSON.stringify({
      type: 'user',
      uuid: 'r1',
      timestamp: '2026-12-05T14:04:07.000Z',
      message: { content: [{ type: 'tool_result', tool_use_id: 'tu_1' }] },
    }),
    JSON.stringify({ type: 'summary', uuid: 'x' }),
  ].join('\n')
  const { starts, ends } = transcriptTimes(jsonl)
  expect(starts.get('u1')).toBe(Date.parse('2026-12-05T14:02:00.000Z'))
  expect(starts.get('msg_1')).toBe(Date.parse('2026-12-05T14:03:00.000Z'))
  expect(starts.get('a2')).toBe(Date.parse('2026-12-05T14:04:00.000Z'))
  expect(starts.get('tu_1')).toBe(Date.parse('2026-12-05T14:04:00.000Z'))
  expect(ends.get('tu_1')).toBe(Date.parse('2026-12-05T14:04:07.000Z'))
  expect(starts.has('x')).toBe(false)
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
    expect(outer.props.key).toBe('hover-time.UserMessage.u-live')
    expect(textOf(kids(outer)[0])).toBe('What changed?')
    const s = await stampOf(ui)
    // Hidden until hovered. The kit leaves \`hover\` out of the props it
    // reports, so showing it on hover is checked in a live terminal only.
    expect(s?.props.display).toBe('none')
    expect(s?.props.top).toBe(0)
    // In line with the row's text, past the two-cell gutter of its bullet or mark.
    expect(s?.props.left).toBe(2)
    // The theme's grey, not dimColor, which a hovered folded run brightens.
    expect(kids(s as Node)[0]?.props).toMatchObject({ color: 'inactive' })
    expect(kids(s as Node)[0]?.props.dimColor).toBeUndefined()
    expect(kids(s as Node)[0]?.props.italic).toBeUndefined()
    expect([stamp(before), stamp(Date.now())].map(subscript)).toContain(textOf(s))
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
  expect(textOf(await stampOf(ui))).toBe(subscript(stamp(Date.parse(at))))
  await ui.unmount()
})

test('every block of a reply is stamped, not only the one that opens it', async ($, on) => {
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
  expect(await stampOf(later)).not.toBeUndefined()
  await later.unmount()
})

test('a row with no known time is left exactly as the engine draws it', async ($, on) => {
  on('ui.render', engine as never)
  on('session.info', () => ({ value: { transcriptPath: '' } as never }))
  const ui = await $.ui.mount({ ...PROMPT, requestId: 'nobody', surface: 'terminal' } as never)
  expect(((await ui.drawn()) as unknown as Node).type).toBe('Text')
  await ui.unmount()
})

test('a reply that opens with a summary block is stamped on that block', async ($, on) => {
  on('ui.render', engine as never)
  on('session.info', () => ({ value: { transcriptPath: '' } as never }))
  await $.session.append({
    uuid: 'a-summary',
    door: 'response',
    origin: { kind: 'model', model: 'm' },
    message: { type: 'assistant', role: 'assistant', content: [{ type: 'text', text: 'x' }] },
  } as never)
  const ui = await $.ui.mount({
    ...REPLY,
    requestId: 'a-summary',
    props: { text: 'Making the two changes.', isFirstOfReply: true, isSummary: true },
    surface: 'terminal',
  } as never)
  expect(await stampOf(ui)).not.toBeUndefined()
  await ui.unmount()
})

const TOOL = (id: string, isRunning = false) => ({
  plugin: 'hover-time',
  component: 'ToolUse',
  requestId: id,
  props: { tool_use_id: id, tool: 'Bash', input: { command: 'ls' }, isRunning, isErrored: false, isInterrupted: false },
  surface: 'terminal',
})

test('a tool call run in this session is stamped with its start time and how long it ran', async ($, on) => {
  on('ui.render', engine as never)
  on('session.info', () => ({ value: { transcriptPath: '' } as never }))
  on('tool.call', () => ({ result: { text: 'ran' } }))
  const before = Date.now()
  await $.tool.call({ tool: 'Bash', command: 'ls', tool_use_id: 'tu-live' } as never)
  const ui = await $.ui.mount(TOOL('tu-live') as never)
  const t = textOf(await stampOf(ui))
  expect(t).toMatch(/^[₀-₉]{4}₋[₀-₉]{2}₋[₀-₉]{2} [₀-₉]{2}\.[₀-₉]{2} · [₀-₉]+\.[₀-₉]ₛ$/)
  expect([stamp(before), stamp(Date.now())].map(subscript)).toContain(t.split(' · ')[0])
  await ui.unmount()
})

test('a resumed tool call takes its start and end from the transcript', async ($, on) => {
  on('ui.render', engine as never)
  on('session.info', () => ({ value: { transcriptPath: '/t/session.jsonl' } as never }))
  on('fs.read', () => ({
    value: [
      JSON.stringify({
        type: 'assistant',
        uuid: 'a2',
        timestamp: '2026-12-05T14:04:00.000Z',
        message: { id: 'msg_1', content: [{ type: 'tool_use', id: 'tu_old' }] },
      }),
      JSON.stringify({
        type: 'user',
        uuid: 'r1',
        timestamp: '2026-12-05T14:07:05.000Z',
        message: { content: [{ type: 'tool_result', tool_use_id: 'tu_old' }] },
      }),
    ].join('\n') as never,
  }))
  const ui = await $.ui.mount(TOOL('tu_old') as never)
  expect(textOf(await stampOf(ui))).toBe(subscript(`${stamp(Date.parse('2026-12-05T14:04:00.000Z'))} · 3m 05s`))
  await ui.unmount()
})

test('a running tool call shows its start time alone', async ($, on) => {
  on('ui.render', engine as never)
  on('session.info', () => ({ value: { transcriptPath: '' } as never }))
  on('tool.call', () => ({ result: { text: 'ran' } }))
  await $.tool.call({ tool: 'Bash', command: 'ls', tool_use_id: 'tu-run' } as never)
  const ui = await $.ui.mount(TOOL('tu-run', true) as never)
  expect(textOf(await stampOf(ui))).toMatch(/^[₀-₉]{4}₋[₀-₉]{2}₋[₀-₉]{2} [₀-₉]{2}\.[₀-₉]{2}$/)
  await ui.unmount()
})

test('a folded run of tool calls takes its first call\'s time', async ($, on) => {
  on('ui.render', engine as never)
  on('session.info', () => ({ value: { transcriptPath: '' } as never }))
  on('tool.call', () => ({ result: { text: 'ran' } }))
  await $.tool.call({ tool: 'Read', file_path: '/a', tool_use_id: 'tu-g1' } as never)
  const ui = await $.ui.mount({
    plugin: 'hover-time',
    component: 'ToolGroup',
    requestId: 'group-1',
    props: {
      calls: [{ tool_use_id: 'tu-g1', tool: 'Read', input: {}, isRunning: false, isErrored: false, isInterrupted: false }],
      isActive: false,
      isExpanded: false,
      isPlain: true,
    },
    surface: 'terminal',
  } as never)
  expect(textOf(await stampOf(ui))).toMatch(/^[₀-₉]{4}₋[₀-₉]{2}₋[₀-₉]{2} [₀-₉]{2}\.[₀-₉]{2}$/)
  await ui.unmount()
})

test('the startup notices take the time the session started', async ($, on) => {
  on('ui.render', engine as never)
  on('session.start', (_, e) => ({ cwd: (e as { cwd: string }).cwd }) as never)
  const before = Date.now()
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true } as never)
  const ui = await $.ui.mount({
    plugin: 'hover-time',
    component: 'InfoNotice',
    requestId: 'notice-1',
    props: { text: 'Model: x', command: null },
    surface: 'terminal',
  } as never)
  expect([stamp(before), stamp(Date.now())].map(subscript)).toContain(textOf(await stampOf(ui)))
  await ui.unmount()
})

test('slash-command output drawn as the mod loads is taken as old, and gets no time', async ($, on) => {
  on('ui.render', engine as never)
  on('session.info', () => ({ value: { transcriptPath: '' } as never }))
  const ui = await $.ui.mount({
    plugin: 'hover-time',
    component: 'CommandOutput',
    requestId: 'cmd-1',
    props: { command: 'cost', args: '', text: 'Total cost: 0', isErrored: false },
    surface: 'terminal',
  } as never)
  expect(((await ui.drawn()) as unknown as Node).type).toBe('Text')
  await ui.unmount()
})

test('slash-command output has its stamp on the blank line above the /command echo', () => {
  // `/items`: the echo takes one line, so the stamp goes two above the output.
  expect(stampTop('CommandOutput', 'items', '', 105)).toBe(-2)
  // An echo longer than the terminal is wide wraps, and the stamp goes above all of it.
  expect(stampTop('CommandOutput', 'release', 'x'.repeat(150), 105)).toBe(-3)
  // No width known: the echo is taken as one line.
  expect(stampTop('CommandOutput', 'items')).toBe(-2)
  // Every other row opens with a blank line of its own.
  for (const c of ['UserMessage', 'AssistantMessage', 'ToolUse', 'ToolGroup', 'InfoNotice']) expect(stampTop(c)).toBe(0)
})
