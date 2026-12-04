# id-notes — backlog

- **2.** `bareIds` misses an id at the end of a list line when another list line follows it.
- **3.** Mark every reference id in a reply, not only the ones it leaves unexplained.

Next item number: 4.

---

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
the same reply. Those ids get no bold and no chip, so a reader
who meets one away from its explanation still has to scroll back for it.

**Why now.** The filter was there because the hook this mod replaced could only
act by waking Claude, so every id it flagged cost a follow-up message. The mod
marks ids in bold with a chip and hover card under the reply and leaves the
reply's wording as written, so marking an id that is already explained costs
one bold word and one chip and nothing else.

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
or set apart (for example an orange chip for unexplained, a dim chip for
explained), so the mark still shows which ids the reply left bare.

**Done when.** `detect.test.ts`'s cases for explained ids (described by a
dash, in parentheses after a description, in a table cell, in a group, typed
by the user, numbering a list, explained in the previous reply) expect the id
to be marked, with its note from the explanation where there is one; the cases
for what is not an id (`COMMON` words, a lone answer code outside an answer
sentence, code, Jira keys) still expect no mark; and the tests fail before the
change and pass after it.
