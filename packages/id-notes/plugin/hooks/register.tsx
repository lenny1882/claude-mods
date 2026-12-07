// A reply that names a reference id without saying what it is (an F-number, an
// answer code like 1b, a decision id like D-18, "item 12") leaves the reader to
// scroll back or ask. After the turn this mod asks a forked model for one line
// per bare id. Claude Code then draws the reply with each such id in bold, and
// under it a row of orange chips, one per id, each showing its line in a card
// on hover.
//
// detect.ts decides what counts as bare. It is a port of claude-guard-hooks'
// check-bare-references.sh, which this mod replaces.
import { atom, read, update } from 'claude-code'
import type { Register } from 'claude-code'

import type { Mark } from '../types'
import { bareIds, previousReply, userTyped } from './detect'

// The reference ids each reply left unexplained, with one line saying what
// each one is. Kept for the last 30 replies, so older replies stay marked.
const marks = atom({ plugin: 'id-notes', key: 'marks' } as const, [] as Mark[])

const ORANGE = '#ff8700'

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
// Labels come back lower-case ("item 12") and are written in any case
// ("Item 12"), so the match ignores case and any run of spaces.
const idPattern = (ids: readonly string[]) =>
  new RegExp(
    `(?<![\\w./-])(${[...ids]
      .sort((a, b) => b.length - a.length)
      .map(id => escape(id).replace(/ /g, '\\s+'))
      .join('|')})(?![\\w-]|\\.\\d)`,
    'gi',
  )
const keyOf = (ids: readonly string[], text: string) =>
  ids.find(id => id.toLowerCase() === text.toLowerCase().replace(/\s+/g, ' '))

// A short stable tag for a block of text, to keep hover groups apart.
const hash = (s: string) => {
  let h = 0
  for (let k = 0; k < s.length; k++) h = (h * 31 + s.charCodeAt(k)) | 0
  return (h >>> 0).toString(36)
}

