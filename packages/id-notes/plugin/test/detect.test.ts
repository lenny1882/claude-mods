import { expect, test } from 'claude-code/testing'

import { bareIds, previousReply, userTyped } from '../hooks/detect'

const u = (content: string) => JSON.stringify({ type: 'user', message: { role: 'user', content } })
const a = (text: string) =>
  JSON.stringify({ type: 'assistant', message: { role: 'assistant', content: [{ type: 'text', text }] } })
const bash = (command: string) =>
  JSON.stringify({
    type: 'assistant',
    message: { role: 'assistant', content: [{ type: 'tool_use', name: 'Bash', input: { command } }] },
  })
const ids = (reply: string, jsonl = '') => bareIds(reply, userTyped(jsonl), previousReply(jsonl))

test('flags bare F-numbers, answer codes, decision and requirement ids', () => {
  for (const m of [
    'F6 is still open, and 1b needs your answer.',
    'Recorded 1a and 2c. Next is the location question.',
    'D-18 still holds after the change.',
    'This covers ASGN-06 and CHAT-01.',
    'Done. F12 can go next.',
    'F6 is still open.',
    '| Id | Count |\n|---|---|\n| F17 | 3 |\n| D-18 | F18 |',
  ]) {
    expect([m, ids(m).length > 0]).toEqual([m, true])
  }
})

test('allows ids that are explained, code, Jira keys and words that look like codes', () => {
  for (const m of [
    'F12 (adding the nine memory files to their indexes) is done.',
    '**F17.** Generated-files hook: built and tested.',
    'D-18 is the rule that a deleted location sends the user to user select; it still holds.',
    'The bare-reference hook (F18) is built.',
    '1b: keep the old rows and read both forms. Recorded.',
    'Built it.\n\n⎸ F11. Fix the EROFS false positive in redirect-blocked-write.sh.',
    'HBS-53 and HBD20-1801 are both deployed to dev.',
    'Run `git log F6..main` to see them.',
    'Commit 4b71a03b and session 1cf3ff3c, both on a 3d model.',
    'Flagged:\n\n| Id | What it is |\n|---|---|\n| F17 | the generated-files hook |\n| **D-18** | the deleted-location rule |',
    '| What it is | Id |\n|---|---|\n| the generated-files hook | F17 |',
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
    'The open ones are F25–F28.',
    'D1–D9 still hold.',
  ]) {
    expect([m, ids(m).length > 0]).toEqual([m, true])
  }
  expect(ids('The open ones are F25–F28.')).toEqual(['F25', 'F28'])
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

  const typed = u('Do F17 and D-18 next.')
  expect(ids('F17 and D-18 are done.', typed)).toEqual([])
  expect(ids('F18 is done.', typed)).toEqual(['F18'])
})

test('a notification naming an id is not the user typing it', () => {
  const t = [
    u('Do F17 and D-18 next.'),
    u('<task-notification>\n<summary>Reply used an unexplained id</summary>\n</task-notification>\nF18'),
  ].join('\n')
  expect(ids('F18 is done.', t)).toEqual(['F18'])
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
