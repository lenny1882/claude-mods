# session-colour

Gives each folder Claude Code runs in one of eight colours, shared by every
session in that folder, on the prompt bar and on two or three status rows
under the prompt.

With several sessions open across folders, nothing tells them apart at a
glance: every prompt bar and status line looks the same. One colour per folder
does, and the status rows carry what is worth seeing without asking for it.

Part of [claude-mods](https://github.com/lenny1882/claude-mods), which holds several packages
that are each versioned, released and installed on their own.

## What you actually see

- **The prompt bar** in the folder's colour, one of Claude Code's eight
  `/color` names. The first session in a folder takes a colour no other folder
  holds; later sessions in the same folder join it; the colour is released when
  the folder's last session ends. With all eight held by other folders the bar
  keeps Claude Code's default. The mod runs `/color` itself at session start,
  so a `/color` line shows in the conversation when it changes the bar.
- **After `/clear`, `/resume`, `/branch` or `/rewind`** the bar is in the
  colour again as soon as the command returns, before the next prompt. A
  `/clear` keeps the folder's colour: it ends the conversation, not the
  session.
- **Status rows under the prompt:**

      ROW 1  folder ▶  branch                ◀ ⛁ context ◀ ▣ model  ◔ effort
      ROW 2  GSD milestone · phase · plan     ◀ ◷ 5h% / ↑rate reset ◀ ▦ 7d% reset
      ROW 3              session-colour ↑ v1.2.0     (only when an update waits)

  The folder block is in the folder's colour; the right-hand blocks open with
  a left-facing arrow in their own colour. Context and the five-hour window
  turn amber from 60% and red from 85%. The weekly block's colour follows the
  percentage expected at its reset, at the rate the window has been used so
  far: green under 50%, dark yellow to 75%, dark orange to 90%, red from 90%.
  The climb rate per hour (`↑3%`) shows once the five-hour figure has ten
  minutes of samples and is rising. Reset times are dimmed, and read `HH:MM`
  today, `HH:MM Thu` within six days, `HH:MM 18/12` beyond. Effort shows from
  the session's first request. Narrow terminals drop the reset times, then the
  rate, then the model, then cut the branch or GSD text.
- **Clickable icons.** A click on the context icon runs `/autocompact`, on the
  model icon `/model`, on the effort icon `/effort`, in that session. Linux
  with xdg-utils only: the icons are links to `sessioncolour://`, a scheme the
  install registers with `xdg-mime`; without it the icons show and do nothing.
  The terminal draws its own underline under each link.
- The rows need a Nerd Font for the arrows, the branch glyph and the icons.

## Install

Needs `curl`, `tar` and `jq`. From the newest release:

    v=$(curl -fsSL https://raw.githubusercontent.com/lenny1882/claude-mods/versions/versions.txt | awk '$1=="session-colour" {print $2}')
    curl -fsSL "https://github.com/lenny1882/claude-mods/releases/download/session-colour-v$v/session-colour.tar.gz" | tar -xz
    cd session-colour && ./install.sh

These lines never change between versions: `versions.txt` names the newest
stable release, and only once its tarball is uploaded. To pin a version,
download `.../releases/download/session-colour-vX.Y.Z/session-colour.tar.gz` instead.

Or from a clone of the whole repo:

    git clone https://github.com/lenny1882/claude-mods && cd claude-mods/packages/session-colour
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

- **Colours.** The registry is the mod's `$.store` (`<config dir>/plugins/store/`),
  so each login with its own `CLAUDE_CONFIG_DIR` has its own colours. Claims
  are written with `{ ifVersion }` and retried on a lost race. A session's pid
  comes from Claude Code's `<config dir>/sessions/<pid>.json`, an undocumented
  file; a claim whose pid `kill -0` no longer finds is dropped, so a crashed
  session does not hold its colour. A resumed session takes the colour its
  transcript restores the bar to, when no other folder holds it. A `/clear`
  goes on under a new session id with no `session.start`: `session.end` with
  reason `clear` keeps the claim, and the `session.load` hook moves it to the
  new id with its pid.
- **The bar.** `$.command.run({ command: 'color' })`, because the terminal
  draws no `$.theme`, which is also why only the eight `/color` names reach it.
  The colour last set is kept in the session's `$.state`, so a reload of the
  mod does not run `/color` again. A session swap puts the bar back on
  Claude Code's default after the `session.load` hook has run, so that hook
  only queues the colour. A `command.run` hook runs the queued `/color` once
  `/clear`, `/resume`, `/branch` or `/rewind` returns. A swap that no typed
  command made gets its colour when the next turn ends, and so does a
  `/color` that failed, which the mod writes to the debug log.
- **The rows.** A `ui.render` hook on the `StatusLine` site, asked with or
  without a `statusLine` setting. Each row is built as SGR-styled text, with
  an OSC 8 link around each icon, then drawn as `Text` runs (a `Link` around
  each icon's) in a `Box`, the right group pushed to the edge by the layout. Fields: `$.session.root()`,
  `model()` (the id named as `Opus 5.5`), `usage()` for context and the
  rate-limit windows, effort from `turn.step` on the main loop, the branch from
  `git rev-parse`, the GSD position from the nearest `.planning/STATE.md`, and
  the update row from the daily release check's state files. The five-hour
  samples are kept in `$.state`; the shell build's for the same session
  (`~/.claude/statusline-state/<session id>.5h`) are merged in once.
- **Icon clicks.** The status line draws Box, Text and Link only, so a click
  cannot reach the mod directly. Each icon is an OSC 8 link to
  `sessioncolour://<command>?s=<session id>`; the system hands it to
  `lib/click-handler.sh`, registered by `post_install` in `manifest.sh` (a
  `.desktop` file in `~/.local/share/applications` and the
  `x-scheme-handler/sessioncolour` default), which appends the URL to
  `~/.local/state/session-colour/clicks`. Each session reads that file every
  400 ms while it grows and runs the command of a click naming it. Uninstall
  removes the `.desktop` file and the default.
- **Not carried over** from the shell build: the `✻` extended-thinking marker
  (no reader in the mod API) and the `RC` badge. The shell build itself, its
  hooks, `statusLine` setting and registry, is not removed by this package.

## Tests

    ./test/run-tests.sh

Redirects `HOME` and `CLAUDE_DIR` into a temp directory, so your real config is
never touched. `./test/run-tests.sh` at the repo root runs every package's.

## Releasing

`/release session-colour` at the repo root — bump `packages/session-colour/VERSION` on `main`,
move `release/session-colour-vX.x` onto it, tag `session-colour-vX.Y.Z` there. The tag is what
publishes it. The release carries what `PAYLOAD` lists, and nothing else in
this directory.
