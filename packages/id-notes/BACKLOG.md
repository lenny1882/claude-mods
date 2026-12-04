# id-notes — backlog

- **1.** The `AssistantMessage` redraw loses the reply's markdown, top margin and text colour.
- **2.** `bareIds` misses an id at the end of a list line when another list line follows it.
- **3.** Mark every reference id in a reply, not only the ones it leaves unexplained.

Next item number: 4.

---

## 1. The `AssistantMessage` redraw loses the reply's markdown, top margin and text colour

**What is wrong.** A reply block holding a marked id is drawn by the mod's own
tree in place of Claude Code's row. Each marked paragraph is drawn word by word
as plain `Text`, so in it headings, lists, quotes, tables, emphasis and links
show as raw markdown (`## Heading`, `- item`, `> quote`, `| a | b |`,
`*text*`, `[label](url)`). The other paragraphs of the block, drawn with the
surface's `Markdown`, lose their list bullets. The whole block loses the
one-line top margin above the reply and is drawn in a different text colour
from an unmarked reply.

**Why it cannot be fixed in place.** `Markdown` is a leaf that takes one string:
no colour, `hover` or nested `Text` can be put on a word inside it. Inline
orange with a hover card therefore needs the mod's own word-by-word drawing,
which is what drops the markdown.

**The fix.** Let Claude Code draw the block (`next` with the text rewritten),
keeping its margin, colour and markdown, and carry the notes in a chip row
under it:

1. Each marked id outside code is rewritten to `**id**` in the text Claude
   Code draws, so it shows bold in the normal text colour.
2. Under each reply block holding a marked id, one row of chips, one per
   marked id in that block, in the order they first appear, each the id in
   bold orange (`#ff8700`), two columns apart.
3. Pointing at a chip draws it inverse and reveals its card above the row:
   the id in bold orange, then `: <what it is>`, in a rounded orange border.
4. A reply with no marked id is drawn untouched and gets no chip row.
5. The word-by-word drawing and `split()` in `register.tsx` are removed.

**Done when.** A reply holding a marked id in each of: a heading, bold, italic,
a link, a bullet, a nested bullet, a numbered list, a quote, a table cell, a
long wrapping paragraph, and a paragraph beside a fenced block and inline code,
draws every one of them as an unmarked reply does, with the top margin and
text colour unchanged, each id bold; the chip row under it holds one chip per
id, and pointing at each chip shows that id's card.

## 2. `bareIds` misses an id at the end of a list line when another list line follows it

**What is wrong.** In both

    - Bullet with F83
    - Plain bullet

    - Bullet with F83
      - Nested bullet

`F83` is not flagged. The "described by a dash" test in `explained()`,
`F83(?:\*\*)?\s*(?:…|\s-\s|…)`, lets its whitespace run over the newline
and any indent, so the next line's `- ` reads as `F83 - <description>`.

**The fix.** Hold the whitespace before a dash description to the same line
(`[ \t]` in place of `\s`), and add both cases above to `detect.test.ts` as ids
that must be flagged. `check-bare-references.sh` in claude-guard-hooks has the
same pattern.

## 3. Mark every reference id in a reply, not only the ones it leaves unexplained

**What is wrong.** `bareIds` in `detect.ts` drops an id from the marks when
the reply explains it, the reply before explains it, it belongs to a group one
explanation follows, the user typed it, or (for a label) it numbers a list in
the same reply. Those ids are drawn as plain text with no card, so a reader
who meets one away from its explanation still has to scroll back for it.

**Why now.** The filter was there because the hook this mod replaced could only
act by waking Claude, so every id it flagged cost a follow-up message. The mod
marks ids inline with a hover card and leaves the reply as written, so marking
an id that is already explained costs one orange word and nothing else.

**The change.**
1. Every id `detect.ts` recognises is marked: F-numbers, answer codes, decision
   ids, requirement ids, letter-number ids, section references, both ends of a
   range and session labels. The tests for what counts as an id stay:
   `COMMON` words (S3, A4, H2 …), the answer-code sentence test, the leading
   zero on requirement ids, code blocks and inline code ignored, Jira keys
   left out.
2. The `explained`, `grouped`, previous-reply, user-typed and numbered-list
   passes no longer decide whether an id is marked. They can still feed its
   note: an id explained in the reply takes its card text from that
   explanation, which saves it from the forked model's prompt.
3. The forked model's prompt, which says the ids were used "without saying
   what they are", is reworded for ids that may have been explained.
4. The file comment at the top of `detect.ts`, the mod's description in
   `register.tsx`, `README.md` and the claude-mods root `README.md` row say
   every id is marked, not only unexplained ones.

**To decide.** Whether an explained id is drawn the same as an unexplained one,
or set apart (for example orange for unexplained, a dimmer colour for
explained), so the mark still shows which ids the reply left bare.

**Depends on item 1.** Every paragraph holding a marked id is redrawn by the
mod and loses its markdown, so marking more ids spreads that fault to more
paragraphs. This change should land with or after item 1's fix.

**Done when.** `detect.test.ts`'s cases for explained ids (described by a
dash, in parentheses after a description, in a table cell, in a group, typed
by the user, numbering a list, explained in the previous reply) expect the id
to be marked, with its note from the explanation where there is one; the cases
for what is not an id (`COMMON` words, a lone answer code outside an answer
sentence, code, Jira keys) still expect no mark; and the tests fail before the
change and pass after it.
