import { expect, test } from 'claude-code/testing'

import { atStr, burnRate, claim, clickCommand, fmtTokens, gsdText, mergeSamples, modelName, parseSamples, rekey, release, runs, statusRows, statusText, sweep, visw } from '../hooks/register'
import { CASES, base } from './cases'
import { GOLDEN } from './golden'

// The goldens are the mod's own output, written by test/make-golden.sh; rerun
// it after a change to the rows is kept.
test('the rows match the goldens, byte for byte, at every width', () => {
  expect(GOLDEN.map(g => g.name)).toEqual(Object.keys(CASES))
  for (const g of GOLDEN) {
    const c = CASES[g.name] as { columns: number; fields: Parameters<typeof statusText>[0] }
    expect(g.columns).toBe(c.columns)
    expect(`${g.name}: ${statusText(c.fields, c.columns)}`).toBe(`${g.name}: ${g.text}`)
  }
})

test('a waiting update adds a third row, centred, naming the package', () => {
  const rows = statusText(base({ badge: 'session-colour ↑ v1.2.0' }), 120).split('\n')
  expect(rows).toHaveLength(3)
  expect(rows[2]).toContain('session-colour ↑ v1.2.0')
  expect(rows[2]?.startsWith('\x1b[0m ')).toBe(true)
})

test('the climb rate, as ↑N%, needs ten minutes of samples, counts upward only, and a drop starts a new window', () => {
  let s = burnRate([], 1000, 10)
  expect(s.text).toBe('')
  s = burnRate(s.samples, 1300, 11)
  expect(s.text).toBe('')
  s = burnRate(s.samples, 1600, 12)
  expect(s.text).toBe('↑12%')
  const dropped = burnRate(s.samples, 1700, 2)
  expect(dropped.text).toBe('')
  expect(dropped.samples).toEqual([[1700, 2]])
})

test('reset times: now once past, the time today, the time then the weekday within six days, then day/month beyond', () => {
  const now = Math.floor(new Date(2026, 11, 10, 9, 0).getTime() / 1000)
  expect(atStr(now - 1, now)).toBe('now')
  expect(atStr(Math.floor(new Date(2026, 11, 10, 14, 5).getTime() / 1000), now)).toBe('14:05')
  expect(atStr(Math.floor(new Date(2026, 11, 12, 8, 0).getTime() / 1000), now)).toBe('08:00 Sat')
  expect(atStr(Math.floor(new Date(2026, 11, 28, 8, 0).getTime() / 1000), now)).toBe('08:00 28/12')
  expect(atStr(Math.floor(new Date(2027, 0, 5, 8, 0).getTime() / 1000), now)).toBe('08:00 05/01')
})

test('token counts: whole, k and M with one decimal, a trailing .0 dropped', () => {
  expect([847, 1000, 130500, 200000, 999999, 1000000].map(fmtTokens)).toEqual(['847', '1k', '130.5k', '200k', '1M', '1M'])
})

test('GSD: milestone, phase and the plan running; the milestone left out where the phase repeats it', () => {
  const md = '---\nmilestone: v2.0\n---\n## Current Position\nPhase: 3 of 5 (Rows)\nPlan: 2 of 4 in current phase\n## Next\nPhase: 9\n'
  expect(gsdText(md)).toBe('v2.0 · 3 of 5 (Rows) · 2/4')
  expect(gsdText('---\nmilestone: "v4.1"\n---\nPhase: Milestone v4.1 complete\nPlan: —\n')).toBe('Milestone v4.1 complete')
  expect(gsdText('# nothing\n')).toBe('')
})

test("a folder's sessions share its colour; a new folder gets an unheld one; the last session out releases it", () => {
  let r = claim({}, '/a', 's1', 11, null, () => 0)
  expect(r.colour).toBe('red')
  r = claim(r.reg, '/a', 's2', 12, null, () => 0)
  expect(r.colour).toBe('red')
  const b = claim(r.reg, '/b', 's3', 13, null, () => 0)
  expect(b.colour).toBe('blue')
  let reg = release(b.reg, 's1')
  expect(reg.red?.sessions).toEqual({ s2: 12 })
  reg = release(reg, 's2')
  expect(reg.red).toBeUndefined()
  expect(reg.blue?.dir).toBe('/b')
})

test('a resumed session takes the colour its prompt bar is restored to, when no other folder holds it', () => {
  expect(claim({}, '/a', 's1', 1, 'pink', () => 0).colour).toBe('pink')
  const held = claim({}, '/b', 's2', 2, 'pink', () => 0).reg
  expect(claim(held, '/a', 's1', 1, 'pink', () => 0).colour).toBe('red')
})

test('a session whose pid is gone loses its claim; all eight held by other folders leaves the bar alone', () => {
  const reg = { red: { dir: '/a', sessions: { s1: 101 } }, blue: { dir: '/b', sessions: { s2: 102 } } }
  expect(sweep(reg, p => p !== 101)).toEqual({ blue: { dir: '/b', sessions: { s2: 102 } } })
  let full = {}
  for (let i = 0; i < 8; i++) full = claim(full, `/f${i}`, `s${i}`, i + 1, null, () => 0).reg
  expect(claim(full, '/new', 'sx', 99, null, () => 0).colour).toBeNull()
})

