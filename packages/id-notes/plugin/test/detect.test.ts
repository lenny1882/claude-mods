import { expect, test } from 'claude-code/testing'

import { bareIds, previousReply, refIds, userTyped } from '../hooks/detect'

const u = (content: string) => JSON.stringify({ type: 'user', message: { role: 'user', content } })
const a = (text: string) =>
  JSON.stringify({ type: 'assistant', message: { role: 'assistant', content: [{ type: 'text', text }] } })
const bash = (command: string) =>
  JSON.stringify({
    type: 'assistant',
    message: { role: 'assistant', content: [{ type: 'tool_use', name: 'Bash', input: { command } }] },
  })
const ids = (reply: string, jsonl = '') => bareIds(reply, userTyped(jsonl), previousReply(jsonl))
const refs = (reply: string, jsonl = '') => refIds(reply, userTyped(jsonl), previousReply(jsonl))
const ref = (reply: string, id: string, jsonl = '') => refs(reply, jsonl).find(r => r.id === id)

test('flags bare F-numbers, answer codes, decision and requirement ids', () => {
  for (const m of [
    'G6 is still open, and 1b needs your answer.',
    'Recorded 1a and 2c. Next is the location question.',
    'D-18 still holds after the change.',
    'This covers ASGN-06 and CHAT-01.',
    'Done. G12 can go next.',
    'G6 is still open.',
    '| Id | Count |\n|---|---|\n| G17 | 3 |\n| D-18 | G18 |',
    // An id at the end of a list line, with another list line after it.
    '- Bullet with G83\n- Plain bullet',
    '- Bullet with G83\n  - Nested bullet',
  ]) {
    expect([m, ids(m).length > 0]).toEqual([m, true])
  }
})

test('allows ids that are explained, code, Jira keys and words that look like codes', () => {
  for (const m of [
    'G12 (adding the nine memory files to their indexes) is done.',
    '**G17.** Generated-files hook: built and tested.',
    'D-18 is the rule that a deleted location sends the user to user select; it still holds.',
    'The bare-reference hook (G18) is built.',
    '1b: keep the old rows and read both forms. Recorded.',
    'Built it.\n\n⎸ F11. Fix the EROFS false positive in redirect-blocked-write.sh.',
    'HBS-53 and HBD20-1801 are both deployed to dev.',
    'Run `git log G6..main` to see them.',
    'Commit 4b71a03b and session 1cf3ff3c, both on a 3d model.',
    'Flagged:\n\n| Id | What it is |\n|---|---|\n| G17 | the generated-files hook |\n| **D-18** | the deleted-location rule |',
    '| What it is | Id |\n|---|---|\n| the generated-files hook | G17 |',
  ]) {
    expect([m, ids(m)]).toEqual([m, []])
  }
})

test('flags project ids, ranges and session labels', () => {
  for (const m of [
    'C3.7 is built and committed.',
    'E3 now skips text the repo already holds.',
    'D7 and D9 are still open.',
    'K9 passes now.',
    'Next is item 12. It needs a go-ahead.',
    'Stage 0 goes first.',
    'The rule is in §8.2a of the plan.',
    'The open ones are G25–G28.',
    'D1–D9 still hold.',
  ]) {
    expect([m, ids(m).length > 0]).toEqual([m, true])
  }
  expect(ids('The open ones are G25–G28.')).toEqual(['G25', 'G28'])
})

test('allows explained project ids, examples, common words and numbered options', () => {
  for (const m of [
    'C3.7 (the skip for committed text) is built.',
    'The skip for committed text (C3.7) is built.',
    'D-18, the rule that a deleted location sends the user to user select, still holds.',
    'Requirement ids like ASGN-06 get a leading zero.',
    'D1–D9 (the definition-of-done checks) all pass.',
    'Store it in S3, print it on A4 and build on the M2 Mac with H2 headings.',
    'K8s runs the E2E suite.',
    'Two ways:\n\n1. Add the skip.\n2. Change nothing.\n\nI recommend option 1.',
  ]) {
    expect([m, ids(m)]).toEqual([m, []])
  }
})

