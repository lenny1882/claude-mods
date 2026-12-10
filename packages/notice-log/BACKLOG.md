# notice-log — backlog

- **1.** First release, as 1.0.0-rc1.

Next item number: 2.

---

## 1. First release, as 1.0.0-rc1

**What is open.** The package has never been released: there is no
`notice-log-v*` tag, so it cannot be installed from a release tarball. Its mod
tests pass on the current code, and its rows were checked in a live session:
the two GSD SessionStart notices, once each, with the red gutter border and
the text in column 2. It goes out as a pre-release, which an install only
takes with `./update.sh --pre`.

**Done when.** `/release notice-log` has tagged `notice-log-v1.0.0-rc1` on
`release/notice-log-v1.x` and the release workflow has uploaded `notice-log.tar.gz`.
