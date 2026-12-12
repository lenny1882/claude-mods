# notice-log

Shows you what SessionStart hooks print, which Claude Code hides, as rows at
the start of the conversation with a red border in the gutter. Stops Claude
Code's upsells from showing.

A SessionStart hook's stdout and `additionalContext` go into the model's
context and show only in the ctrl+o transcript; its stderr is not shown at
all. GSD announces that its `/gsd:` prefix is now `/bm:`, and that its plugin
cache is out of date, that way, so neither notice is ever seen.

Part of [claude-mods](https://github.com/lenny1882/claude-mods), which holds several packages
that are each versioned, released and installed on their own.

## What you actually see

- **At the start of the conversation**, one row per notice a SessionStart hook
  printed: its text from column 2, a thin red line beside it in the gutter.
  Each row is added as its hook finishes, so it shows before your first
  prompt. The model never reads them.
- **A notice is shown once.** Two copies of one plugin (GSD's `gsd` and `bm`)
  print the same text, and a resumed session does not show the notices again.
- **Upsells** (Claude Code suggesting a feature or a model to try) do not show.

Only SessionStart output is shown. Every other hook output in a session is
written for the model (a prompt's context, such as related-items' list of open
items), and the rest is shown already: toasts, notifications, a hook's system
message, a blocking hook's reason, the footer's report of an MCP server that
failed.

## Install

Needs `curl`, `tar` and `jq`. From the newest release:

    v=$(curl -fsSL https://raw.githubusercontent.com/lenny1882/claude-mods/versions/versions.txt | awk '$1=="notice-log" {print $2}')
    curl -fsSL "https://github.com/lenny1882/claude-mods/releases/download/notice-log-v$v/notice-log.tar.gz" | tar -xz
    cd notice-log && ./install.sh

These lines never change between versions: `versions.txt` names the newest
stable release, and only once its tarball is uploaded. To pin a version,
download `.../releases/download/notice-log-vX.Y.Z/notice-log.tar.gz` instead.

Or from a clone of the whole repo:

    git clone https://github.com/lenny1882/claude-mods && cd claude-mods/packages/notice-log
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

- **As each hook finishes.** Claude Code hands each SessionStart hook's row
  to `session.append` (door `hook-context`, origin `{ kind: 'hook', event:
  'SessionStart' }`) as the text the model reads:
  `<system-reminder>SessionStart:startup hook success: <stdout></system-reminder>`,
  or `SessionStart hook additional context: ` for `additionalContext`. The mod
  takes off the tags and that prefix and adds the rest as a row. That text is
  Claude Code's rendering, not a documented field: if a version changes it,
  the notices come only from the transcript read below.
- **The transcript file.** Claude Code writes none until the first prompt,
  sometimes not until after its UserPromptSubmit hooks. At `session.start`,
  and at each prompt until they are there, the mod reads the session's
  transcript (`$.session.info().transcriptPath`) for the SessionStart rows:
  `hook_success` (`stdout`, unless it is the hook protocol's JSON, whose
  `additionalContext` comes as a row of its own, and `stderr`) and
  `hook_additional_context`. This adds what the model's text leaves out, such
  as a hook's `stderr`, at the first prompt that finds the file. These row
  types are Claude Code's transcript format, not a documented API: if a
  version renames one, its notices stop being shown from there.
- **The rows.** Each notice is added with `$.session.append` as a `system` row
  named `notice-log.notice`, which the model never reads, its text's key in
  `data`. Keys already added, and those in a resumed session's transcript, are
  skipped, so a reload or a resume adds nothing twice.
- **The drawing.** The terminal raises `ui.render` at
  `{ plugin: 'notice-log', component: 'notice' }` for each row. The mod draws
  the text from column 2 and one red `▕▏` per row of it in the gutter, the row
  count worked out from each line's length and the width left between the
  two gutters.
- **`ui.offer` with kind `upsell`** is answered `{ isShown: false }`. Claude
  Code keeps that answer per offer until plugins change.

## Tests

    ./test/run-tests.sh

Redirects `HOME` and `CLAUDE_DIR` into a temp directory, so your real config is
never touched. `./test/run-tests.sh` at the repo root runs every package's.

## Releasing

`/release notice-log` at the repo root — bump `packages/notice-log/VERSION` on `main`,
move `release/notice-log-vX.x` onto it, tag `notice-log-vX.Y.Z` there. The tag is what
publishes it. The release carries what `PAYLOAD` lists, and nothing else in
this directory.
