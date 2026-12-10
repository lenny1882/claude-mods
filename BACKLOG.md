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

- **6.** session-colour: a colour per folder on the prompt bar, and the status rows, as one mod.

Next item number: 7.

---

## 6. session-colour: a colour per folder on the prompt bar, and the status rows, as one mod

**What.** A new `session-colour` mod package, replacing the standalone
`session-colour` repository (`hooks/statusline-project.sh`,
`hooks/session-identity.sh`, `hooks/session-identity-end.sh`, the
`statusLine` setting, `~/.claude/session-colors`, and `bin/claude-session`
with its `claude` alias). Each folder Claude Code runs in gets one of eight
colours, shared by every session in that folder, shown on the prompt bar and
on two to three status rows under the prompt: folder, git branch, model,
effort, context used; five-hour and seven-day rate-limit use with their resets
and the five-hour climb rate; the GSD milestone, phase and plan from
`.planning/STATE.md`. That repository is archived once this package is
released.

**Why a mod.** No shell hook field reaches the prompt bar's colour, so the
old build needs a wrapper that claims the colour before launch and passes
`/color`, and the status line looks the colour up in a registry. A mod sets it
directly, in a session started any way.

**Specification (Claude Code 2.1.341 mod API).**
- *Colour.* At `session.start`, claim the folder's colour in `$.store` (`set`
  and `delete` with `{ ifVersion }`; `ifVersion: 0` claims an unset key), then
  set the prompt bar with `$.command.run({ command: 'color', args })`, Claude
  Code's own `/color`, which takes its eight colour names alone. Not
  `$.theme.set`: the terminal draws no theme. `$.command.run` rejects inside a
  hook the session's start waits on, so the call is not awaited there. At
  `session.end`, release the colour when the folder's last session ends. `$.store` is a file under
  `<config dir>/plugins/store/`, so each login with its own
  `CLAUDE_CONFIG_DIR` has its own colours. The store file's name includes the
  mod's source, so changing how the mod is installed starts an empty registry.
- *Crashed sessions.* A session that ends without `session.end` must not hold
  its colour. The API gives no session pid; Claude Code keeps
  `<config dir>/sessions/<pid>.json` with `pid` and `sessionId`. Match
  `$.session.id()` to find the session's pid, and check a claim's pid with
  `$.process.run(["kill", "-0", pid])`. That format is undocumented; the
  fallback is a timestamp each session refreshes on `$.clock.every`, stale
  claims expiring.
- *Status rows.* A `ui.render` hook on `{ component: 'StatusLine' }`: up to
  `e.props.maxRows` rows, `e.props.columns` wide, asked with or without a
  `statusLine` setting, terminal only. Not `$.ui.status` (one line) and not
  `AbovePrompt` (a collapsible band above the prompt, shared with other mods).
- *Fields.* Folder from `$.session.root()`; session id from `$.session.id()`;
  model from `$.session.model()`; context tokens, window and percentage from
  `$.session.usage().context`; the five-hour and seven-day windows and resets
  from `$.session.usage().rateLimits`; effort from `turn.step`'s `effort` on
  the main loop (no `agentId`), unknown until the first request. Not carried
  over: the `✻` extended-thinking marker (no reader in the API) and the `RC`
  badge.
- *No wrapper.* `bin/claude-session` and the `claude` alias go.
- *Migration.* `post_install` removes the old build: the three hooks, their
  `SessionStart` and `SessionEnd` entries and the `statusLine` setting in
  `settings.json`, and `~/.claude/session-colors`; it prints the alias line to
  delete.

**Open.**
1. Install scope. claude-mods installs a mod with `claude plugin install
   --scope user`, recorded per configuration directory, so it runs once per
   login. This mod has to reach every login on the machine, which one folder
   named in `CLAUDE_CODE_PLUGIN_DIRS` does. The same applies to `org-label`.
2. The old third status row showed "update waiting". Mod packages here set
   `UPDATE_NOTICE=0`: follow that, or drop the row.
3. The old README's screenshots came from `tools/preview-statusline.sh` and
   `tools/ansi2svg.py`, which render the shell script; the mod needs its own
   way to produce them, or none.

