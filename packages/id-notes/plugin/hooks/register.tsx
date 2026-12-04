// A reply that names a reference id without saying what it is (an F-number, an
// answer code like 1b, a decision id like D-18, "item 12") leaves the reader to
// scroll back or ask. After the turn this mod asks a forked model for one line
// per bare id and redraws the reply with each id in bold orange, its line shown
// in a card on hover.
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

type Chunk ={ text: string; isMarked: boolean }

// Splits a reply block into paragraphs on blank lines, keeping a fenced block
// whole. A paragraph holding a marked id is drawn by this mod; the rest stay
// markdown.
function split(text: string, re: RegExp): Chunk[] {
  const out: Chunk[] = []
  let buf: string[] = []
  let inFence = false
  const flush = () => {
    if (buf.length === 0) return
    const t = buf.join('\n')
    re.lastIndex = 0
    out.push({ text: t, isMarked: !/^\s*(```|~~~)/.test(t) && re.test(t.replace(/`[^`\n]*`/g, '')) })
    buf = []
  }
  for (const line of text.split('\n')) {
    if (/^\s*(```|~~~)/.test(line)) inFence = !inFence
    if (!inFence && line.trim() === '') {
      flush()
      continue
    }
    buf.push(line)
  }
  flush()
  return out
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

    const re = idPattern(ids)
    const chunks = split(text, re)
    if (!chunks.some(c => c.isMarked)) return next(e)

    const { Box, Text, Markdown } = $.ui.resolve(e)

    // Claude Code draws a reply block as a row: a two-column left column
    // holding the bullet on the reply's first block, then the content. An own
    // tree replaces that row, so it is drawn here the same way.
    return (
      <Box flexDirection="row" width="100%">
        <Box minWidth={2}>
          <Text color="text">{e.props.isFirstOfReply ? '●' : ' '}</Text>
        </Box>
      <Box flexDirection="column" flexGrow={1} flexShrink={1} gap={1}>
        {chunks.map((c, i) => {
          if (!c.isMarked) return <Markdown key={`m${i}`} text={c.text} />

          // Inline markdown markers are dropped in a marked paragraph; its
          // inline code keeps its text.
          const plain = c.text.replace(/\*\*|__/g, '').replace(/`([^`\n]*)`/g, '$1')
          // One hover group per id in this paragraph: only a pointer on that
          // id's own Text lights the group, and the group's card is revealed.
          // A Text nested in a Text cannot light a group on the terminal, so
          // each word is its own Text in a wrapping row, an id kept joined to
          // the punctuation around it ("K9.") and whole when it holds a space
          // ("item 12").
          const scope = (id: string) => `${hash(block)}.${i}.${id}`.slice(0, 64)
          const here = new Set<string>()
          const words = (line: string) => {
            const out: { text: string; id?: string }[][] = []
            let cur: { text: string; id?: string }[] = []
            line.split(re).forEach((seg, j) => {
              const id = j % 2 === 1 ? keyOf(ids, seg) : undefined
              if (id !== undefined) {
                here.add(id)
                cur.push({ text: seg, id })
                return
              }
              seg.split(/ +/).forEach((p, k) => {
                if (k > 0 && cur.length > 0) {
                  out.push(cur)
                  cur = []
                }
                if (p !== '') cur.push({ text: p })
              })
            })
            if (cur.length > 0) out.push(cur)
            return out
          }
          const lines = plain.split('\n').map(words)
          return (
            <Box key={`p${i}`} flexDirection="column">
              {lines.map(line => (
                <Box flexDirection="row" flexWrap="wrap" columnGap={1}>
                  {line.map(word =>
                    word.length === 1 && word[0]?.id === undefined ? (
                      <Text>{word[0]?.text}</Text>
                    ) : (
                      <Box flexDirection="row">
                        {word.map(b =>
                          b.id !== undefined ? (
                            <Text bold color={ORANGE} hover={{ scope: scope(b.id), inverse: true }}>
                              {b.text}
                            </Text>
                          ) : (
                            <Text>{b.text}</Text>
                          ),
                        )}
                      </Box>
                    ),
                  )}
                </Box>
              ))}
              {[...here].map(id => (
                <Box
                  position="absolute"
                  top={-3}
                  left={2}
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
              ))}
            </Box>
          )
        })}
      </Box>
      </Box>
    )
  })
}
