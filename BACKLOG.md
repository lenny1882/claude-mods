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

No open items.

Next item number: 6.

