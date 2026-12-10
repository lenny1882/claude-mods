// The Stay in step output styles end a reply with the things it held back, one
// line each: `⎸   F21. The thing`. Picked by number, they work, but nothing
// keeps track of them: an item offered an hour ago is gone unless you scroll
// for it, nothing says which were taken up, and the same item comes back under
// a new number and is counted twice. This mod reads those lines, draws them as
// one list with a left border and each item's state, counts the open ones in a
// band above the prompt, lists them with /items, and tells the model each turn
// which items the last reply offered are still open, so it re-offers them
// under their old numbers. An item a reply does not offer again leaves that
// list, as it leaves the styles' own lists; /items still shows it.
//
// The styles live in this plugin (output-styles/), so the format and this
// parser change together. Besides the items they write two kinds of line the
// mod reads: `⎸ Picked: F21 F24` for items the reply acted on, and
// `⎸ Dropped: F26 — why` for one that no longer applies.
//
// The lines are removed where the reply is drawn, not where it is stored: the
// model has to keep seeing the numbers it used, or it reuses them.
import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { Item, Items } from '../types'

const items = atom({ plugin: 'related-items', key: 'items' } as const, {} as Items)
const rebuilt = atom({ plugin: 'related-items', key: 'rebuilt' } as const, false)
const last = atom({ plugin: 'related-items', key: 'last' } as const, [] as number[])

const VIOLET = '#af87ff'
// The list's border, one per row: ▕ fills the right eighth of the first gutter
// cell and ▏ the left eighth of the second, so together they are one quarter
// of a cell wide and centred in the two-cell gutter.
const BAR = '▕▏'
// Every row of text this mod draws starts past the two-cell gutter, in line
// with the reply's text; only the border's bar sits in the gutter.
const GUTTER = '  '
// Most of the same words: a new item this close to an open one is the same item.
const SAME = 0.6

const ITEM = /^⎸ *F(\d+)\. (.*?)\s*$/
const PICKED = /^⎸ *Picked:\s*(.*?)\s*$/i
// An F-number in a Picked line is a word of its own: `F21`, never the `f28`
// inside a commit hash such as `732ff28`.
const F_WORD = /(?<![\w-])F(\d+)\b/gi
const DROPPED = /^⎸ *Dropped:\s*F(\d+)\b\.?\s*(?:[—–:-]\s*)?(.*?)\s*$/i

export type Parsed = {
  items: { n: number; text: string }[]
  picked: number[]
  dropped: { n: number; why: string }[]
}

/** The spaces after `F<n>.` that bring it to the width of `F<widest>.`. */
export const labelPad = (n: number, widest: number): string =>
  ' '.repeat(Math.max(0, `F${widest}.`.length - `F${n}.`.length))

/** The item, picked and dropped lines of a reply. */
export function parse(text: string): Parsed {
  const out: Parsed = { items: [], picked: [], dropped: [] }
  for (const line of text.split('\n')) {
    const i = ITEM.exec(line)
    if (i) {
      out.items.push({ n: Number(i[1]), text: i[2] as string })
      continue
    }
    const p = PICKED.exec(line)
    if (p) {
      for (const m of (p[1] as string).matchAll(F_WORD)) out.picked.push(Number(m[1]))
      continue
    }
    const d = DROPPED.exec(line)
    if (d) out.dropped.push({ n: Number(d[1]), why: d[2] as string })
  }
  return out
}

const isOurs = (line: string) => ITEM.test(line) || PICKED.test(line) || DROPPED.test(line)

/** The reply's text without its item, picked and dropped lines. */
export function strip(text: string): string {
  return text
    .split('\n')
    .filter(line => !isOurs(line))
    .join('\n')
    .replace(/\s+$/, '')
}

const words = (s: string) => new Set(s.toLowerCase().match(/[a-z0-9]{3,}/g) ?? [])

/** How alike two items' texts are: shared words over all words, 0 to 1. */
export function likeness(a: string, b: string): number {
  const wa = words(a)
  const wb = words(b)
  const all = new Set([...wa, ...wb])
  if (all.size === 0) return 0
  let shared = 0
  for (const w of wa) if (wb.has(w)) shared++
  return shared / all.size
}

/** The item a number stands for: itself, or the older item it was folded into. */
export const target = (all: Items, n: number): Item | undefined => {
  const it = all[String(n)]
  return it?.same !== undefined ? all[String(it.same)] : it
}

