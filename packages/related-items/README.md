# related-items

Draws the items a reply held back as one list, keeps track of which are still
open across the session, and counts them above the prompt.

The `Stay in step` output styles end a reply with the things it held back, one
line each (`⎸   F21. The thing`), so they can be picked by number. Without this
mod nothing keeps track of them: an item offered an hour ago is gone unless
you scroll for it, nothing says which were taken up, and the same item comes
back under a new number and is counted twice.

Part of [claude-mods](https://github.com/lenny1882/claude-mods), which holds several packages
that are each versioned, released and installed on their own.

## What you actually see

- **Under a reply**, its items are drawn as one list with a single thin violet
  left border down all of its lines, centred in the reply's gutter under its
  bullet, each
  item's `F21.` label in the same bold violet, in line with the reply's text. Each item shows its state, live: open; picked (`✓`); dropped (struck
  through). An item folded into an older one shows `= F21`.
- **Against the prompt bar**, a bold violet `Related items: 4` while any are
  open, and nothing when none are. In the fullscreen layout it sits on the row
  directly above the bar, at the right, two columns in from the edge, as the
  text starts two columns in on the left: a float from beside the prompt, which
  reaches only part of the way in from the right, so it cannot sit on the left.
  On the main screen it is in the band above the prompt instead, in line with
  the text, with Claude Code's blank row under it.
- **A picked or dropped line** shows its mark (`✓`, `✗`) in the label column,
  where the labels' `F` sits.
- **`/items`** lists the open items in full, drawn like a reply's list, with the
  same border and labels and nothing else.
- **`/items done F21 F22`** marks items picked and **`/items drop F21`** marks
  them dropped, for items no reply closed: a session from before the styles
  wrote `Picked` lines, say. The `F` is optional.
- **The output styles** `related-items:Stay in step` and
  `related-items:Stay in step (concise)` ship with the mod; pick one with
  `/output-style`. They write the items, plus a `⎸ Picked: F21 F24` line for
  items a reply acted on and a `⎸ Dropped: F26 — why` line for one that no
  longer applies.

An item leaves the open list when it is picked (named in a message that asks
for it to be done, and acted on) or dropped; one only asked about stays open.
With each prompt Claude is told which of the items the last reply offered are
still open, so it re-offers one under its old number; a re-offer under a new
number whose text mostly matches an open item is folded into it anyway. An
item a reply does not offer again is not passed on to the next prompt, as the
styles' own lists let an item lapse; it stays open in the band and in
`/items`.

Only the CLI is covered. The model still sees the raw lines (ctrl+o shows
them); they are removed only where the reply is drawn.

## Install

Needs `curl`, `tar` and `jq`. From the newest release:

    v=$(curl -fsSL https://raw.githubusercontent.com/lenny1882/claude-mods/versions/versions.txt | awk '$1=="related-items" {print $2}')
    curl -fsSL "https://github.com/lenny1882/claude-mods/releases/download/related-items-v$v/related-items.tar.gz" | tar -xz
    cd related-items && ./install.sh

These lines never change between versions: `versions.txt` names the newest
stable release, and only once its tarball is uploaded. To pin a version,
download `.../releases/download/related-items-vX.Y.Z/related-items.tar.gz` instead.

Or from a clone of the whole repo:

    git clone https://github.com/lenny1882/claude-mods && cd claude-mods/packages/related-items
    ./install.sh              # install
    ./install.sh --link       # or symlink, so edits in the checkout are live
    ./install.sh --dry-run    # show the settings change, write nothing
    ./install.sh --yes        # no prompts

Re-running the installer is safe and is how you upgrade. It merges into
`settings.json` rather than replacing it, backs the file up first, and only ever
touches its own entries. If Claude Code is already running, `/hooks` forces a
settings reload.

The installer, and `update.sh` through it, manages `outputStyle`:

- unset: set to `related-items:Stay in step (concise)`
- `Stay in step` or `Stay in step (concise)`: rewritten to
  `related-items:Stay in step` or `related-items:Stay in step (concise)`, the
  names Claude Code gives a plugin's styles; the bare names load nothing
- any other style: left alone

`--dry-run` shows that change. `uninstall.sh` removes `outputStyle` only when
it names one of the two `related-items:` styles.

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

One hooks module, `plugin/hooks/register.tsx`, and the two styles in
`plugin/output-styles/`:

- **`turn.complete`** parses the finished reply (`parse`) and applies its
  items, picked and dropped lines to the session's items in `$.state`
  (`apply`). A new item whose words mostly match an open one (`likeness`,
  shared words over all words, at least 0.6) is folded into it.
- **`session.start`** registers `/items`. When no items are kept (a resumed
  session, or the mod installed or loaded mid-session) the items are rebuilt
  from the replies in the transcript file (`fromTranscript`), once a session.
  A mod loaded mid-session never hears `session.start`, so the same check runs
  on the first prompt, command or finished turn; a failed rebuild only means
  the items start from the next reply.
- **`classic.UserPromptSubmit`** adds the open list to each prompt as
  `additionalContext`: the items the last reply offered that are still open
  (`openList`), from the numbers `turn.complete` keeps for every answer. Not a `prompt.compose` section: a changed section is
  not sent while a thread's recorded prompt stands, so it would go stale. A
  failure passes the prompt on untouched.
- **`ui.render`** on `AssistantMessage` passes Claude Code the reply's text
  without the lines (`strip`) and draws the list under it. A Box has no
  one-sided border, so the border is a column of `▕▏` (a right-eighth block
  then a left-eighth block, meeting on the line between the two gutter cells),
  one per row, and
  each row is kept to one line (`truncate-end`) so the column always matches.
  On `BesidePrompt` it draws the count as a width-0 cell holding a Box drawn
  `position: "absolute"`, `anchor: "above"`, `bottom: -1`, `right: 0`; on
  `AbovePrompt`, only when the viewport says the layout is not fullscreen.

The lines stay in the stored reply on purpose: the model must keep seeing the
numbers it used, or it reuses them.

If a Claude Code update changes how `AssistantMessage` passes a rewritten
`text` on, the symptom is the raw `⎸` lines showing again under each reply.

## Tests

    ./test/run-tests.sh

Redirects `HOME` and `CLAUDE_DIR` into a temp directory, so your real config is
never touched. `./test/run-tests.sh` at the repo root runs every package's.

## Releasing

`/release related-items` at the repo root — bump `packages/related-items/VERSION` on `main`,
move `release/related-items-vX.x` onto it, tag `related-items-vX.Y.Z` there. The tag is what
publishes it. The release carries what `PAYLOAD` lists, and nothing else in
this directory.
