import { expect, test } from 'claude-code/testing'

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
