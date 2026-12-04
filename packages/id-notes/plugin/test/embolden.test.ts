import { expect, test } from 'claude-code/testing'

import { embolden } from '../hooks/register'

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

test('embolden makes every id bold outside code and leaves the rest of the markdown', () => {
  const { text, found } = embolden(REPLY, IDS)
  expect(found).toEqual(['F6', '1b', 'D-18', 'K9', 'F83', 'C3.7', 'item 12', 'ASGN-06', '§8.2a'])
  expect(text).toContain('## Status of **F6**')
  expect(text).toContain('**F6** is still open, and **1b** needs your answer.')
  expect(text).toContain('The **generated-files check** stays')
  expect(text).toContain('***D-18*** holds')
  expect(text).toContain('[**K9**](https://example.com)')
  expect(text).toContain('- Bullet with **F83**\n  - Nested **C3.7**')
  expect(text).toContain('1. Numbered **item 12**')
  expect(text).toContain('> Quote with **ASGN-06**')
  expect(text).toContain('| **§8.2a** | cell |')
  expect(text).toContain('Run `git log F6..main` first.')
  expect(text).toContain('```\nF6 in a fence\n```')
})
