# claude-mods

Claude Code mods: plugins with a hooks module that change what Claude Code
draws and does, installed through `claude plugin`. They share a repo because
they are built, tested and released the same way.

Every package under `packages/` is versioned, released and installed on its
own. A fault in one says nothing about another, so each can be fixed and
shipped without touching the rest.

## Packages

| Package | What it does |
| --- | --- |
| [`id-notes`](packages/id-notes/) | Marks every reference id in a reply in bold, with a row of chips under the reply (orange for ids it left unexplained, dim for ones it explained) whose hover cards say what each one is |
| [`hover-time`](packages/hover-time/) | Shows when each row of the transcript was written (prompts, replies, tool calls with how long they ran, command output), as a dim time on the line above it while the pointer is over it |
| [`related-items`](packages/related-items/) | Draws the items a reply held back as one bordered list with each item's state, counts the open ones above the prompt, and carries the Stay in step output styles that write them |
| [`shell-buttons`](packages/shell-buttons/) | Copy and Run buttons under the shell commands a reply asks you to run: Copy for your own terminal, Run to put it in the prompt as a `!` command |
| [`org-label`](packages/org-label/) | Labels the Claude login a session is signed in to (a label you set, the organisation, the plan or the email domain) at the right end of the prompt's top rule |
| [`notice-log`](packages/notice-log/) | Shows what SessionStart hooks print, which Claude Code hides, as rows at the start of the conversation with a red gutter border; declines Claude Code's upsells |
| [`session-colour`](packages/session-colour/) | Gives each folder one of eight colours, shared by its sessions, on the prompt bar and on status rows under the prompt: folder, branch, model, effort, context, rate limits, GSD position |
<!-- new-package.sh --monorepo adds a row above this line -->

## Drawing in the terminal

Every mod here that draws in the transcript or around the prompt follows the
same layout, so its rows line up with Claude Code's own:

- **Text starts in column 2**, past the two-cell gutter where Claude Code puts
  a reply's `●` or the prompt's mark. That covers headings, labels, counts,
  stamps, command output and any plain text a mod returns as a reply.
- **Text floated right ends two columns in from the right edge**, mirroring
  the gutter on the left: a float's `right` is the gutter's width, not 0.
- **Only bars and borders sit in the gutter**: a border down a list goes in
  columns 0–1, centred on the line between them (`▕▏`), one bar per row (a
  Box draws a border on all four sides or none). Where a site's own space
  starts at the reply's text column, as a code block's does, the row holding
  the bars is pulled two columns left with a negative margin. Never place the
  bars absolutely outside the site: when the block scrolls part way off, the
  terminal moves such a Box onto the screen's top row and it follows the
  scroll.
- **Check placement on screen, scrolling included.** `claude plugin test`
  checks the tree a hook returns, not where the terminal draws it.
- **No padding of the mod's own** above or below a row: spacing comes from
  Claude Code, and a gap that only it can remove is said to be its own.

Check new drawing against these before showing it, not after.

## Install a package

Needs `curl`, `tar` and `jq`. Set `pkg` to a name from the table:

    pkg=<package>
    v=$(curl -fsSL https://raw.githubusercontent.com/lenny1882/claude-mods/versions/versions.txt | awk -v p="$pkg" '$1 == p {print $2}')
    curl -fsSL "https://github.com/lenny1882/claude-mods/releases/download/$pkg-v$v/$pkg.tar.gz" | tar -xz
    cd "$pkg" && ./install.sh

`versions.txt` lists each package's newest stable version. The release workflow
writes a package's line only after that release's tarball is uploaded, so the
lines above never change between versions and always fetch something that
exists. To pin a version instead:

    https://github.com/lenny1882/claude-mods/releases/download/<package>-vX.Y.Z/<package>.tar.gz

Each package's own README has the same lines with its name filled in, and
covers updating and uninstalling.

## Backlog

Ideas for new mods are in [`BACKLOG.md`](BACKLOG.md); each package keeps
its own `BACKLOG.md` for its bugs and changes.

## Tests

    ./test/run-tests.sh

Runs every package's own suite, one section each, and fails if any of them
does.

## Releasing

`/release <package>` in this repo — bump `packages/<package>/VERSION` on
`main`, move `release/<package>-vX.x` onto it, and tag `<package>-vX.Y.Z` there.
The tag is what publishes it. See `.claude/skills/release/SKILL.md`.
