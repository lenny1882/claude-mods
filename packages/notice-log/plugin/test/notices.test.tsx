import { expect, test } from 'claude-code/testing'

import { fromRendering, keyOf, pending, wrappedRows } from '../hooks/register'

type Node = { type: string; props: Record<string, unknown>; children: unknown[] }
const textOf = (n: unknown): string =>
  typeof n === 'string' ? n : typeof n === 'object' && n !== null ? ((n as Node).children ?? []).map(textOf).join('') : ''

const att = (attachment: Record<string, unknown>, extra: Record<string, unknown> = {}) =>
  JSON.stringify({ type: 'attachment', timestamp: '2026-12-10T09:00:00.000Z', attachment, ...extra })

const RENAME = 'GSD: the /gsd: command prefix is now Buildomator (/bm:). Both prefixes keep working.'
const STALE = 'GSD: Your cached plugin is 36 days old.\n  installed version: v5.1.0 (2026-11-04)'
const STALE_JSON = JSON.stringify({ hookSpecificOutput: { hookEventName: 'SessionStart', additionalContext: `\n${STALE}\n` } })

// The rows a session with GSD's two plugin copies starts with, as Claude Code
// writes them, then a prompt's context, which is addressed to the model.
const TRANSCRIPT = [
  att({ type: 'hook_success', hookName: 'SessionStart:startup', hookEvent: 'SessionStart', stdout: '', stderr: '' }),
  att({ type: 'hook_success', hookName: 'SessionStart:startup', hookEvent: 'SessionStart', stdout: STALE_JSON, stderr: '' }),
  att({ type: 'hook_success', hookName: 'SessionStart:startup', hookEvent: 'SessionStart', stdout: STALE_JSON, stderr: '' }),
  att({ type: 'hook_success', hookName: 'SessionStart:startup', hookEvent: 'SessionStart', stdout: `\n${RENAME}\n`, stderr: 'GSD: plugin path stale\n' }),
  att({ type: 'hook_additional_context', hookName: 'SessionStart', hookEvent: 'SessionStart', content: [`\n${STALE}\n`, `\n${STALE}\n`] }),
  att({ type: 'hook_additional_context', hookName: 'UserPromptSubmit', hookEvent: 'UserPromptSubmit', content: ['Related items still open'] }),
  att({ type: 'hook_success', hookName: 'SessionStart:startup', hookEvent: 'SessionStart', stdout: 'A subagent.' }, { isSidechain: true }),
  JSON.stringify({ type: 'assistant', message: { content: [{ type: 'text', text: 'Not a notice.' }] } }),
  'not json',
].join('\n')

test("SessionStart hooks' stdout, stderr and additionalContext are notices, each text once; JSON stdout, other events and subagents' rows are not", () => {
  expect(pending(TRANSCRIPT).map(n => n.text)).toEqual([RENAME, 'GSD: plugin path stale', STALE])
})

test('a notice already added, found by the key in its row, is not added again', () => {
  const added = JSON.stringify({ type: 'system', name: 'notice-log.notice', data: { noticeKey: keyOf(RENAME) } })
  expect(pending(`${TRANSCRIPT}\n${added}`).map(n => n.text)).toEqual(['GSD: plugin path stale', STALE])
})

test('the same words with other spacing have the same key', () => {
  expect(keyOf(`\n${STALE}\n`)).toBe(keyOf(STALE.replace(/\n {2}/, ' ')))
})

test("at a prompt, each notice is added as a named system row with its text and key, and a later prompt adds nothing", async ($, on) => {
  const appended: { type: string; name?: string; content: { text: string }[]; data?: { noticeKey?: string } }[] = []
  on('session.info', () => ({ value: { transcriptPath: '/t/session.jsonl' } as never }))
  on('fs.read', () => ({ value: TRANSCRIPT as never }))
  on('session.append', (_, e, next) => (appended.push((e as { message: never }).message), next(e)) as never)
  on('classic.UserPromptSubmit', () => ({}) as never)
  await $.classic.UserPromptSubmit({ prompt: 'hello' } as never)
  expect(appended.map(m => [m.type, m.name, m.content[0]?.text])).toEqual([
    ['system', 'notice-log.notice', RENAME],
    ['system', 'notice-log.notice', 'GSD: plugin path stale'],
    ['system', 'notice-log.notice', STALE],
  ])
  expect(appended[0]?.data?.noticeKey).toBe(keyOf(RENAME))
  await $.classic.UserPromptSubmit({ prompt: 'again' } as never)
  expect(appended).toHaveLength(3)
})

test("a prompt before the SessionStart rows are written adds nothing, and the next prompt adds them", async ($, on) => {
  const appended: unknown[] = []
  let file = att({ type: 'output_style', style: 'x' })
  on('session.info', () => ({ value: { transcriptPath: '/t/session.jsonl' } as never }))
  on('fs.read', () => ({ value: file as never }))
  on('session.append', (_, e, next) => (appended.push(e), next(e)) as never)
  on('classic.UserPromptSubmit', () => ({}) as never)
  await $.classic.UserPromptSubmit({ prompt: 'one' } as never)
  expect(appended).toHaveLength(0)
  file = TRANSCRIPT
  await $.classic.UserPromptSubmit({ prompt: 'two' } as never)
  expect(appended).toHaveLength(3)
})