/** The open items, oldest first, folded ones left out. */
export const openItems = (all: Items): Item[] =>
  Object.values(all)
    .filter(it => it.state === 'open' && it.same === undefined)
    .sort((a, b) => a.n - b.n)

/** The items after a reply's lines are applied. */
export function apply(all: Items, p: Parsed): Items {
  const next: Items = { ...all }
  for (const { n, text } of p.items) {
    const had = next[String(n)]
    if (had) {
      next[String(n)] = { ...had, text }
      continue
    }
    const like = openItems(next).find(it => likeness(it.text, text) >= SAME)
    next[String(n)] = like ? { n, text, state: 'open', same: like.n } : { n, text, state: 'open' }
  }
  for (const n of p.picked) {
    const t = target(next, n) ?? next[String(n)]
    if (t) next[String(t.n)] = { ...t, state: 'picked' }
  }
  for (const { n, why } of p.dropped) {
    const t = target(next, n) ?? next[String(n)]
    if (t) next[String(t.n)] = { ...t, state: 'dropped', why }
  }
  return next
}

/** The replies' text blocks in a transcript's JSONL, in order; subagents' left out. */
function replyTexts(jsonl: string): string[] {
  const out: string[] = []
  for (const line of jsonl.split('\n')) {
    if (line.trim() === '') continue
    let row: { type?: unknown; isSidechain?: unknown; message?: { content?: unknown } }
    try {
      row = JSON.parse(line)
    } catch {
      continue
    }
    if (row.type !== 'assistant' || row.isSidechain === true || !Array.isArray(row.message?.content)) continue
    for (const b of row.message.content as { type?: unknown; text?: unknown }[]) {
      if (b?.type === 'text' && typeof b.text === 'string') out.push(b.text)
    }
  }
  return out
}

/** Every reply's lines in a transcript's JSONL, applied in order. */
export function fromTranscript(jsonl: string): Items {
  return replyTexts(jsonl).reduce((all, text) => apply(all, parse(text)), {} as Items)
}

/** The numbers the transcript's last reply offered. */
export function lastFromTranscript(jsonl: string): number[] {
  const texts = replyTexts(jsonl)
  return texts.length === 0 ? [] : parse(texts[texts.length - 1] as string).items.map(i => i.n)
}

/**
 * What `/items done F21 F22` or `/items drop F21` asks: the numbers, and
 * whether they are picked or dropped. Null for anything else.
 */
export function parseArgs(args: string): { action: 'picked' | 'dropped'; ns: number[] } | null {
  const m = /^\s*(done|drop)\b(.*)$/i.exec(args)
  if (!m) return null
  const ns = [...(m[2] as string).matchAll(/F?(\d+)/gi)].map(x => Number(x[1]))
  return { action: (m[1] as string).toLowerCase() === 'done' ? 'picked' : 'dropped', ns }
}

/**
 * What the model is told with each prompt: the items the last reply offered
 * (`offered`, a folded number standing for the item it was folded into) that
 * are still open. An item the last reply did not offer is left out.
 */
export function openList(all: Items, offered: number[]): string {
  const ns = new Set(offered.map(n => (target(all, n) ?? all[String(n)])?.n))
  const open = openItems(all).filter(it => ns.has(it.n))
  return open.length === 0
    ? ''
    : 'Related items still open (re-offer one that still applies under its own number; mark acted-on ones ' +
        'with a "⎸ Picked:" line and ones that no longer apply with "⎸ Dropped:"):\n' +
        open.map(it => `F${it.n}. ${it.text}`).join('\n')
}

/**
 * Rebuilds the items from the replies so far, once a session, when none are
 * kept: a resumed session, or the mod installed or loaded mid-session. A mod
 * loaded mid-session never hears session.start, so this also runs on the first
 * prompt, command or finished turn. A reload keeps the state, so it does not
 * run again.
 */
