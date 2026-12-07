# hover-time — backlog

- **1.** Check the stamp's place on tool rows, folded runs and later reply blocks.

Next item number: 2.

---

## 1. Check the stamp's place on tool rows, folded runs and later reply blocks

**What is open.** The stamp is drawn over a row's own blank top line. On a
prompt and the block that opens a reply that line exists, and the stamp was
seen there. Whether tool rows (`ToolUse`), folded runs (`ToolGroup`) and a
reply's later blocks start with a blank line has not been looked at; where
one does not, the stamp covers the start of its first line while hovered.

**Done when.** Each of those rows has been hovered in a live session, and any
that has no blank top line draws its stamp elsewhere (the end of its first
line), with a test.
