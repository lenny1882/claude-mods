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

- **1.** Show the subscription account's domain at the top left of the prompt bar.
- **3.** Keep the notifications shown while Claude Code starts, so none are lost.

Next item number: 6.

---

## 1. Show the subscription account's domain at the top left of the prompt bar

**What.** The domain of the signed-in subscription account (the part after `@`)
drawn at the top left of the prompt bar's border, mirroring the session name
at the top right.

**Why.** Makes it obvious at a glance which account (personal or work) a
session is billing to.

**Research (2026-12-04, Claude Code 2.1.336 mod API).**
- *Reading the domain.* `$.session.identity()` returns `email` only where
  managed settings pin the organization (`forceLoginOrgUUID`), and the
  built-in privacy mod withholds `contextEmail` from user mods. Two routes
  that do work: a `prompt.context` hook sees the `userEmail` block the engine
  sends the model, and `$.fs.read` of the login record in `~/.claude.json`.
  `identity().kind` (`claude.ai`, `console`, `api-key`, ...) and
  `organizationType` (`claude_team`, ...) are free extras for the label.
- *Drawing it.* There is no hook for the top-left of the prompt's border; the
  session name's slot is not a hookable site. Candidates, best first:
  1. `BesidePrompt` cell with a `position: "absolute"` Box anchored above the
     prompt: it may paint over the prompt's rules, so it can sit on the top
     border. Terminal fullscreen layout only (`/config` → fullscreen).
  2. `SessionMode`: the dim labels at the right of the prompt footer
     Easy, but bottom right, not top left.
  3. `PromptHint` `tail` (terminal), `StatusLine` (terminal) or
     `$.ui.status(text)`.
- *Verdict.* Feasible. Exact top-left placement needs option 1, so only in
  the fullscreen layout, and a test of how it looks; on the main screen,
  options 2–3 are the fallback.
- *Since then (2026-12-07).* Fullscreen is confirmed, but the float from
  option 1 cannot reach the top left: it reaches only `floatColumns` in from
  the right. The domain can go at the top right of the prompt bar (a float on
  the row against it, flush right, as `related-items` draws its count; the
  two would share that row) or in the footer (options 2–3).

## 3. Keep the notifications shown while Claude Code starts

**What.** A log of every notification raised at startup (for example the GSD
notice that never reaches the session text), viewable later from a slash
command or panel, so they aren't lost when they scroll or time out.

**Research (2026-12-04, Claude Code 2.1.336 mod API).**
- *Load order.* A mod hooks `session.start` and `classic.SessionStart`, so it
  is in place for startup; whether every startup notice comes after the
  modules load needs the test below.
- *What a mod can hear:*
  - `session.append` with door `notice` (system notices the transcript shows)
    and `hook-context` (a settings hook's context), with the row's `origin`
    naming the settings hook or plugin that caused it.
  - `classic.SessionStart`: a mod can `await next(e)` to see the result of
    every settings SessionStart hook beneath it, but the result carries
    `additionalContext`, `initialUserMessage` and `sessionTitle`, not a
    hook's `systemMessage`.
  - `InfoNotice` `ui.render` site: every info notice row as it is drawn.
  - `ui.toast`, `ui.notify` and `classic.Notification`: toasts and native
    notifications raised by plugins and the engine's notify path.
- *Gap.* The engine's own lines on the footer notification bar (update
  notices, MCP failures and the like) are not an event a mod hears; only
  other plugins' `$.ui.toast` calls are. If the GSD notice is one of those
  engine lines, or a hook's `systemMessage` shown only as a toast, it may not
  be catchable.
- *Next step.* Find out how GSD raises its notice (a SessionStart hook's
  `systemMessage`, stderr, a toast), then build a logging mod that records
  every event above to `$.store` and see which one catches it.
- *Verdict.* Partly feasible: transcript notices, hook context and plugin
  toasts yes; engine footer notifications unconfirmed.
