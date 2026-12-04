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

**To find out.** Where the mod can read the signed-in account from, and
whether the prompt bar's top-left border slot can be drawn into the way the
session name's slot is.

## 2. Render the "related items" ids an output style appends, and show which are still open

**What.** An output style of mine shortens replies and appends related items
as referenceable ids after the reply. A mod that draws that list as a panel
(not raw text) and keeps a running list across the session of ids not yet
addressed.

**Overlap.** Close to `id-notes`, which already finds ids in a reply and
draws cards for them. May be better as a feature of `id-notes` than a new
package.

**To find out.** Whether a mod can see the active output style or only the
reply text; what counts as "addressed" (I reply with the id, Claude
refers to it later, or I tick it off by hand).

## 3. Keep the notifications shown while Claude Code starts

**What.** A log of every notification raised at startup (for example the GSD
notice that never reaches the session text), viewable later from a slash
command or panel, so they aren't lost when they scroll or time out.

**To find out.** Whether a mod is loaded early enough to see startup
notifications, and which notification events a hooks module can observe.

## 4. Copy and "run in prompt" buttons on commands I'm asked to paste into my terminal

**What.** When a reply asks me to copy a command into my terminal, put two
small buttons by the code block:

1. Copy — puts the snippet on the clipboard.
2. Run — puts the snippet into the prompt bar prefixed with `!` (bash mode),
   ready to send.

**To find out.** How to tell a "paste this into your terminal" block from an
ordinary code block (the reply's wording around it, or a `bash`/`sh` fence),
and whether a mod can write into the prompt bar's input.
