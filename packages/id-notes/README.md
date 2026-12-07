# id-notes

Marks every reference id a reply used without saying what it is, and shows
what each one is when you hover over it.

A reply that says "F6 is still open" or "1b needs your answer" leaves you to
scroll back for what F6 or 1b was, or to ask. id-notes finds those ids after
the reply is written and adds the missing line to each, without changing the
reply or holding it back.

Part of [claude-mods](https://github.com/lenny1882/claude-mods), which holds several packages
that are each versioned, released and installed on their own.

## What you actually see

A moment after a reply finishes, each unexplained id in it turns bold, and a
row of orange chips appears under the reply, one per id. Chips that do not fit
the terminal's width go onto further lines. Hovering a chip shows a card with
the id and one line saying what it is, just above that chip's line and starting
at the left margin. A card is never wider than the terminal; a long line wraps
inside it. The reply keeps its own markdown, margin and text colour.

Ids the reply explains are left alone: an id followed by its description
("F17: the generated-files hook"), one in parentheses after it ("the hook
(F17)"), one in a table next to a cell of words, one in quotes or given as an
example, and one you typed yourself. So are code, Jira keys (HBS-53) and
letter-number words that are not ids (S3, A4, H2).

What counts as an id: an F-number (F6), an answer code (1b), a decision id
(D-18), a requirement id (ASGN-06), a project's letter-number id (C3.7, K9), a
section reference (§8.2a), both ends of a range (D1–D9), and a label noun with
a number ("item 12", "stage 0").

The notes are kept for the last 30 replies, so earlier replies stay marked
while they are on screen.

## Install

Needs `curl`, `tar` and `jq`. From the newest release:

    v=$(curl -fsSL https://raw.githubusercontent.com/lenny1882/claude-mods/versions/versions.txt | awk '$1=="id-notes" {print $2}')
    curl -fsSL "https://github.com/lenny1882/claude-mods/releases/download/id-notes-v$v/id-notes.tar.gz" | tar -xz
    cd id-notes && ./install.sh

These lines never change between versions: `versions.txt` names the newest
stable release, and only once its tarball is uploaded. To pin a version,
download `.../releases/download/id-notes-vX.Y.Z/id-notes.tar.gz` instead.

Or from a clone of the whole repo:

    git clone https://github.com/lenny1882/claude-mods && cd claude-mods/packages/id-notes
    ./install.sh              # install
    ./install.sh --link       # or symlink, so edits in the checkout are live
    ./install.sh --dry-run    # show the settings change, write nothing
    ./install.sh --yes        # no prompts

Re-running the installer is safe and is how you upgrade. It registers this
directory as a plugin marketplace named `id-notes` and installs the plugin
`id-notes@id-notes` at user scope; Claude Code reads the plugin from `plugin/`
here, so nothing is copied into `~/.claude` and `settings.json` is not edited
by hand. If Claude Code is already running, `/reload-plugins` loads it.

## Update

    ./update.sh                  check, ask, upgrade, reinstall
    ./update.sh --check          report what is available and stop
    ./update.sh --pre            follow pre-releases (1.3.0-rc2) from now on
    ./update.sh --stable         go back to stable releases only
    ./update.sh --version 1.2.0  install exactly that release, older or newer

Reads this package's line in `versions.txt`, so releases of the other
packages in the repo are never offered, and pre-releases only once `--pre` has
been run on this install; the update notice follows the same setting. Works
from a downloaded tarball as well as a clone — no git needed.

## Uninstall

    ./uninstall.sh                 uninstall the plugin, remove the marketplace and this directory
    ./uninstall.sh --keep-folder   leave this directory in place
    ./uninstall.sh --yes           no prompts

## How it works

Two hooks in `plugin/hooks/register.tsx`:

- **`turn.complete`** runs after the turn has ended. It reads the session
  transcript for what you typed and for the reply before this one, and passes
  them with the reply to `bareIds` in `plugin/hooks/detect.ts`. When ids come
  back, it asks `$.model.fork` at low effort for one line per id, and stores
  the reply and its notes in `$.state`. Subagent turns are skipped.
- **`ui.render`** on `AssistantMessage` looks up the stored notes for the reply
  block being drawn. `embolden` rewrites each marked id outside code to
  `**id**` and Claude Code draws the block from that text. Under it the hook
  adds one orange chip per marked id, each with a hover group that reveals its
  card. `chipLines` splits the chips into lines that fit `e.viewport.columns`,
  and `cardSize` gives each card a width no wider than that and the height its
  wrapped text needs, so the card sits on the rows just above its chip's line.

An id explained in the reply before this one passes, so a reply can go on
using an id the one before it explained. One explained only in an earlier reply
does not pass.

`detect.ts` is a port of claude-guard-hooks' `check-bare-references.sh`, and
flags the same ids.

The chip row relies on `ui.render` passing a rewritten `text` to Claude
Code's own drawing of a reply block, and on its hover groups. A Claude Code
change to either shows as ids drawn without bold, chips that show no card on
hover, or no marking at all.

## Tests

    ./test/run-tests.sh

Redirects `HOME` and `CLAUDE_DIR` into a temp directory, so your real config is
never touched. `./test/run-tests.sh` at the repo root runs every package's.

## Releasing

`/release id-notes` at the repo root — bump `packages/id-notes/VERSION` on `main`,
move `release/id-notes-vX.x` onto it, tag `id-notes-vX.Y.Z` there. The tag is what
publishes it. The release carries what `PAYLOAD` lists, and nothing else in
this directory.
