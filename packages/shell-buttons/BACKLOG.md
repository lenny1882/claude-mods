# shell-buttons — backlog

- **2.** Run's cancel path has not been checked in a live session.

Next item number: 3.

---

## 2. Run's cancel path has not been checked in a live session

**What is open.** Pressing `▶` and then typing `!` was checked live: the
command went in once and Enter ran it. Pressing `▶` and then another key
(the `Run cancelled` toast, and nothing inserted on a later `!`) is covered
only by `buttons.test.tsx`.

**Done when.** In a session with the mod installed, `▶` then `x` shows the
`Run cancelled` toast, and a `!` typed after it leaves the prompt empty.