test('a label or id the user typed is theirs', () => {
  const label = u('Do item 12 next.')
  expect(ids('Item 12 is done.', label)).toEqual([])
  expect(ids('Item 9 is next.', label)).toEqual(['item 9'])

  const typed = u('Do G17 and D-18 next.')
  expect(ids('G17 and D-18 are done.', typed)).toEqual([])
  expect(ids('G18 is done.', typed)).toEqual(['G18'])
})

test('a notification naming an id is not the user typing it', () => {
  const t = [
    u('Do G17 and D-18 next.'),
    u('<task-notification>\n<summary>Reply used an unexplained id</summary>\n</task-notification>\nF18'),
  ].join('\n')
  expect(ids('G18 is done.', t)).toEqual(['G18'])
})

test('an id explained in the previous reply passes; one explained earlier does not', () => {
  const t = [
    u('Next?'),
    a('Item 36 asks where the record lives. D2 and C4.4 disagree on it.'),
    u('<task-notification><summary>Reply used an unexplained id</summary></task-notification>'),
    a('- **D2 (seen failing first):** each test is seen to fail against a planted fault.\n- **C4.4 (public-repo rules):** a public repo refuses narrative.'),
    u('Depends how much you need to record.'),
  ].join('\n')
  expect(ids('D2 needs very little recorded. C4.4 stays as it is.', t)).toEqual([])
  expect(ids("This changes item 36's options. D2 is reworded.", t)).toEqual(['item 36'])
})

test("an id explained in the previous reply's Bash call passes", () => {
  const t = [
    u('Next?'),
    a('D2 and C4.4 disagree on it.'),
    u('<task-notification><summary>Reply used an unexplained id</summary></task-notification>'),
    bash("cat <<'EOF'\nD2: each test is seen to fail against a planted fault.\nC4.4: a public repo refuses narrative.\nEOF"),
    u('Go on.'),
  ].join('\n')
  expect(ids('D2 is reworded and C4.4 stays.', t)).toEqual([])
})

test('quoted ids, examples and a group sharing one explanation pass', () => {
  for (const m of [
    'In my last reply, "D-18" and "item 12" were made-up examples.',
    'In my last reply, **"D-18"** and **“B3”** were quoted.',
    'An F-number or D-18 you typed still gets flagged.',
    'B3, B7 (two test cases) still fail.',
    'B3 and B7 (the boundary tests) pass.',
    'B3, B7 and B9: the boundary tests.',
    'B3 and B7 are the two boundary tests.',
  ]) {
    expect([m, ids(m)]).toEqual([m, []])
  }
  expect(ids('B3, B7 and C1.3 (the boundary tests) pass. D7 is open.')).toEqual(['D7'])
})

test('an explained id is marked, not bare, with its note taken from the explanation', () => {
  for (const [m, id, note] of [
    ['G12 (adding the nine memory files to their indexes) is done.', 'G12', 'adding the nine memory files to their indexes'],
    ['**G17.** Generated-files hook: built and tested.', 'G17', 'Generated-files hook: built and tested'],
    ['D-18 is the rule that a deleted location sends the user to user select; it still holds.', 'D-18', 'the rule that a deleted location sends the user to user select'],
    ['The bare-reference hook (G18) is built.', 'G18', 'The bare-reference hook'],
    ['Recorded 1b: keep the old rows and read both forms.', '1b', 'keep the old rows and read both forms'],
    ['| Id | What it is |\n|---|---|\n| G17 | the generated-files hook |\n| **D-18** | the deleted-location rule |', 'D-18', 'the deleted-location rule'],
    ['| What it is | Id |\n|---|---|\n| the generated-files hook | G17 |', 'G17', 'the generated-files hook'],
    ['C3.7 (the skip for committed text) is built.', 'C3.7', 'the skip for committed text'],
    ['The skip for committed text (C3.7) is built.', 'C3.7', 'The skip for committed text'],
    ['D-18, the rule that a deleted location sends the user to user select, still holds.', 'D-18', 'the rule that a deleted location sends the user to user select'],
    ['D1–D9 (the definition-of-done checks) all pass.', 'D1', 'the definition-of-done checks'],
    ['D1–D9 (the definition-of-done checks) all pass.', 'D9', 'the definition-of-done checks'],
    ['Two ways:\n\n1. Add the skip.\n2. Change nothing.\n\nI recommend option 1.', 'option 1', 'Add the skip'],
    ['B3, B7 (two test cases) still fail.', 'B7', 'two test cases'],
    ['B3, B7 and B9: the boundary tests.', 'B9', 'the boundary tests'],
    ['B3 and B7 are the two boundary tests.', 'B3', 'the two boundary tests'],
    ['- Bullet with G83 - the dash form\n- Plain bullet', 'G83', 'the dash form'],
  ] as const) {
    expect([m, ref(m, id)]).toEqual([m, { id, bare: false, note }])
  }
})

