# shell-buttons — backlog

- **3.** First release, as 1.0.0-rc2.
- **4.** Tell Claude to put a command to run in a fenced shell block.

Next item number: 6.

---

## 3. First release, as 1.0.0-rc2

**What is open.** The package has never been released: there is no
`shell-buttons-v*` tag, so it cannot be installed from a release tarball. Its mod
tests pass on the current code. It goes out as a pre-release, which an
install only takes with `./update.sh --pre`.

**Done when.** `/release shell-buttons` has tagged `shell-buttons-v1.0.0-rc2` on
`release/shell-buttons-v1.x` and the release workflow has uploaded `shell-buttons.tar.gz`.

## 4. Tell Claude to put a command to run in a fenced shell block

**What is open.** The buttons are drawn only under a fenced block. A reply
that gives a command as inline code in a sentence gets none, and nothing in
the mod asks Claude to fence its commands; only a rule in the person's own
CLAUDE.md does.

**The change.** A `prompt.compose` hook adds a short section to the system
prompt: a command the person is to run goes in a fenced `bash` block, a `!`
command with its `!` inside the fence. With a test that the section is added
once.
