# hover-time

Shows when each prompt and reply in a Claude Code session was sent, while the
pointer is over it.

The transcript shows no times. In a long session, "how long ago did I ask
that" or "was this reply before or after the deploy" means scrolling for
clues or asking. hover-time answers it without adding anything to the
transcript you see the rest of the time.

Part of [claude-mods](https://github.com/lenny1882/claude-mods), which holds several packages
that are each versioned, released and installed on their own.

## What you actually see

Hover over any row of the transcript and its date and time appear on the
blank line above it, where the row's text starts: `₂₀₂₆₋₁₂₋₀₇ ₁₄.₀₂`, in local
time, in the theme's grey and in subscript characters. The terminal draws every
character at one size, so subscript, which most fonts draw shorter and lower
in the cell, is what makes it look smaller. Move the pointer away and it
goes. Every row is covered:

- your prompts and other user-side messages (task notifications included);
- every block of a reply, summaries of the text before a tool call included;
- tool calls, with how long each ran once it has ended: `₂₀₂₆₋₁₂₋₀₇ ₁₄.₀₂ · ₃.₄ₛ`;
- a folded run of tool calls ("Read 3 files"), at its first call's time;
- slash-command output, at the time it printed, on the line above its
  `/command` echo, since the output itself opens on its text;
- the startup notices under the logo, at the time the session started.

Rows from a resumed session (`--resume`) take their times from the transcript
file, except slash-command output, which the transcript does not tie to its
row; those rows get no time rather than a wrong one. Only the CLI is covered;
nothing is drawn in the desktop app, VS Code or the mobile apps.

## Install

Needs `curl`, `tar` and `jq`. From the newest release:

    v=$(curl -fsSL https://raw.githubusercontent.com/lenny1882/claude-mods/versions/versions.txt | awk '$1=="hover-time" {print $2}')
    curl -fsSL "https://github.com/lenny1882/claude-mods/releases/download/hover-time-v$v/hover-time.tar.gz" | tar -xz
    cd hover-time && ./install.sh

These lines never change between versions: `versions.txt` names the newest
stable release, and only once its tarball is uploaded. To pin a version,
download `.../releases/download/hover-time-vX.Y.Z/hover-time.tar.gz` instead.

Or from a clone of the whole repo:

    git clone https://github.com/lenny1882/claude-mods && cd claude-mods/packages/hover-time
    ./install.sh              # install
    ./install.sh --link       # or symlink, so edits in the checkout are live
    ./install.sh --dry-run    # show the settings change, write nothing
    ./install.sh --yes        # no prompts

Re-running the installer is safe and is how you upgrade. It merges into
`settings.json` rather than replacing it, backs the file up first, and only ever
touches its own entries. If Claude Code is already running, `/hooks` forces a
settings reload.

## Update

    ./update.sh                  check, ask, upgrade, reinstall
    ./update.sh --check          report what is available and stop
    ./update.sh --pre            follow pre-releases (1.3.0-rc2) from now on
    ./update.sh --stable         go back to stable releases only
    ./update.sh --version 1.2.0  install exactly that release, older or newer
    ./update.sh --version 1.2.0 --reinstall
                                 install it again although 1.2.0 is installed,
                                 for a release tag deleted and pushed again

Reads this package's line in `versions.txt`, so releases of the other
packages in the repo are never offered, and pre-releases only once `--pre` has
been run on this install; the update notice follows the same setting. Works
from a downloaded tarball as well as a clone — no git needed.

## Uninstall

    ./uninstall.sh                 ask before editing settings.json
    ./uninstall.sh --keep-settings leave settings.json alone
    ./uninstall.sh --keep-state    keep the package's state for a later reinstall

## How it works

One hooks module, `plugin/hooks/register.tsx`:

- **`session.append`** records the time each prompt and reply row is stored,
  by the row's uuid, and **`tool.call`** the time each call starts and ends,
  by its `tool_use_id`, in `$.state` (the last 1000 of each). A failure in
  either passes the row or call on untouched.
- **`session.start`** records when the session started, once: a reload runs
  it again and keeps the first time. The startup notices take that time.
- **`ui.render`** on `UserMessage`, `AssistantMessage`, `ToolUse`, `ToolGroup`,
  `CommandOutput` and `InfoNotice` lets Claude Code draw the row
  (`await next(e)`), wraps it in a Box keyed by the row's component and id, and
  adds the time as a Box drawn `position: "absolute"`, `top: 0`, `left: 2`,
  `display: "none"` with `hover: { display: "flex" }`. The keyed Box makes the
  row a hover scope. The stamp sits over the row's own blank top line, inside
  the row's site, because a site cuts off what is drawn above it; `left: 2`
  puts it past the bullet's or prompt mark's gutter.
- A row with no recorded time (one loaded by `--resume`, or older than the last
  1000) takes it from the transcript file, read with `$.fs.read` at most once
  every 2 seconds: each row's `timestamp` under its `uuid`, a reply's API
  `message.id` and the id of each `tool_use` block in it; a call's end is the
  time of the row holding its `tool_result`. The row's render id is looked up
  as both, since the API calls it "the message id" without saying which.
- Slash-command output is in the transcript under no id its row is drawn
  with, so it takes the time it is first drawn. Rows first drawn within
  5 seconds of the mod loading (a resume, a reload) are taken as old and get
  no time.

It relies on hover groups, which `id-notes` also uses. If a Claude Code update
changes them, the symptom is no stamp on hover; the rows themselves are still
drawn by Claude Code. The stamp's place assumes a prompt or reply row starts
with a blank line; on a row without one, the time is drawn over the start of
its first line while hovered.

## Tests

    ./test/run-tests.sh

Redirects `HOME` and `CLAUDE_DIR` into a temp directory, so your real config is
never touched. `./test/run-tests.sh` at the repo root runs every package's.

## Releasing

`/release hover-time` at the repo root — bump `packages/hover-time/VERSION` on `main`,
move `release/hover-time-vX.x` onto it, tag `hover-time-vX.Y.Z` there. The tag is what
publishes it. The release carries what `PAYLOAD` lists, and nothing else in
this directory.