test('an id explained in the previous reply is marked, with that reply\'s note', () => {
  const t = [
    u('Next?'),
    a('Item 36 asks where the record lives. D2 and C4.4 disagree on it.'),
    u('<task-notification><summary>Reply used an unexplained id</summary></task-notification>'),
    a('- **D2 (seen failing first):** each test is seen to fail against a planted fault.\n- **C4.4 (public-repo rules):** a public repo refuses narrative.'),
    u('Depends how much you need to record.'),
  ].join('\n')
  expect(refs('D2 needs very little recorded. C4.4 stays as it is.', t)).toEqual([
    { id: 'C4.4', bare: false, note: 'public-repo rules' },
    { id: 'D2', bare: false, note: 'seen failing first' },
  ])
  const b = [
    u('Next?'),
    a('D2 and C4.4 disagree on it.'),
    u('<task-notification><summary>Reply used an unexplained id</summary></task-notification>'),
    bash("cat <<'EOF'\nD2: each test is seen to fail against a planted fault.\nEOF"),
    u('Go on.'),
  ].join('\n')
  expect(ref('D2 is reworded.', 'D2', b)).toEqual({ id: 'D2', bare: false, note: 'each test is seen to fail against a planted fault' })
})

test('quoted, example and user-typed ids are marked as explained, with no note to take', () => {
  for (const [m, id, jsonl] of [
    ['In my last reply, "D-18" and "item 12" were made-up examples.', 'D-18', ''],
    ['An F-number or D-18 you typed still gets flagged.', 'D-18', ''],
    ['Requirement ids like ASGN-06 get a leading zero.', 'ASGN-06', ''],
    ['G17 and D-18 are done.', 'G17', u('Do G17 and D-18 next.')],
    ['Item 12 is done.', 'item 12', u('Do item 12 next.')],
  ] as const) {
    expect([m, ref(m, id, jsonl)]).toEqual([m, { id, bare: false }])
  }
})

test('a bare id is marked as bare, with no note', () => {
  expect(refs('G6 is still open, and D7 needs your answer.')).toEqual([
    { id: 'D7', bare: true },
    { id: 'G6', bare: true },
  ])
})

test('what is not an id is never marked', () => {
  for (const m of [
    'HBS-53 and HBD20-1801 are both deployed to dev.',
    'Run `git log G6..main` to see them.',
    '```\nF6 in a fence\n```',
    'Commit 4b71a03b and session 1cf3ff3c, both on a 3d model.',
    'Store it in S3, print it on A4 and build on the M2 Mac with H2 headings.',
    'K8s runs the E2E suite.',
  ]) {
    expect([m, refs(m)]).toEqual([m, []])
  }
})

test('F-numbers and held-back lines are left to related-items: never marked', () => {
  expect(refs('F21 is still open, and F22 too.')).toEqual([])
  expect(refs('The open ones are F25–F28.')).toEqual([])
  expect(refs('Built it.\n\n⎸ F11. Fix the EROFS false positive in redirect-blocked-write.sh.')).toEqual([])
  // A held-back line explains nothing for id-notes either: the id it names elsewhere stays bare.
  expect(refs('C3.7 is next.\n\n⎸ F12. C3.7: the skip for committed text.')).toEqual([{ id: 'C3.7', bare: true }])
})
