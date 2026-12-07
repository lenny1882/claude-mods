# shell-buttons

Puts Copy and Run buttons under the shell commands a reply asks you to run.

A reply often ends with a command to run, such as `! git push …` in a code
block. Using it means selecting it by hand (the terminal's selection runs past
the block or catches the fence), pasting it, and for a `!` command typing it
into the prompt.

Part of [claude-mods](https://github.com/lenny1882/claude-mods), which holds several packages
that are each versioned, released and installed on their own.

## What you actually see

Every shell code block in a reply is drawn in cyan, in line with the reply's
text, with two cyan buttons drawn as glyphs under it. The block loses Claude
Code's syntax highlighting: Claude Code hands a mod its drawing of a code block
sealed, so the mod draws the block's source itself. Other code keeps its
highlighting.

- **Copy** (`⧉`, two overlapping squares) puts the command on the clipboard without a leading `! ` or `$ `,
  ready to paste into your own terminal.
- **Run** (`▶`) gets the command into the prompt in bash mode. A mod cannot
  switch the prompt to bash mode (only a typed `!` does, and a filled `!cmd`
  goes to Claude as text), so Run holds the command and a toast in the top
  right says `Type ! to run`. Type `!` and the command goes in after it, as
  one line where the block continues lines with a trailing `\`;
  press Enter to run it in Claude Code's own `!` shell, outside the sandbox,
  as your user. Any other key cancels, with a `Run cancelled` toast. A held
  command is ignored after 60 seconds. Toasts are plain text: none takes a
  colour.

A shell block is one marked `bash`, `sh`, `shell`, `zsh` or `console`, or an
unmarked block whose first line starts with `! `. Other code is left alone.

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

- **`ui.render` on `CodeBlock`** (raised on the terminal only), once a fence
  has closed: draws a shell block's source as cyan `Text` in column 2 (Claude
  Code's own drawing, from `next(e)`, is a sealed `{ type: "engine" }` node a
  mod cannot recolour) and adds a row of two plain `Button`s under it, the
  glyphs in column 2. Copy calls `$.ui.copy`; Run joins `\`-continued lines,
  holds the command in a module variable and toasts. Other blocks go to
  Claude Code unchanged.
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