async function ensure($: EngineInterface): Promise<void> {
  if (await read($, rebuilt)) return
  await update($, rebuilt, () => true)
  if (Object.keys(await read($, items)).length > 0) return
  // A failed rebuild must not stop the hook that asked for it: the items of
  // this reply and the prompts after it still count.
  try {
    const { transcriptPath } = await $.session.info()
    const jsonl = transcriptPath === '' ? '' : await $.fs.read(transcriptPath).catch(() => '')
    if (typeof jsonl === 'string' && jsonl !== '') {
      const all = fromTranscript(jsonl)
      if (Object.keys(all).length > 0) {
        await update($, items, a => (Object.keys(a).length > 0 ? a : all))
        await update($, last, () => lastFromTranscript(jsonl))
      }
    }
  } catch {
    // The items start from this reply on.
  }
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    const result = await next(e)
    await $.command.register({
      name: 'items',
      description: 'List the open related items; "done F21 F22" or "drop F21" closes them',
    })
    await ensure($)
    return result
  })

  on('turn.complete', async ($, e, next) => {
    const result = await next(e)
    if (e.agentId === undefined && e.reason === 'answer') {
      await ensure($)
      const p = parse(e.answer)
      if (p.items.length + p.picked.length + p.dropped.length > 0) await update($, items, all => apply(all, p))
      // Every answer sets what the next prompt is told, a reply with no list
      // included: what it did not offer again drops out.
      await update($, last, () => p.items.map(i => i.n))
    }
    return result
  })

  on('classic.UserPromptSubmit', async ($, e, next) => {
    const result = await next(e)
    await ensure($)
    const text = openList(await read($, items), await read($, last))
    return text === '' ? result : { ...result, additionalContext: [...(result.additionalContext ?? []), text] }
  }).catch(($, e, next) =>
    // A failure here must never stop a prompt; at worst the list is not sent.
    next(e),
  )

  // The stored reply: the open items, past the gutter, each label padded on
  // its right to the widest one so the texts line up. The terminal draws it
  // with the hook below instead.
  on('command.run', { command: 'items' }, async ($, e) => {
    await ensure($)
    // `done F21 F22` marks items picked, `drop F21` dropped: for items a reply
    // never closed, such as those from before the styles wrote Picked lines.
    const ask = parseArgs(e.args)
    if (ask !== null) {
      const all = await read($, items)
      const known = ask.ns.filter(n => all[String(n)] !== undefined)
      const unknown = ask.ns.filter(n => all[String(n)] === undefined)
      if (known.length > 0) {
        await update($, items, a =>
          apply(a, {
            items: [],
            picked: ask.action === 'picked' ? known : [],
            dropped: ask.action === 'dropped' ? known.map(n => ({ n, why: 'closed by hand' })) : [],
          }),
        )
      }
      const done = known.length === 0 ? '' : `${ask.action === 'picked' ? 'Done' : 'Dropped'}: ${known.map(n => `F${n}`).join(' ')}.`
      const none = unknown.length === 0 ? '' : ` No item ${unknown.map(n => `F${n}`).join(' ')}.`
      return { text: (done + none).trim() || 'Name the items to close, as in "done F21 F22".' }
    }
    const open = openItems(await read($, items))
    const widest = Math.max(0, ...open.map(it => it.n))
    return {
      text:
        open.length === 0
          ? 'No related items are open.'
          : open.map(it => `${GUTTER}F${it.n}.${labelPad(it.n, widest)} ${it.text}`).join('\n'),
    }
  })

  // /items drawn like a reply's list: the open items with the same border and
  // labels, and nothing else.
  on('ui.render', { component: 'CommandOutput' }, async ($, e, next) => {
    if (e.props.command !== 'items' || e.props.isErrored || parseArgs(e.props.args) !== null) return next(e)
    const open = openItems(await read($, items))
    const { Box, Text } = $.ui.resolve(e)
    if (open.length === 0) {
      return (
        <Box paddingLeft={2}>
          <Text dimColor>No related items are open.</Text>
        </Box>
      )
    }
    const widest = Math.max(0, ...open.map(it => it.n))
    return (
      <Box flexDirection="row">
        <Box flexDirection="column">
          {open.map(() => (
            <Text bold color={VIOLET}>
              {BAR}
            </Text>
          ))}
        </Box>
        <Box flexDirection="column" flexShrink={1}>
          {open.map(it => (
            <Text wrap="truncate-end">
              <Text bold color={VIOLET}>
                {`F${it.n}.${labelPad(it.n, widest)}`}
              </Text>{' '}
              {it.text}
            </Text>
          ))}
        </Box>
      </Box>
    )
  })

  // In the fullscreen layout the count floats on the row directly against the
  // prompt bar, at its right end, from a width-0 cell beside the prompt. Its
  // right edge is inset by the gutter's width, as text starts past the gutter
  // on the left. `anchor` counts up from a line clear of the prompt, one row
  // above its bar, so `bottom: -1` brings it down onto the row against the
  // bar. A float reaches only `floatColumns` in from the right, at most 40
  // columns whatever the terminal's width, so on a wider terminal the left
  // side is out of reach.
  on('ui.render', { component: 'BesidePrompt' }, async ($, e, next) => {
    const count = openItems(await read($, items)).length
    if (count === 0) return next(e)
    const { Box, Text } = $.ui.resolve(e)
    return (
      <Box width={0}>
        <Box position="absolute" anchor="above" bottom={-1} right={GUTTER.length}>
          <Text bold color={VIOLET}>
            Related items: {count}
          </Text>
        </Box>
      </Box>
    )
  })

  // On the main screen there is no cell beside the prompt, so the count goes
  // in the band above it, past the two-cell gutter, in line with the text of
  // the rows above. Claude Code leaves a blank row between band and prompt.
  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (e.viewport?.isFullscreen !== false) return next(e)
    const count = openItems(await read($, items)).length
    if (count === 0) return next(e)
    const { Box, Text } = $.ui.resolve(e)
    return (
      <Box paddingLeft={2}>
        <Text bold color={VIOLET}>
          Related items: {count}
        </Text>
      </Box>
    )
  })

  on('ui.render', { component: 'AssistantMessage' }, async ($, e, next) => {
    const text = e.props.text
    const p = parse(text)
    if (p.items.length + p.picked.length + p.dropped.length === 0) return next(e)

    const rest = strip(text)
    const drawn = rest === '' ? null : await next({ ...e, props: { ...e.props, text: rest } })
    const all = await read($, items)
    const { Box, Text } = $.ui.resolve(e)

    // One row per line. The border is a column of bars, one per row, so it
    // reads as one line down the list; each row is kept to one line. Each bar
    // is a right-eighth block then a left-eighth block (BAR), which meet on the
    // line between the reply's two gutter cells: a thin stripe centred in the
    // gutter, under its bullet, with the labels in line with the reply's text.
    // Labels start in column 2, with the reply's text, and are padded on their
    // right to the widest label in the list, so the items' texts line up. A
    // dropped item's label is struck with its text, but not that padding.
    // A picked or dropped row's mark sits in the label column, under the `F`s.
    // With no item rows, the picked and dropped numbers set the width instead.
    const labelled = p.items.length > 0 ? p.items.map(it => it.n) : [...p.picked, ...p.dropped.map(d => d.n)]
    const widest = Math.max(0, ...labelled)
    const markCell = (mark: string) => mark.padEnd(`F${widest}.`.length)
    const rows = [
      ...p.items.map(({ n, text: t }) => {
        const it = target(all, n)
        const state = it?.state ?? 'open'
        const folded = all[String(n)]?.same
        return (
          <Text wrap="truncate-end">
            <Text bold color={VIOLET}>
              <Text strikethrough={state === 'dropped'}>{`F${n}.`}</Text>
              {labelPad(n, widest)}
            </Text>{' '}
            {state === 'picked' ? '✓ ' : ''}
            <Text strikethrough={state === 'dropped'} dimColor={state !== 'open'}>
              {t}
            </Text>
            {folded !== undefined ? <Text dimColor>{`  = F${folded}`}</Text> : ''}
          </Text>
        )
      }),
      ...(p.picked.length > 0
        ? [
            <Text wrap="truncate-end">
              <Text bold color={VIOLET}>
                {markCell('✓')}
              </Text>{' '}
              <Text dimColor>{`picked ${p.picked.map(n => `F${n}`).join(' ')}`}</Text>
            </Text>,
          ]
        : []),
      ...p.dropped.map(({ n, why }) => (
        <Text wrap="truncate-end">
          <Text bold color={VIOLET}>
            {markCell('✗')}
          </Text>{' '}
          <Text dimColor>{`dropped F${n}${why === '' ? '' : ` — ${why}`}`}</Text>
        </Text>
      )),
    ]
    const list = (
      <Box flexDirection="row" marginTop={drawn === null ? 0 : 1}>
        <Box flexDirection="column">
          {rows.map(() => (
            <Text bold color={VIOLET}>
              {BAR}
            </Text>
          ))}
        </Box>
        <Box flexDirection="column" flexShrink={1}>
          {rows}
        </Box>
      </Box>
    )
    return drawn === null ? (
      list
    ) : (
      <Box flexDirection="column">
        {drawn}
        {list}
      </Box>
    )
  })
}
