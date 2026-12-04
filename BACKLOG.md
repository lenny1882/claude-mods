# claude-mods — backlog

Ideas for new mods. A bug or change to an existing package goes in that
package's own `BACKLOG.md`.

- **1.** Show the subscription account's domain at the top left of the prompt bar.
- **2.** Render the "related items" ids an output style appends to a reply, and show which are still open.
- **3.** Keep the notifications shown while Claude Code starts, so none are lost.
- **4.** Copy and "run in prompt" buttons on commands I'm asked to paste into my terminal.

Next item number: 5.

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
     border. Terminal fullscreen layout and desktop Code tab only.
  2. `SessionMode`: the dim labels at the right of the prompt footer
     (terminal and desktop). Easy, but bottom right, not top left.
  3. `PromptHint` `tail` (terminal), `StatusLine` (terminal) or
     `$.ui.status(text)` (any surface).
- *Verdict.* Feasible. Exact top-left placement needs option 1 and a test of
  how it looks; options 2–3 are a safe fallback.

## 2. Render the "related items" ids an output style appends, and show which are still open

**What.** An output style of mine shortens replies and appends related items
as referenceable ids after the reply. A mod that draws that list as a panel
(not raw text) and keeps a running list across the session of ids not yet
addressed.

**Research (2026-12-04, Claude Code 2.1.336 mod API).**
- *Seeing the style.* `prompt.compose` hands a hook `outputStyle.name`, so
  the mod can switch itself on only under that style.
- *Reading the list.* An `AssistantMessage` `ui.render` hook gets each reply
  block's markdown `text`; the mod parses the trailing related-items block
  there. `session.append` (door `response`) sees the same text as it is stored,
  which is the better place to record ids, since it fires once per row.
- *Rendering.* The same `AssistantMessage` hook can draw the reply with
  `await next(e)` (keeping Claude Code's own markdown) and replace the raw
  related-items text with chips or rows. To keep the reply's drawing intact,
  rewrite `text` to drop the block and draw the items under it, rather than
  redrawing the reply word by word.
- *Open items.* `$.state` atoms keep the list for the session (`$.store`
  across sessions); a pane (`$.ui.open`, any surface) or an `AbovePrompt`
  band shows the unaddressed ones; a slash command lists or ticks them off.
- *"Addressed".* A `prompt.submit` hook sees every prompt I send, so an id I
  type closes it; later replies that mention the id can close it too. Manual
  tick-off via a Button in the pane. Which rules to use is a decision.
- *Verdict.* Feasible on every surface; the work is the parser for the
  style's format and choosing the "addressed" rules.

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

## 4. Copy and "run in prompt" buttons on commands I'm asked to paste into my terminal

**What.** When a reply asks me to copy a command into my terminal, put two
small buttons by the code block:

1. Copy — puts the snippet on the clipboard.
2. Run — puts the snippet into the prompt bar prefixed with `!` (bash mode),
   ready to send.

**Research (2026-12-04, Claude Code 2.1.336 mod API).**
- *The block.* A `CodeBlock` `ui.render` hook gets each top-level fenced
  block of a reply (`language`, `source`, `isClosed`), and a matcher on
  `language` (`bash`, `sh`, `shell`, `zsh`, `console`) keeps it to shell
  fences. Terminal surface only. On desktop and mobile, code blocks already
  have a copy button, and an `AssistantMessage` hook could add the
  "run" button under the reply instead.
- *Copy.* `$.ui.copy({ text, surface: e.surface })`, the terminal through its
  clipboard tool or OSC 52, a remote app through its own clipboard.
- *Into the prompt.* `$.prompt.fill({ text: "!" + source })` puts the draft
  in the prompt box (`replace`, `append` or `insert`). Whether a leading `!`
  in a filled draft switches the box to bash mode, as typing it does, needs a
  test.
- *Which blocks.* Every shell fence is simplest. Narrower: an
  `AssistantMessage` hook reads the reply's text, so the mod can mark only
  fences after "run this in your terminal"-type wording and the `CodeBlock`
  hook adds buttons to those.
- *Caveats.* Multi-line snippets in bash mode, and a cloud session's `!`
  running in the container rather than my own terminal.
- *Verdict.* Feasible in the terminal; the `!` bash-mode fill is the one
  thing to check.
