# org-label — backlog

- **1.** First release, as 1.0.0-rc2.
- **2.** Re-read the login record when a `/login` changes account mid-session.

Next item number: 3.

---

## 1. First release, as 1.0.0-rc2

**What is open.** The package has never been released: there is no
`org-label-v*` tag, so it cannot be installed from a release tarball. Its mod
tests pass on the current code. It goes out as a pre-release, which an install
only takes with `./update.sh --pre`.

**Done when.** `/release org-label` has tagged `org-label-v1.0.0-rc2` on
`release/org-label-v1.x` and the release workflow has uploaded
`org-label.tar.gz`.

## 2. Re-read the login record when a `/login` changes account mid-session

**What is open.** The label is worked out once per load. After `/login` to
another account in a running session it shows the old login until
`/reload-plugins`.
