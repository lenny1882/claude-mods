import type { Fields } from '../hooks/register'

// The inputs for the golden cases, read by the parity test and by
// test/make-golden.sh. Resets far ahead, so their wording does not depend on
// today's date.
export const FH = 1893456000
export const WK = 1894000000

export const base = (over: Partial<Fields>): Fields => ({
  project: 'proj',
  colour: 'purple',
  branch: 'feature/status-rows',
  gsd: 'v2.0 · 3 of 5 (Status rows) · 2/4',
  model: 'Opus 5.5 (1M context)',
  effort: 'xhigh',
  ctxUsed: 130500,
  ctxMax: 1000000,
  ctxPct: 13,
  fhPct: 42,
  fhReset: FH,
  wkPct: 71,
  wkReset: WK,
  burn: '',
  badge: '',
  sid: '',
  now: Math.floor(Date.now() / 1000),
  ...over,
})

// Each case at the StatusLine site's own width.
export const CASES: Record<string, { columns: number; fields: Fields }> = {
  wide: { columns: 156, fields: base({}) },
  narrow: { columns: 66, fields: base({}) },
  tight: { columns: 46, fields: base({}) },
  hot: {
    columns: 116,
    fields: base({ model: 'Sonnet 5.5', effort: '', ctxUsed: 180000, ctxMax: 200000, ctxPct: 90, fhPct: 88, wkPct: 61 }),
  },
  plain: {
    columns: 116,
    fields: base({ project: 'plain', branch: '', gsd: '', model: 'Haiku 5.5', effort: 'low', ctxUsed: 847, ctxMax: 200000, ctxPct: 0, fhPct: 3, wkPct: 1 }),
  },
}