const hookRow = (text: string, event = 'SessionStart') =>
  ({
    door: 'hook-context',
    origin: { kind: 'hook', event },
    uuid: `u-${keyOf(text + event)}`,
    message: { type: 'attachment', name: 'hook_success', role: 'user', isMeta: true, content: text === '' ? [] : [{ type: 'text', text }] },
  }) as never

test("the text Claude Code renders for a SessionStart hook row comes back as the hook's own output", () => {
  expect(fromRendering(`<system-reminder>\nSessionStart:startup hook success: ${RENAME}\n</system-reminder>`)).toBe(RENAME)
  expect(fromRendering(`<system-reminder>\nSessionStart hook additional context: \n${STALE}\n</system-reminder>`)).toBe(STALE)
  expect(fromRendering('<system-reminder>\nSessionStart:startup hook success: {"hookSpecificOutput":{}}\n</system-reminder>')).toBe('')
  expect(fromRendering('')).toBe('')
})

const textOfRow = (e: unknown) => (e as { message: { content: { text: string }[] } }).message.content[0]?.text
const wrapped = (t: string, source = 'startup') => `<system-reminder>\nSessionStart:${source} hook success: ${t}\n</system-reminder>`

test('each SessionStart notice is added as a row when its hook finishes, each text once, with no transcript file; a later prompt adds what only the file has', async ($, on) => {
  const appended: unknown[] = []
  let file = ''
  on('session.info', () => ({ value: { transcriptPath: '/t/session.jsonl' } as never }))
  on('fs.read', () => ({ value: file as never }))
  on('session.append', (_, e, next) => ((e as { door?: string }).door === 'note' && appended.push(e), next(e)) as never)
  on('classic.UserPromptSubmit', () => ({}) as never)
  await $.session.append(hookRow(''))
  await $.session.append(hookRow(wrapped(RENAME)))
  await $.session.append(hookRow(wrapped(RENAME)))
  await $.session.append(hookRow('Related items still open', 'UserPromptSubmit'))
  expect(appended.map(textOfRow)).toEqual([RENAME])
  await $.classic.UserPromptSubmit({ prompt: 'hi' } as never)
  expect(appended).toHaveLength(1)
  file = TRANSCRIPT
  await $.classic.UserPromptSubmit({ prompt: 'again' } as never)
  expect(appended.map(textOfRow)).toEqual([RENAME, 'GSD: plugin path stale', STALE])
})

test("a resumed session's notices, already in its transcript, are not added again when its hooks print them again", async ($, on) => {
  const appended: unknown[] = []
  const added = JSON.stringify({ type: 'system', name: 'notice-log.notice', data: { noticeKey: keyOf(RENAME) } })
  on('session.info', () => ({ value: { transcriptPath: '/t/session.jsonl' } as never }))
  on('fs.read', () => ({ value: added as never }))
  on('session.append', (_, e, next) => ((e as { door?: string }).door === 'note' && appended.push(e), next(e)) as never)
  await $.session.append(hookRow(wrapped(RENAME, 'resume')))
  expect(appended).toHaveLength(0)
})

test('a notice is drawn from column 2 with a red bar in the gutter beside each of its rows, wrapped ones included', async $ => {
  const long = 'word '.repeat(30).trim()
  const tree = await $.ui.render({
    plugin: 'notice-log',
    component: 'notice',
    requestId: 'row:1',
    props: { text: `${RENAME}\n${long}` },
    viewport: { columns: 60, rows: 40 },
    surface: 'terminal',
  } as never)
  const all: Node[] = []
  const walk = (n: unknown) => {
    if (typeof n !== 'object' || n === null) return
    all.push(n as Node)
    for (const c of (n as Node).children ?? []) walk(c)
  }
  walk(tree)
  const texts = all.filter(n => n.type === 'Text')
  const bars = texts.filter(t => textOf(t) === '▕▏')
  expect(bars.every(b => b.props.color === 'red')).toBe(true)
  expect(bars).toHaveLength(wrappedRows(RENAME, 56) + wrappedRows(long, 56))
  expect(bars.length).toBeGreaterThan(2)
  expect(texts.some(t => textOf(t).startsWith('GSD: the /gsd:'))).toBe(true)
})

test('an upsell is declined; a hint still shows', async ($, on) => {
  on('ui.offer', () => ({ isShown: true }) as never)
  expect((await $.ui.offer({ kind: 'upsell', place: 'toast', id: 'try-opus' })).isShown).toBe(false)
  expect((await $.ui.offer({ kind: 'hint', place: 'toast', id: 'stash-hint' })).isShown).toBe(true)
})
