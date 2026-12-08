import { expect, test } from 'claude-code/testing'

import { chooseLabel, drawnLabel, parseLabels } from '../hooks/register'

const MAX = {
  accountId: 'AAA',
  organizationId: 'OOO',
  email: 'Someone@Example.com',
  organizationName: "someone@example.com's Organization",
  organizationType: 'claude_max',
}

test('parseLabels reads pairs, optional colours, and skips malformed parts', () => {
  expect(parseLabels(' me@gmail.com=Personal , @Work.co.uk=Work:#3C6DFB, junk, =x, y= ')).toEqual([
    { key: 'me@gmail.com', label: 'Personal' },
    { key: 'work.co.uk', label: 'Work', color: '#3C6DFB' },
  ])
  expect(parseLabels('a=Time 10:30')).toEqual([{ key: 'a', label: 'Time 10:30' }])
})

test('the most specific key wins: account/org, account, email, org, domain', () => {
  const all = parseLabels('example.com=D, ooo=O, someone@example.com=E, aaa=A, aaa/ooo=AO')
  expect(chooseLabel(MAX, all, '#46a7dd')?.text).toBe('AO')
  expect(chooseLabel(MAX, all.slice(0, 4), '#46a7dd')?.text).toBe('A')
  expect(chooseLabel(MAX, all.slice(0, 3), '#46a7dd')?.text).toBe('E')
  expect(chooseLabel(MAX, all.slice(0, 2), '#46a7dd')?.text).toBe('O')
  expect(chooseLabel(MAX, all.slice(0, 1), '#46a7dd')?.text).toBe('D')
})

test('a pair colour overrides the default; otherwise the default applies', () => {
  expect(chooseLabel(MAX, parseLabels('example.com=Work:#3c6dfb'), '#46a7dd')).toEqual({ text: 'Work', color: '#3c6dfb' })
  expect(chooseLabel(MAX, parseLabels('example.com=Work'), '#46a7dd')).toEqual({ text: 'Work', color: '#46a7dd' })
})

test('with no pair: organisation name on a Team seat, plan name on a personal plan, else the domain', () => {
  expect(chooseLabel({ ...MAX, organizationType: 'claude_team', organizationName: 'Acme' }, [], 'c')?.text).toBe('Acme')
  expect(chooseLabel(MAX, [], 'c')?.text).toBe('Max')
  expect(chooseLabel({ email: 'x@Example.com' }, [], 'c')?.text).toBe('example.com')
  expect(chooseLabel({}, [], 'c')).toBeUndefined()
})

test('every space in the drawn label is a no-break space, so the rule never shows through it', () => {
  expect(drawnLabel('One iota')).toBe('\u00A0One\u00A0iota\u00A0')
  expect(drawnLabel('Max')).not.toContain(' ')
})
