# shell-buttons

Puts Copy and Run buttons under the code blocks a reply gives you to copy or
run.

A reply often gives you a command to run (`cd … && git push …`, `! git push …`)
or text to paste into a file or another session, in a code block. Using it
means selecting it by hand (the terminal's selection runs past the block or
catches the fence), pasting it, and for a command to run here typing it into
the prompt.

Part of [claude-mods](https://github.com/lenny1882/claude-mods), which holds several packages
that are each versioned, released and installed on their own.

## What you actually see

A block with buttons has a thin cyan line in the reply's gutter, under its
`●`, beside every row of its code and the row of cyan buttons, drawn as
glyphs, under it. The code itself is drawn by Claude Code's own highlighter, so a block tagged with a
language keeps its colours; an untagged block is plain, as Claude Code draws
it. The code stays between the two-cell gutters at each side; long lines wrap
there, and the line beside them runs the full height.

- **Copy** (`⧉`, two overlapping squares) puts the block on the clipboard: a
  command without a leading `! ` or `$ `, ready for your own terminal; any
  other block whole.
- **Run** (`▶`), under commands only, gets the command into the prompt in
  bash mode. A mod cannot switch the prompt to bash mode (only a typed `!`
  does, and a filled `!cmd` goes to Claude as text), so Run holds the command
  and a toast in the top right says `Type ! to run`. Type `!` and the command
  goes in after it, as one line where the block continues lines with a
  trailing `\`; press Enter to run it in Claude Code's own `!` shell, outside
  the sandbox, as your user. Any other key cancels, with a `Run cancelled`
  toast. A held command is ignored after 60 seconds. Toasts are plain text:
  none takes a colour.

Which blocks:

- **Copy** goes under every untagged block, every shell block (`bash`, `sh`,
  `shell`, `zsh`, `console`) and every `markdown` block. A block tagged with
  any other language (`python`, `json`, …) is code to read and is left alone.
  A Claude Code slash command (`/plugin …`) gets Copy but no Run: it is typed
  at the prompt, not run in bash.
- **An untagged block that is not a command** is recognised as text to copy
  (a message for another session, lines for a file or a setting) or text to
  read (a banner such as `GSD ► RESEARCH DECISION`, output, a listing, a
  mock-up). A small model reads the block with the line before it in the
  reply. Text to copy gets Copy. Text to read is not code, so it is drawn as
  its own lines, exactly as written, with no code-block styling and no button;
  the stored reply and `/copy` keep the fence. When the model gives no answer,
  the block gets Copy. The answer takes about a second (median 0.9 s, at most
  about 2 s), and the rest of the reply waits for it; a block drawn again is
  not asked about again. Each answer counts in the session's cost, as any
  model call a mod makes does.
- **Run** goes under the commands among them: a shell block, or an untagged
  block whose first line starts with `!` or `$`, a command word (`cd`, `git`,
  `ssh`, `mkdir`, …), a `NAME=value` assignment, a path to a program, a `{ … }`
  or `( … )` group around a command, or a lower-case program name followed by
  an option. Run cannot tell which machine a command is for: one meant for
  another terminal gets Run too.
- **A fence inside a list item**, such as a command under a numbered step,
  is lifted out of the list to the top level, unindented, and gets its
  buttons like any other block. The list's numbering carries on after it.
- **Inline code** in a sentence gets nothing.

The buttons are clicked. The terminal passes a click to a button in the
transcript only in its fullscreen layout; on the main screen they show but
cannot be pressed.

## Install

Needs `curl`, `tar` and `jq`. From the newest release:

    v=$(curl -fsSL https://raw.githubusercontent.com/lenny1882/claude-mods/versions/versions.txt | awk '$1=="shell-buttons" {print $2}')
    curl -fsSL "https://github.com/lenny1882/claude-mods/releases/download/shell-buttons-v$v/shell-buttons.tar.gz" | tar -xz
    cd shell-buttons && ./install.sh

These lines never change between versions: `versions.txt` names the newest
stable release, and only once its tarball is uploaded. To pin a version,
download `.../releases/download/shell-buttons-vX.Y.Z/shell-buttons.tar.gz` instead.

Or from a clone of the whole repo:

    git clone https://github.com/lenny1882/claude-mods && cd claude-mods/packages/shell-buttons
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

Four hooks in `plugin/hooks/register.tsx`:

- **`ui.render` on `AssistantMessage`** lifts each fence that sits inside a
  list item to the top level, unindented, with a blank line before and after,
  and passes the rewritten text on. Claude Code raises `CodeBlock` only for
  top-level fences, so a command given under a numbered step would otherwise
  get no buttons. It also keeps the last non-blank line before each fence,
  keyed by the fence's content, for the classifier below; Claude Code draws a
  finished reply through this hook before it asks about the reply's fences.
  The stored reply is unchanged.
- **`ui.render` on `CodeBlock`** (raised on the terminal only), once a fence
  has closed and has something to copy: draws the source with `Code` (the
  engine's highlighter, with the fence's language) and a row of plain
  `Button`s under it, beside a column of cyan `▕▏` bars, one per row of code
  plus one for the buttons. A Box draws a border on all four sides or none, so
  the left line is that column. The block's own space starts at the reply's
  text column, so the row holding the bars is pulled two cells left by a
  negative margin, putting them in the gutter; a Box placed absolutely outside
  the block would follow the scroll instead. The code gets the terminal's
  width less both gutters, and the bar count is worked out from each line's
  length at that width, wrapping at spaces and mid-word for a word wider than
  the row. Copy calls `$.ui.copy`; Run joins `\`-continued lines, holds the
  command in a module variable and toasts. An untagged block that is neither
  a command nor a slash command is first put to `$.model.classify` (the
  engine's small fast model) with the line before it and the labels `to-copy`
  and `to-read`; `to-read` draws the block as one plain `Text` of its lines,
  and any other answer, or a failed request, draws it with Copy. Answers are
  kept by content in a module variable, cleared past 500 entries. Other blocks
  go to Claude Code unchanged.
- **`ui.render` on `PromptHint`** reads the hint line under the prompt. Its
  wording changes in bash mode, the only sign of it a mod can see; when it
  changes to one naming bash or shell while a command is held, the hook
  inserts the bare command with `$.prompt.fill` (`mode: "insert"`, which keeps
  bash mode) and lets it go.
- **`prompt.edit`** fires for every key except a `!` into an empty prompt, so
  it cancels a held command.

A draw hook may not write the mod's state, which is why the held command is a
module variable rather than `$.state`.

Run depends on the hint line's wording changing in bash mode. If a Claude
Code update changes that wording so it no longer names bash or shell, the
symptom is a `!` that leaves the prompt empty: the command is never
inserted.

## Tests

    ./test/run-tests.sh

Redirects `HOME` and `CLAUDE_DIR` into a temp directory, so your real config is
never touched. `./test/run-tests.sh` at the repo root runs every package's.

## Releasing

`/release shell-buttons` at the repo root — bump `packages/shell-buttons/VERSION` on `main`,
move `release/shell-buttons-vX.x` onto it, tag `shell-buttons-vX.Y.Z` there. The tag is what
publishes it. The release carries what `PAYLOAD` lists, and nothing else in
this directory.
