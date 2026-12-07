import { expect, test } from 'claude-code/testing'

import { cardSize, chipLines } from '../hooks/register'

test('chips split into lines no wider than the room, in order', () => {
  expect(chipLines(['F1', 'F2', 'F3'], 80)).toEqual([['F1', 'F2', 'F3']])
  // "C1.1  C2.2" is 10 cells; a third chip would make 16.
  expect(chipLines(['C1.1', 'C2.2', 'C3.3'], 12)).toEqual([['C1.1', 'C2.2'], ['C3.3']])
  expect(chipLines(['C1.1', 'C2.2'], 10)).toEqual([['C1.1', 'C2.2']])
  // An id wider than the room still gets a line of its own.
  expect(chipLines(['F1', 'a-very-long-id', 'F2'], 8)).toEqual([['F1'], ['a-very-long-id'], ['F2']])
})

test('a short card is as wide as its text, one line tall plus its border', () => {
  // "F1: short" is 9 cells, plus 4 for border and padding.
  expect(cardSize('F1', 'short', 80)).toEqual({ columns: 13, rows: 3 })
})

test('a long card is no wider than the room and grows down as its text wraps', () => {
  const note = 'one two three four five six seven eight nine ten'
  // 34 cells inside: "F1: one two three four five six" (31), then the rest (20).
  expect(cardSize('F1', note, 38)).toEqual({ columns: 38, rows: 4 })
  // A word wider than the inside is broken across lines.
  expect(cardSize('F1', 'x'.repeat(30), 14).rows).toBe(2 + 4)
})
