# claude-mods — backlog

Ideas for new mods. A bug or change to an existing package goes in that
package's own `BACKLOG.md`.

**Scope.** Every mod here is for the CLI (the terminal surface) only. None
needs to draw in the desktop app, VS Code or the mobile apps.

**Open question.** Whether I run the CLI in the fullscreen layout or on the
main screen is not known yet. It decides the design of items 1 and 4, which
each have a fullscreen-only option and a main-screen fallback. A clue:
`id-notes`' hover cards work for me, so the terminal does report the pointer;
the API says clicks are reported only in fullscreen, so I may well be in it.

- **1.** Show the subscription account's domain at the top left of the prompt bar.
- **2.** Render the "related items" ids an output style appends to a reply, and show which are still open.
- **3.** Keep the notifications shown while Claude Code starts, so none are lost.
- **4.** Copy and "run in prompt" buttons on commands I'm asked to paste into my terminal.
- **5.** A timestamp above each prompt and reply, shown on hover.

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
  across sessions); an `AbovePrompt` band shows the unaddressed ones, or a
  pane (`$.ui.open`: docked beside the transcript in fullscreen from 110
  columns, else inline above the prompt); a slash command lists or ticks them
  off.
- *"Addressed".* A `prompt.submit` hook sees every prompt I send, so an id I
  type closes it; later replies that mention the id can close it too. Manual
  tick-off via a Button in the band or pane: in the terminal a Button is
  pressed by a click (fullscreen layout only) or by its hotkey once the band
  has focus (ctrl+x tab), so it works on the main screen too. Which rules to use is a decision.
- *Verdict.* Feasible; the work is the parser for the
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
  fences. The site is raised on the terminal surface only, which fits the
  CLI-only scope.
- *Copy.* `$.ui.copy({ text, surface: e.surface })`, the terminal through its
  clipboard tool or OSC 52.
- *Into the prompt.* `$.prompt.fill({ text: "!" + source })` puts the draft
  in the prompt box (`replace`, `append` or `insert`). Whether a leading `!`
  in a filled draft switches the box to bash mode, as typing it does, needs a
  test.
- *Pressing the buttons (CLI).* A Button drawn in a reply's code block is
  pressed only by a mouse click, and the terminal reports clicks only in the
  fullscreen layout; hotkeys reach Buttons in the band above the prompt or a
  pane, not in the transcript. So on the main screen, in-block buttons can't
  be pressed. Ways round it:
  1. In-block buttons, fullscreen layout only.
  2. An `AbovePrompt` band listing the last reply's shell snippets, each with
     copy and run Buttons on hotkeys (ctrl+x tab, then `c1`/`r1`-style keys).
     Works on the main screen.
  3. A slash command, `/snip [n]` and `/snip copy [n]`, that fills the prompt
     or copies. Works anywhere, no focus dance.
  The in-block part can still show a number label (`[1]`) so the snippet is
  easy to name in 2 or 3.
- *Which blocks.* Every shell fence is simplest. Narrower: an
  `AssistantMessage` hook reads the reply's text, so the mod can mark only
  fences after "run this in your terminal"-type wording and the `CodeBlock`
  hook adds buttons to those.
- *Caveats.* Multi-line snippets in bash mode, and a cloud session's `!`
  running in the container rather than my own terminal.
- *Verdict.* Feasible. Clickable in-block buttons need the fullscreen
  layout; the band or slash command work everywhere. The `!` bash-mode fill
  is the one thing to check.

## 5. A timestamp above each prompt and reply, shown on hover

**What.** Hovering a prompt or a reply shows when it was sent: small grey
text on the line directly above it, at the left. Nothing shows otherwise.

**Research (2026-12-05, Claude Code 2.1.336 mod API).**
- *Hooks.* `UserMessage` (every user-role row: my prompts, task
  notifications, other agents' messages, told apart by `origin.kind`) and
  `AssistantMessage` (each block of a reply; `isFirstOfReply` marks the block
  that opens one, so the time goes there only). Both are `ui.render` sites.
- *Keeping the row as Claude Code draws it.* The hook answers
  `<Box key={id}>{hidden stamp}{await next(e)}</Box>`, so the prompt or reply
  is still drawn by Claude Code, with its markdown, margin and colour.
- *Hover.* No hook runs on hover; the surface does it. A keyed Box is a hover
  scope, and a child Box drawn `position: "absolute"`, `top: -1`,
  `display: "none"`, `hover: { display: "flex" }` appears over the row above
  while the pointer is on the row, moving nothing. This is the documented
  "card over the rows above a hovered glyph" pattern.
- *Look.* `<Text dimColor>` is the theme's grey. The terminal has one text
  size, so "small" can only mean short: `14:02`, with the date added only
  when it is not today.
- *Where the time comes from.* The render props carry no time. `requestId`
  is the message id, so the mod records the time as each row is stored, in a
  `session.append` hook (doors `prompt` and `response`) keyed by the row's
  `uuid`, kept in `$.store` so it outlives a reload. Rows loaded by
  `--resume` don't pass `session.append`; for those, read the `timestamp`
  field of the transcript file (its path is on every `classic.*` event as
  `transcript_path`) with `$.fs.read`.
- *Proven in practice.* `id-notes` uses the same mechanism (a hover group
  revealing an absolute Box drawn `top={-3}` over the rows above its chips,
  under an `AssistantMessage` hook that keeps `await next(e)`), and its hover
  works in my terminal. So the pointer reaches the transcript in my setup.
- *Placement.* On the main screen an absolute Box is clipped by its own site
  (in fullscreen, by the viewport). `id-notes`' card stays inside its site,
  over the reply's own rows. The stamp must too: draw it at `top: 0` over the
  row's own blank top margin (kept by `next(e)`), not at `top: -1` above the
  site, which could be cut off. A reply has that margin; whether a prompt row
  has one needs a look. Without one, add a blank line of the mod's own above
  the prompt, or put the stamp at the right end of the row's first line.
- *Main-screen fallback, if hover ever fails.* An always-visible dim stamp:
  `next` with the text rewritten to start with the time, or the time drawn
  beside the row. A different feature (always on), so a choice, not a
  default.
- *To test.* That `requestId` equals the stored row's `uuid` for both sites,
  and that a reply split across tool calls opens each part with
  `isFirstOfReply` or only the first.
- *Verdict.* Feasible as asked: the hover works where `id-notes`' does.
  The one design point is drawing the stamp inside the row's own site.
