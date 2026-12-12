# Working on the mods in this repo

## Trying a change in the running session

This is the default way to try a mod while working on it. It needs nothing
from the person and works in any session.

1. Find the session's mods folder: `~/.claude/dev-mods/<session id>/`. The
   session id is the name of the session's transcript file under
   `~/.claude/projects/<project>/`, and of its debug log under
   `~/.claude/debug/`. The folder exists once the plugin-authoring skill has
   loaded in the session.
2. Copy the package's plugin into it as `<package>/`: `.claude-plugin/plugin.json`,
   `hooks/hooks.json`, `hooks/register.tsx` and `types/index.d.ts`. Leave out
   `test/`.
3. Write the copy with the Write tool. The Bash sandbox refuses writes under
   `~/.claude/dev-mods`; the Write tool is not sandboxed. A symbolic link to the
   package is not what loads: copy the files.
4. The first file written there turns on hot reloading for the session (in
   auto mode by itself, otherwise the engine asks once). The mod loads when
   the turn ends, and every later write reloads it when the turn that made it
   ends. The transcript names a mod or hook that failed.
5. Make every edit in both the package and the copy, then check they match:
   `diff -r -x types -x tsconfig.json -x test packages/<package>/plugin ~/.claude/dev-mods/<session id>/<package>`
   (`-x types` also skips the engine-written `.claude-plugin/types/`, so diff
   `types/index.d.ts` on its own).

The copy loads into that one session only. Settings, installed packages and
other sessions are untouched.

## Trying behaviour at session start

Anything that happens before the first prompt (`session.start`, SessionStart
hook rows, what is drawn at startup) needs a new session. The person starts it
in their own terminal:

    cd <folder> && claude --plugin-dir <repo>/packages/<package>/plugin --debug

- `--plugin-dir` loads the package from the checkout in place of an installed
  copy; the debug log says `Plugin "<package>" from --plugin-dir overrides
  installed version`.
- Claude reads the result itself: the debug log
  `~/.claude/debug/<session id>.txt` (hook timings, `$.fs.read` failures,
  skipped hooks) and the transcript
  `~/.claude/projects/<project>/<session id>.jsonl` (row order and
  timestamps). Arm a watcher on the newest of these before handing the
  command over.
- Claude Code writes `plugin/tsconfig.json` and `plugin/.claude-plugin/types/`
  into the package when it loads it this way. Neither is committed.

## What Claude Code does before the first prompt

- The transcript file does not exist until the first prompt, sometimes not
  until after the UserPromptSubmit hooks have run: a read of
  `$.session.info().transcriptPath` at `session.start` fails with `ENOENT`.
  A row a mod appends makes Claude Code write the file sooner.
- `session.append` hands each SessionStart hook's row over as the hook
  finishes (door `hook-context`, origin `{ kind: 'hook', event: 'SessionStart' }`),
  as the text the model reads.

## Tests

- `./test/run-tests.sh` in a package, or at the repo root for every package.
- `claude plugin test packages/<package>/plugin` and
  `claude plugin validate packages/<package>/plugin`, run from a temporary
  directory: `claude plugin test` refuses to run from an untrusted folder that
  holds files named like its subcommands, and a package directory is one.
- A new behaviour test fails against the code before the change and passes
  after it. Check the failing run by putting the old `register.tsx` back from
  `git show HEAD:<path>` for one run.
