# session-colour — backlog

- **1.** First release, as 1.0.0-rc1.
- **4.** Install the sessioncolour:// link handler.

Next item number: 5.

---

## 1. First release, as 1.0.0-rc1

**What is open.** The package has never been released: there is no
`session-colour-v*` tag, so it cannot be installed from a release tarball. It
goes out as a pre-release, which an install only takes with
`./update.sh --pre`. Releasing it lets the standalone session-colour
repository be archived.

**Done when.** `/release session-colour` has tagged `session-colour-v1.0.0-rc1`
on `release/session-colour-v1.x` and the release workflow has uploaded
`session-colour.tar.gz`.

## 4. Install the sessioncolour:// link handler

**What is open.** The model, effort and context icons on the status rows are
OSC 8 links to `sessioncolour://<command>?s=<session id>`. A click hands the
URL to the system's handler for the scheme; the mod reads
`${XDG_STATE_HOME:-~/.local/state}/session-colour/clicks` every 400 ms and runs
`/model`, `/effort` or `/autocompact` for a click naming its session. Nothing
in the package installs that handler, so a click does nothing on an install.
The terminal (GNOME Terminal) underlines every OSC 8 link, which is why only
the icons are links.

**Done when.** `install.sh` installs a handler script under
`~/.local/share/session-colour/` that appends the URL to `clicks`, a
`.desktop` file for it, and the `x-scheme-handler/sessioncolour` default
(`xdg-mime`); `uninstall.sh` removes all three; the README says the icons are
clickable and on which systems (Linux with xdg-utils; macOS needs an app
bundle to own a URL scheme).
