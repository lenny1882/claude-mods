# id-notes — backlog

- **4.** Release 1.3.0-rc2, with F-numbers left to related-items.

Next item number: 5.

---

## 4. Release 1.3.0-rc2, with F-numbers left to related-items

**What is open.** Commit `13599f1` stops id-notes drawing F-numbers and
held-back lists, which related-items draws; the chip row has since gained an
orange gutter border. The latest release, 1.2.0, predates both, so with
related-items installed both draw F-numbers. The change stops drawing
something 1.2.0 drew, so it is a minor version. It goes out as a release
candidate alongside related-items' 1.0.0-rc1, and both are promoted together,
so stable installs keep 1.2.0 drawing F-numbers until then.

**Done when.** `/release id-notes` has tagged `id-notes-v1.3.0-rc2`, released
with related-items' first release.
