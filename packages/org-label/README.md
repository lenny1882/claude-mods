# org-label

Labels the Claude login a session is signed in to, at the right end of the
prompt's top rule.

With more than one Claude login on a machine (a personal plan and a work
seat), nothing on screen says which one a session is billing to until you
look it up. This mod puts a short label for the login, such as `Work` or
`Max`, on the prompt bar of every session.

Part of [claude-mods](https://github.com/lenny1882/claude-mods), which holds several packages
that are each versioned, released and installed on their own.

## What you actually see

A short bold label sits on the prompt's top rule, at its right end, two
columns in from the edge as text starts two columns in on the left, with the
rule stopping one cell short of it on each side and never showing through
a space inside it. A session name, when one is
set with `/rename`, is drawn over it. It shows in the fullscreen layout only:
the label is a float from beside the prompt, which only that layout has.

What it says, the first that applies:

- **A label you set.** The `Labels` option in `/config` holds comma-separated
  `key=Label` pairs, each with an optional `:#rrggbb` colour:
  `me@gmail.com=Personal, example.co.uk=Work:#3c6dfb`. A key is matched against
  this login, most specific first: account id and organisation id together
  (`<account>/<organisation>`), account id, email address, organisation id,
  email domain. Keys ignore case, and a leading `@` on a domain is dropped.
- **The organisation's name**, on a Team or Enterprise seat.
- **The plan's name** (Free, Pro, Max), on a personal plan, whose organisation
  name is only generated from the email address.
- **The email domain**, when neither is known.

Its colour is the pair's, or the `Default colour` option (`#46a7dd`).

The login is read from `$CLAUDE_CONFIG_DIR/.claude.json`, or `~/.claude.json`
when that is unset, so each config folder shows its own login; the account id
also comes from Claude Code's session identity. It is read once per load, so a
`/login` to another account shows after `/reload-plugins`.

## Install

Needs `curl`, `tar` and `jq`. From the newest release:

    v=$(curl -fsSL https://raw.githubusercontent.com/lenny1882/claude-mods/versions/versions.txt | awk '$1=="org-label" {print $2}')
    curl -fsSL "https://github.com/lenny1882/claude-mods/releases/download/org-label-v$v/org-label.tar.gz" | tar -xz
    cd org-label && ./install.sh

These lines never change between versions: `versions.txt` names the newest
stable release, and only once its tarball is uploaded. To pin a version,
download `.../releases/download/org-label-vX.Y.Z/org-label.tar.gz` instead.

Or from a clone of the whole repo:

    git clone https://github.com/lenny1882/claude-mods && cd claude-mods/packages/org-label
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

One hook in `plugin/hooks/register.tsx`, a `ui.render` hook on
`BesidePrompt`. The first time it draws, it reads the login record from
`.claude.json` (`oauthAccount`: account and organisation ids, email,
organisation name and type) and `$.session.identity()`, and picks the label
with `chooseLabel` from the `labels` and `color` options. It draws the label as
an absolutely placed Box: `anchor="above"` counts up from the row above the
prompt's top rule, so `bottom={-2}` lands on the rule, and `right={1}` with a
trailing no-break space ends the text two columns in. Plain spaces in a float
let the rule show through, so every space in the label, and one either
side, is drawn as a no-break space.
Whatever other mods float from the same cell (related-items' count) is kept.

It relies on three things Claude Code could change: a `BesidePrompt` float
reaches at most 40 columns in from the right (`floatColumns`), the rows
`anchor` counts from, and the `oauthAccount` fields in `.claude.json`. If one
changes, the label moves off the rule, or falls back to the email domain or
disappears.

## Tests

    ./test/run-tests.sh

Redirects `HOME` and `CLAUDE_DIR` into a temp directory, so your real config is
never touched. `./test/run-tests.sh` at the repo root runs every package's.

## Releasing

`/release org-label` at the repo root — bump `packages/org-label/VERSION` on `main`,
move `release/org-label-vX.x` onto it, tag `org-label-vX.Y.Z` there. The tag is what
publishes it. The release carries what `PAYLOAD` lists, and nothing else in
this directory.
