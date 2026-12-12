#!/usr/bin/env bash
# Tests for session-colour.
#
# Redirects HOME and CLAUDE_DIR into a temp directory, so the real config is
# never touched. The installer tests come free, from installer-tests.sh, which
# claude-package-kit keeps up to date. This file is the package's own: add the
# behaviour tests below — they are the point.
set -uo pipefail

REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
TMP=$(mktemp -d); trap 'rm -rf "$TMP"' EXIT
export HOME="$TMP/home"; mkdir -p "$HOME"
export CLAUDE_DIR="$TMP/claude"; mkdir -p "$CLAUDE_DIR"
export KIT_SKIP_MACHINE_HOOKS=1   # pre_install and post_install change the real machine, not $HOME

pass=0; fail=0
ok(){ printf '  ok    %s\n' "$1"; pass=$((pass+1)); }
no(){ printf '  FAIL  %s\n    %s\n' "$1" "$2"; fail=$((fail+1)); }

# `claude plugin test` refuses to run from a folder holding files named like
# its own subcommands until that folder is trusted, and the package directory
# is one. A temp directory never is.
cd "$TMP" || exit 1

# shellcheck source=/dev/null  # installer-tests.sh, linted on its own
. "$REPO/test/installer-tests.sh"

echo "behaviour"
# The behaviour tests are plugin/test/*.test.ts*, run by `claude plugin test`.
# The installer tests above only check its exit status; this checks every test
# in those files ran, so a test file that stops loading is not a pass.
CLAUDE_CONFIG_DIR="$CLAUDE_DIR" claude plugin test "$REPO/plugin" >"$TMP/bt" 2>&1
want=$(cat "$REPO"/plugin/test/*.test.ts* | grep -c "^test(")
got=$(sed -n 's/^ *\([0-9][0-9]*\) pass$/\1/p' "$TMP/bt")
grep -q '^ *0 fail$' "$TMP/bt" && [ "$got" = "$want" ] \
  && ok "plugin tests: all $want tests ran and passed" \
  || no "plugin tests: all $want tests ran and passed" "$(grep -v '^$' "$TMP/bt" | tail -12)"

# The mod keeps its registry in $.store and its fields in $.state; it writes no
# file. It runs processes only to read: git for the branch, kill -0 for
# liveness, and the release check, which writes its own state files.
grep -n -E '/tmp/|\$\.fs\.write' "$REPO/plugin/hooks/"*.ts* >"$TMP/w" \
  && no "the mod writes no files" "$(cat "$TMP/w")" \
  || ok "the mod writes no files"

echo "click handler"
# A click on a status-row icon opens a sessioncolour:// URL; the system hands it
# to lib/click-handler.sh, which appends it to the clicks file the mod reads.
H="$REPO/lib/click-handler.sh"
CS="$TMP/xdg-state"; CF="$CS/session-colour/clicks"
XDG_STATE_HOME="$CS" "$H" "sessioncolour://model?s=abc" 2>"$TMP/h1"
XDG_STATE_HOME="$CS" "$H" "https://example.com/x" 2>>"$TMP/h1"
[ "$(cat "$CF" 2>/dev/null)" = "sessioncolour://model?s=abc" ] \
  && ok "the handler records a sessioncolour:// URL and ignores any other" \
  || no "the handler records a sessioncolour:// URL and ignores any other" "clicks: $(cat "$CF" 2>&1) stderr: $(cat "$TMP/h1")"
head -c 70000 /dev/zero | tr '\0' 'x' > "$CF"
XDG_STATE_HOME="$CS" "$H" "sessioncolour://effort?s=abc"
[ "$(cat "$CF")" = "sessioncolour://effort?s=abc" ] \
  && ok "the clicks file starts over once it passes 64 KiB" \
  || no "the clicks file starts over once it passes 64 KiB" "size $(wc -c < "$CF")"

# post_install registers the handler for the scheme; post_uninstall takes it
# back and leaves the other associations alone. Run here against temporary XDG
# folders, with the hooks' own guard lifted.
XC="$TMP/xdg-config"; XD="$TMP/xdg-data"; mkdir -p "$XC"
printf '[Default Applications]\ntext/plain=other.desktop\n' > "$XC/mimeapps.list"
q() { XDG_CONFIG_HOME="$XC" XDG_DATA_HOME="$XD" xdg-mime query default x-scheme-handler/sessioncolour 2>/dev/null; }
( export XDG_CONFIG_HOME="$XC" XDG_DATA_HOME="$XD"; . "$REPO/manifest.sh"; post_install install ) >"$TMP/pi" 2>&1
grep -q "Exec=\"$REPO/lib/click-handler.sh\" %u" "$XD/applications/session-colour-click.desktop" 2>/dev/null && [ "$(q)" = session-colour-click.desktop ] \
  && ok "post_install registers lib/click-handler.sh for sessioncolour:// links" \
  || no "post_install registers lib/click-handler.sh for sessioncolour:// links" "query: '$(q)' out: $(cat "$TMP/pi")"
( export XDG_CONFIG_HOME="$XC" XDG_DATA_HOME="$XD"; . "$REPO/manifest.sh"; post_uninstall ) >"$TMP/pu" 2>&1; pu=$?
[ "$pu" = 0 ] && [ ! -e "$XD/applications/session-colour-click.desktop" ] && [ -z "$(q)" ] && grep -q '^text/plain=other.desktop$' "$XC/mimeapps.list" \
  && ok "post_uninstall removes the handler and keeps other associations" \
  || no "post_uninstall removes the handler and keeps other associations" "query: '$(q)' list: $(cat "$XC/mimeapps.list") out: $(cat "$TMP/pu")"

printf '\n%d passed, %d failed\n' "$pass" "$fail"
[ "$fail" = 0 ]
