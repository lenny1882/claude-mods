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
<!-- new-package.sh --monorepo adds a row above this line -->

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