// Rewrites each marked id outside code to **id**, so Claude Code draws it bold
// in the reply's own text colour, and returns the ids found in the order they
// first appear. An id already inside a bold run is left as written.
export function embolden(text: string, ids: readonly string[]): { text: string; found: string[] } {
  const re = idPattern(ids)
  const found: string[] = []
  let inFence = false
  const lines = text.split('\n').map(line => {
    if (/^\s*(```|~~~)/.test(line)) {
      inFence = !inFence
      return line
    }
    if (inFence) return line
    return line
      .split(/(`[^`\n]*`)/)
      .map((seg, k) => {
        if (k % 2 === 1) return seg
        let out = ''
        let last = 0
        for (const m of seg.matchAll(re)) {
          const id = keyOf(ids, m[0])
          const at = m.index ?? 0
          if (id === undefined) continue
          if (!found.includes(id)) found.push(id)
          const isBold = (seg.slice(0, at).match(/\*\*/g) ?? []).length % 2 === 1
          out += seg.slice(last, at) + (isBold ? m[0] : `**${m[0]}**`)
          last = at + m[0].length
        }
        return out + seg.slice(last)
      })
      .join('')
  })
  return { text: lines.join('\n'), found }
}

// The chip row is indented 2 cells under the reply, with 2 cells between chips.
const INDENT = 2
const GAP = 2
// Narrowest the chips and cards are laid out for, however small the screen.
const MIN_WIDTH = 12
// A card's border and padding: one cell of each on both sides.
const CARD_FRAME = 4

// Splits the ids into lines no wider than `width`, in order. An id wider than
// `width` gets a line of its own.
export function chipLines(ids: readonly string[], width: number): string[][] {
  const lines: string[][] = []
  let used = 0
  for (const id of ids) {
    const line = lines[lines.length - 1]
    if (line && used + GAP + id.length <= width) {
      line.push(id)
      used += GAP + id.length
    } else {
      lines.push([id])
      used = id.length
    }
  }
  return lines
}

// How many lines `text` takes when word-wrapped to `width` cells; a word
// wider than `width` is broken across lines.
const wrappedLines = (text: string, width: number) => {
  let lines = 1
  let used = 0
  for (const word of text.split(/\s+/).filter(w => w !== '')) {
    const room = used === 0 ? width : width - used - 1
    if (word.length <= room) used += (used === 0 ? 0 : 1) + word.length
    else if (word.length <= width) {
      lines++
      used = word.length
    } else {
      if (used > 0) lines++
      lines += Math.ceil(word.length / width) - 1
      used = word.length % width || width
    }
  }
  return lines
}

// The card's size: as wide as its line needs, up to `width`, and as tall as
// the line wraps to inside that, border included. Placed `rows` above the
// chip line, its bottom border sits on the row just above the chips.
export function cardSize(id: string, note: string, width: number): { columns: number; rows: number } {
  const text = `${id}: ${note}`
  const columns = Math.min(width, text.length + CARD_FRAME)
  return { columns, rows: wrappedLines(text, columns - CARD_FRAME) + 2 }
}

export const register: Register = on => {
  on('turn.complete', async ($, e, next) => {
    const result = await next(e)
    if (e.agentId !== undefined || e.reason !== 'answer' || e.answer.trim() === '') return result

    // Runs after the turn has ended, so the reply is never held back.
    void (async () => {
      const { transcriptPath } = await $.session.info()
      const jsonl = transcriptPath === '' ? '' : await $.fs.read(transcriptPath).catch(() => '')
      const ids = bareIds(e.answer, userTyped(jsonl), previousReply(jsonl))
      if (ids.length === 0) return

      const reply = await $.model.fork({
        prompt:
          `Your last reply used these references without saying what they are: ${ids.join(', ')}.\n` +
          'For each one, write one line in the form "<id>: <what it is, in plain words, at most 15 words>". ' +
          'Write nothing else: no preamble, no closing line, no tool calls.\n\n' +
          `The reply:\n${e.answer}`,
        effort: 'low',
      })
      if (!reply.isAnswered) return
      const notes: Record<string, string> = {}
      for (const id of ids) {
        const line = reply.text
          .split('\n')
          .map(l => l.replace(/^[\s*_`-]+/, '').replace(/[*_`]+:/, ':'))
          .find(l => l.toLowerCase().startsWith(`${id.toLowerCase()}:`))
        notes[id] = line ? line.slice(id.length + 1).trim() : 'no explanation came back'
      }
      await update($, marks, ms => [...ms.slice(-29), { answer: e.answer, notes }])
    })().catch(() => undefined)

    return result
  })

  on('ui.render', { component: 'AssistantMessage' }, async ($, e, next) => {
    if (e.props.isSummary) return next(e)
    const text = e.props.text
    const block = text.trim()
    if (block === '') return next(e)

    const all = await read($, marks)
    const mark = [...all].reverse().find(m => m.answer.includes(block))
    if (!mark) return next(e)
    const ids = Object.keys(mark.notes)
    if (ids.length === 0) return next(e)

    const { text: bold, found } = embolden(text, ids)
    if (found.length === 0) return next(e)

    // Claude Code draws the block, bullet, margin, colour and markdown as for
    // any reply; the chip row goes under it.
    const drawn = await next({ ...e, props: { ...e.props, text: bold } })
    const { Box, Text } = $.ui.resolve(e)
    const scope = (id: string) => `${hash(block)}.${id}`.slice(0, 64)
    const width = Math.max(MIN_WIDTH, (e.viewport?.columns ?? 80) - INDENT)

    // The chips are split into lines here, not by flex wrapping, so each card
    // can be placed above its own chip's line. Each card starts at the left
    // margin and is never wider than the screen.
    return (
      <Box flexDirection="column">
        {drawn}
        <Box flexDirection="column" marginTop={1} marginLeft={INDENT}>
          {chipLines(found, width).map(line => (
            <Box flexDirection="row" columnGap={GAP}>
              {line.map(id => (
                <Box flexShrink={0}>
                  <Text bold color={ORANGE} hover={{ scope: scope(id), inverse: true }}>
                    {id}
                  </Text>
                </Box>
              ))}
              {line.map(id => {
                const card = cardSize(id, mark.notes[id] ?? '', width)
                return (
                  <Box
                    position="absolute"
                    top={-card.rows}
                    left={0}
                    width={card.columns}
                    display="none"
                    hover={{ scope: scope(id), display: 'flex' }}
                    borderStyle="round"
                    borderColor={ORANGE}
                    backgroundColor="black"
                    paddingX={1}
                  >
                    <Text>
                      <Text bold color={ORANGE}>
                        {id}
                      </Text>
                      {`: ${mark.notes[id]}`}
                    </Text>
                  </Box>
                )
              })}
            </Box>
          ))}
        </Box>
      </Box>
    )
  })
}
