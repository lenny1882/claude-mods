# notice-log — backlog

- **2.** A warning row as the context nears auto-compaction.

Next item number: 3.

---

## 2. A warning row as the context nears auto-compaction

**What is open.** Nothing in the session says auto-compaction is close. The
session-colour status row colours the context figure at 60% and 85% of the
whole context window, not of the point where auto-compaction runs, and Claude
never sees it. Auto-compaction then replaces the conversation with a summary,
and detail the summary leaves out is lost.

**What it does.** After each reply, the mod compares the context tokens from
`$.session.usage()` with `autoCompactThreshold`, and does nothing when
`isAutoCompactEnabled` is false. The first time the context passes 80% of the
threshold, and again at 95%, it appends one row with `$.session.append`, drawn
like the other notice-log rows with the red border. The row is visible to the
person and read by Claude, so Claude can write a handoff before the
compaction. `session.compact` clears the bands passed, so the warnings come
again in the next stretch of the session.

**Done when.** A plugin test drives the usage past 80% and 95% of the
threshold and finds one row at each, none below 80%, none with
auto-compaction off, and the rows again after `session.compact`. The README
describes the warning.