test('a model id is named as the shell build named it', () => {
  expect(modelName('claude-opus-5-5')).toBe('Opus 5.5')
  expect(modelName('claude-sonnet-4-5-20250929[1m]')).toBe('Sonnet 4.5')
  expect(modelName('claude-fable-5-2')).toBe('Fable 5.2')
  expect(modelName('claude-opus-4-20250514')).toBe('Opus 4')
  expect(modelName('opusplan')).toBe('opusplan')
})

test("the shell build's samples are read as the climb rate's first ones", () => {
  const samples = parseSamples('1796924000 30\n1796924960 34.5\nnot a sample\n')
  expect(samples).toEqual([[1796924000, 30], [1796924960, 34.5]])
  expect(burnRate(samples, 1796924960 + 20, 35).text).toBe('↑18%') // (35 - 30) * 3600 / 980 = 18.4
})

test("the shell build's older samples go in front of the mod's own, its later ones are left out", () => {
  expect(mergeSamples([[100, 1], [200, 2], [300, 3]], [[250, 2.5], [400, 4]])).toEqual([[100, 1], [200, 2], [250, 2.5], [400, 4]])
  expect(mergeSamples([[100, 1]], [])).toEqual([[100, 1]])
})

test('SGR-styled text is read as runs: truecolour as hex, bold, reset', () => {
  expect(runs('\x1b[48;2;130;125;189m\x1b[38;2;255;255;255m \x1b[1mproj \x1b[0m end')).toEqual([
    { text: ' ', color: '#ffffff', backgroundColor: '#827dbd' },
    { text: 'proj ', color: '#ffffff', backgroundColor: '#827dbd', bold: true },
    { text: ' end' },
  ])
})

type Node = { type: string; props: Record<string, unknown>; children: unknown[] }
const textOf = (n: unknown): string =>
  typeof n === 'string' ? n : typeof n === 'object' && n !== null ? ((n as Node).children ?? []).map(textOf).join('') : ''

test('the status rows are drawn as Text runs, the right group after a growing spacer, the icons as links', async ($, on) => {
  on('ui.render', (_, e) => e as never)
  on('state.get', () => ({ value: { value: { colour: 'purple', branch: 'main', effort: 'high' }, version: 1 } }))
  on('session.usage', () => ({
    value: { startedAt: 0, context: { tokens: 130500, window: 1000000, percent: 13 }, rateLimits: [{ kind: 'five_hour', percentUsed: 42 }] },
  }) as never)
  on('session.model', () => ({ value: 'claude-opus-5-5' }) as never)
  on('session.root', () => ({ value: '/x/proj' }) as never)
  on('session.id', () => ({ value: 'abc' }) as never)
  const mount = (maxRows: number) =>
    $.ui.mount({
      plugin: 'session-colour',
      component: 'StatusLine',
      requestId: `status-${maxRows}`,
      props: { text: null, isManaged: false, isWorking: false, maxRows, columns: 120 },
      surface: 'terminal',
    } as never)
  const ui = await mount(5)
  const boxes = (await ui.findAll({ type: 'Box' })) as Node[]
  expect(boxes.some(b => b.props.flexGrow === 1)).toBe(true)
  const texts = ((await ui.findAll({ type: 'Text' })) as Node[]).map(textOf).join('|')
  expect(texts).toContain('proj')
  expect(texts).toContain('Opus 5.5')
  expect(texts).toContain('high')
  const links = ((await ui.findAll({ type: 'Link' })) as Node[]).map(l => l.props.href)
  expect(links).toEqual(['autocompact', 'model', 'effort'].map(c => `sessioncolour://${c}?s=abc`))
  expect(texts).toContain('42%')
  expect(texts).not.toContain('\x1b')
  await ui.unmount()
  expect(statusRows(base({}), 116)).toHaveLength(2)
})

test('the model, effort and context icons link to their commands for this session; no links without one', () => {
  const s = statusText(base({ sid: 'abc' }), 156)
  for (const c of ['model', 'effort', 'autocompact']) expect(s).toContain(`\x1b]8;;sessioncolour://${c}?s=abc\x1b\\`)
  expect(statusText(base({}), 156)).not.toContain('\x1b]8;;')
  expect(visw(`\x1b]8;;sessioncolour://model?s=abc\x1b\\x\x1b]8;;\x1b\\`)).toBe(1)
})

test('a link is read as a run with its address, kept across a colour reset and ended by an empty link', () => {
  expect(runs('\x1b[38;2;1;2;3m\x1b]8;;sessioncolour://model?s=x\x1b\\A\x1b[0m\x1b]8;;\x1b\\B')).toEqual([
    { text: 'A', color: '#010203', href: 'sessioncolour://model?s=x' },
    { text: 'B' },
  ])
})

