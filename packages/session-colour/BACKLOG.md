# session-colour — backlog

- **1.** First release, as 1.0.0-rc1.
- **2.** Restyle the status rows, one change at a time.
- **3.** Links from the status rows.

Next item number: 4.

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

## 2. Restyle the status rows, one change at a time

**What.** Changes to how the rows look, each tried on screen before the next:
- rounded ends on the grey blocks (`` and `` around them) instead of
  square rectangles, matching the arrows on the left;
- the context figure as a small fill bar (`▰▰▱▱▱ 130k/1M`) beside or instead
  of the numbers;
- the reset times dimmed, so the percentage reads first.

**Done when.** Each change is either kept, with the parity goldens
regenerated for it, or dropped.

## 3. Links from the status rows

**What.** The `StatusLine` site draws `Link`, which opens an address when
clicked in the fullscreen layout. The branch block could link to the branch on
the repository's host (from `$.session.repo().remote`), and the GSD block to
the phase's plan file. A `Link` opens an address only: it cannot run a command
such as `/model`.

**Done when.** Both links open the right place when clicked, and a folder with
no remote or no `.planning/` draws the blocks without a link.
