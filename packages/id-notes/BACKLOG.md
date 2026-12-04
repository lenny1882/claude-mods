# id-notes — backlog

- **1.** The `AssistantMessage` redraw loses the reply's markdown, top margin and text colour.
- **2.** `bareIds` misses an id at the end of a list line when another list line follows it.

Next item number: 3.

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

**The fix.** Let Claude Code draw the block (`await next(e)`, or `next` with
the text rewritten), keeping its margin, colour and markdown, and carry the
notes beside it. Three ways, one to be chosen:

1. Ids rewritten to `**id**` in the text Claude Code draws; under the block, one
   dim line per id, `<id>: <what it is>`. No hover; one row per id.
2. Ids rewritten to `**id**`; under the block, one row of orange id chips, each
   revealing its card on hover.
3. The word-by-word drawing kept for paragraphs that hold no markdown, with the
   top margin put back; a heading, list, quote or table holding an id gets
   `**id**` only.

**Done when.** A reply holding a marked id in each of: a heading, bold, italic,
a link, a bullet, a nested bullet, a numbered list, a quote, a table cell, a
long wrapping paragraph, and a paragraph beside a fenced block and inline code,
draws every one of them as an unmarked reply does, with the top margin and
text colour unchanged, and shows each id's note in the chosen way.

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