test("a recorded click is read as this session's command, the last one when several; other sessions' are not", () => {
  const log = '10:00:00.1 sessioncolour://model?s=abc\n10:00:01.2 sessioncolour://effort?s=other\n'
  expect(clickCommand(log, 'abc')).toBe('model')
  expect(clickCommand(log, 'zzz')).toBe(null)
  expect(clickCommand(`${log}10:00:02.0 sessioncolour://autocompact?s=abc\n`, 'abc')).toBe('autocompact')
  expect(clickCommand('10:00:03.0 sessioncolour://rm?s=abc\n', 'abc')).toBe(null)
})

test("a /clear's session.end keeps the claim; any other end releases it", async ($, on) => {
  let reg: unknown = { blue: { dir: '/x/proj', sessions: { old: 41, other: 42 } } }
  let version = 1
  on('store.get', () => ({ value: reg, version }))
  on('store.set', (_, e) => {
    reg = e.value
    version += 1
    return { value: { isSet: true, version } }
  })
  on('session.id', () => ({ value: 'old' }) as never)
  on('session.end', (_, e) => ({ sessionId: e.sessionId }))
  await $.session.end({ reason: 'clear', sessionId: 'old', resume: {} } as never)
  expect(reg).toEqual({ blue: { dir: '/x/proj', sessions: { old: 41, other: 42 } } })
  await $.session.end({ reason: 'prompt_input_exit', sessionId: 'old', resume: {} } as never)
  expect(reg).toEqual({ blue: { dir: '/x/proj', sessions: { other: 42 } } })
})

test("a session's claim moves to its new id with its pid, the colour named; an id with no claim moves nothing", () => {
  const reg = { blue: { dir: '/x/proj', sessions: { old: 41, other: 42 } }, red: { dir: '/y', sessions: { s: 7 } } }
  expect(rekey(reg, 'old', 'new')).toEqual({
    reg: { blue: { dir: '/x/proj', sessions: { new: 41, other: 42 } }, red: { dir: '/y', sessions: { s: 7 } } },
    colour: 'blue',
  })
  expect(rekey(reg, 'gone', 'new')).toEqual({ reg, colour: null })
})

test("a colour queued by a /clear is put on the bar as the next turn ends, once; a failed /color is logged and tried again", async ($, on) => {
  // What the session.load hook leaves after a /clear moved blue to the new id.
  let v: { barColour?: string | null; pendingColour?: string | null } = { colour: 'blue', barColour: null, pendingColour: 'blue' } as never
  let version = 1
  on('state.get', () => ({ value: { value: v, version } }) as never)
  on('state.set', (_, e) => {
    v = e.value as never
    version += 1
    return { value: { isSet: true, version } } as never
  })
  const ran: string[] = []
  let refuse = true
  on('command.run', (_, e) => {
    ran.push(`${e.command} ${e.args}`)
    if (refuse) throw new Error('busy')
    return { text: '' } as never
  })
  const logged: string[] = []
  on('ui.log', (_, e) => {
    logged.push(`${(e as { to?: string }).to}: ${(e as { text: string }).text}`)
    return { value: undefined } as never
  })
  on('turn.complete', (_, e) => ({ text: (e as { answer: string }).answer, reason: 'answer' }) as never)
  const turn = (id: string) => $.turn.complete({ answer: 'ok', durationMs: 1, isAborted: false, turnId: id, reason: 'answer' } as never)
  await turn('t1')
  expect(ran).toEqual(['color blue'])
  // A hook that throws is skipped, so the call fails as having no answer.
  expect(logged).toEqual(['debug: session-colour: /color blue failed: HooksError: no implementation for command.run'])
  refuse = false
  await turn('t2')
  await turn('t3')
  expect(ran).toEqual(['color blue', 'color blue'])
  expect([v.barColour, v.pendingColour]).toEqual(['blue', null])
})

test('a colour queued by a /clear or /resume goes on the bar once that command returns, before any prompt; other commands leave it queued', async ($, on) => {
  let v: { barColour?: string | null; pendingColour?: string | null } = { colour: 'blue', barColour: null, pendingColour: 'blue' } as never
  let version = 1
  on('state.get', () => ({ value: { value: v, version } }) as never)
  on('state.set', (_, e) => {
    v = e.value as never
    version += 1
    return { value: { isSet: true, version } } as never
  })
  const ran: string[] = []
  on('command.run', (_, e) => {
    ran.push(`${e.command} ${e.args}`)
    return { text: '' } as never
  })
  const settle = async () => {
    for (let i = 0; i < 40 && v.pendingColour !== null; i++) await new Promise(r => setTimeout(r, 5))
  }
  const run = (command: string) => $.command.run({ command, args: '' } as never)
  await run('model')
  await settle()
  expect(ran).toEqual(['model '])
  expect(v.pendingColour).toEqual('blue')
  await run('clear')
  await settle()
  expect(ran).toEqual(['model ', 'clear ', 'color blue'])
  expect([v.barColour, v.pendingColour]).toEqual(['blue', null])
  v = { ...v, barColour: null, pendingColour: 'red' } as never
  await run('resume')
  await settle()
  expect(ran).toEqual(['model ', 'clear ', 'color blue', 'resume ', 'color red'])
})
