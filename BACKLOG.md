# claude-mods — backlog

Ideas for new mods. A bug or change to an existing package goes in that
package's own `BACKLOG.md`.

**Scope.** Every mod here is for the CLI (the terminal surface) only. None
needs to draw in the desktop app, VS Code or the mobile apps.

**Layout.** The CLI runs in the fullscreen layout: the `related-items` count,
a float from the `BesidePrompt` site, which exists only in fullscreen, is
drawn. Floats from that site reach only part of the way in from the right
(`floatColumns`: at most 40 columns; 40 at 105, 211 and 217 columns wide,
the whole width at 36), so on any terminal wider than 40 columns nothing a mod
floats there can reach the left side of the prompt area. The `Placeholder`
site, beside the prompt's mark, is drawn only in a new session before the
first prompt, so it cannot carry a message mid-session.

- **3.** Keep the notifications shown while Claude Code starts, so none are lost.

Next item number: 6.

---

## 3. Keep the notifications shown while Claude Code starts

**What.** A log of every notice raised at startup and during the session (for
example the GSD notices, which reach only the model's context and the ctrl+o
transcript), viewable later from a slash command or pane, so none are lost
when they scroll or time out. Claude Code's upsells are left out of the log
and are not shown at all.

**Research (2026-12-10, Claude Code 2.1.341 mod API).**
- *How GSD raises its notices.* Its plugin has five SessionStart command
  hooks. The Buildomator notice is plain stdout of `gsd-tools.cjs hook
  session-start`; the stale-cache notice is JSON `additionalContext` from
  `gsd-staleness-reminder.js`; the bm auto-enable notice and the "plugin path
  stale" warning go to stderr. None is a toast or a footer-bar line.
- *The transcript keeps them.* Every hook run is a `hook_success` attachment
  row with `hookName`, `command`, `stdout`, `stderr` and `exitCode`;
  `additionalContext` is a `hook_additional_context` row; MCP servers that
  failed to connect are the `failedMcpServers` field of a
  `deferred_tools_delta` row. A mod reads the file from
  `$.session.info().transcriptPath`, as related-items rebuilds its items, so
  load order does not matter: the rows are there whether or not the mod was
  loaded when they were raised.
- *Caught in full:*
  - hook output of every settings and plugin hook, at startup and later: the
    transcript rows above, and live through `session.append` on the
    `attachment` and `hook-context` doors;
  - MCP connection failures: the transcript row above;
  - notices the transcript shows: `session.append` on the `notice` door;
  - other plugins' toasts and notifications: `ui.toast`, `ui.notify` and
    `classic.Notification`;
  - the dim lines under the logo (model source, settings hints): the
    `InfoNotice` site of `ui.render`, which carries their text.
- *Caught by id only.* Claude Code's own hints on the notification line raise
  `ui.offer` before they show, with `kind: 'hint'` and an `id`
  (`stash-hint`) but not their words. The log records the id.
- *Upsells.* `ui.offer` with `kind: 'upsell'`: the mod answers
  `{ isShown: false }`, so none shows, and logs nothing for them.
- *Not catchable.* Claude Code's own footer-bar lines (update notices and the
  text of its own toasts) are no event a mod hears and are not kept in the
  transcript. Without `claude --debug` no debug log is written either.
- *Verdict.* Feasible for everything a hook, an MCP server or a plugin raises,
  and for the logo's dim lines; Claude Code's hints by id; its own footer
  lines not at all.
