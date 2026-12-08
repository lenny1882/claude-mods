# related-items — backlog

- **2.** First release, as 1.0.0-rc1.

Next item number: 3.

---

## 2. First release, as 1.0.0-rc1

**What is open.** The package has never been released: there is no
`related-items-v*` tag, so it cannot be installed from a release tarball. Its mod
tests pass on the current code.
Release it with id-notes 1.3.0-rc1, which stops drawing the F-numbers this mod
now draws, so the two never both draw them. It goes out as a pre-release, which an
install only takes with `./update.sh --pre`.

**Done when.** `/release related-items` has tagged `related-items-v1.0.0-rc1` on
`release/related-items-v1.x` and the release workflow has uploaded `related-items.tar.gz`.
