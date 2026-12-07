# related-items — backlog

- **1.** Find out whether `floatColumns` grows with the terminal's width.

Next item number: 2.

---

## 1. Find out whether `floatColumns` grows with the terminal's width

**What is open.** The count floats on the row against the prompt bar, flush
right, because a float from `BesidePrompt` reaches only `floatColumns` in from
the right: 40 of a 105-column terminal. Whether that is a fixed width or a
share of the terminal is not documented.

**The check.** Log `floatColumns` with `viewport.columns` at two terminal
widths. If it grows with the width, a wide terminal could place the count
further left.
