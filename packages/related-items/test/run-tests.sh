#!/usr/bin/env bash
# ok and no always return 0, so `check && ok || no` runs exactly one of them.
# shellcheck disable=SC2015
# Tests for related-items.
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

echo "output style"
# install.sh sets outputStyle when it is unset, rewrites the two bare style
# names Claude Code no longer loads, and leaves any other style alone.
# uninstall.sh removes it only when it names one of the plugin's styles.
S="$CLAUDE_DIR/settings.json"
P="related-items:"
style() { jq -r '.outputStyle // "unset"' "$S"; }
with_style() { # with_style <value or "unset">: a settings.json holding it
  if [ "$1" = unset ]; then echo '{"theme":"dark"}' > "$S"
  else jq -n --arg s "$1" '{theme: "dark", outputStyle: $s}' > "$S"; fi
}
install_with() { with_style "$1"; "$REPO/install.sh" --link --yes >"$TMP/out" 2>&1 || cat "$TMP/out"; }

for c in "unset|${P}Stay in step (concise)" \
         "Stay in step|${P}Stay in step" \
         "Stay in step (concise)|${P}Stay in step (concise)" \
         "Explanatory|Explanatory" \
         "${P}Stay in step|${P}Stay in step"; do
  from=${c%%|*} want=${c#*|}
  install_with "$from"
  [ "$(style)" = "$want" ] \
    && ok "install: outputStyle '$from' becomes '$want'" \
    || no "install: outputStyle '$from' becomes '$want'" "got '$(style)'"
  [ "$(jq -r .theme "$S")" = dark ] \
    && ok "install: '$from' keeps the other settings" || no "install: '$from' keeps the other settings" "$(cat "$S")"
done

install_with "Stay in step (concise)"
[ "$(jq -r '.outputStyle // "unset"' "$S.bak-related-items")" = "Stay in step (concise)" ] \
  && ok "install: the backup holds the old outputStyle" \
  || no "install: the backup holds the old outputStyle" "$(cat "$S.bak-related-items" 2>/dev/null)"
before=$(jq -S . "$S")
"$REPO/install.sh" --link --yes >/dev/null 2>&1
[ "$before" = "$(jq -S . "$S")" ] \
  && ok "install: running it again changes nothing" || no "install: running it again changes nothing" "$(jq -S . "$S")"
[ ! -e "$HOME/.claude/settings.json" ] \
  && ok "install: writes CLAUDE_DIR's settings.json, not ~/.claude's" \
  || no "install: writes CLAUDE_DIR's settings.json, not ~/.claude's" "$HOME/.claude/settings.json exists"

with_style "Stay in step"
before=$(cat "$S")
"$REPO/install.sh" --dry-run >"$TMP/out" 2>&1
grep -qF "\"outputStyle\": \"${P}Stay in step\"" "$TMP/out" \
  && ok "--dry-run shows the new outputStyle" || no "--dry-run shows the new outputStyle" "$(cat "$TMP/out")"
[ "$before" = "$(cat "$S")" ] \
  && ok "--dry-run leaves outputStyle as it was" || no "--dry-run leaves outputStyle as it was" "$(cat "$S")"

for c in "${P}Stay in step|unset" "${P}Stay in step (concise)|unset" \
         "Explanatory|Explanatory" "Stay in step|Stay in step"; do
  from=${c%%|*} want=${c#*|}
  install_with unset
  jq --arg s "$from" '.outputStyle = $s' "$S" > "$TMP/s" && mv "$TMP/s" "$S"
  "$REPO/uninstall.sh" --yes --keep-folder >"$TMP/out" 2>&1
  [ "$(style)" = "$want" ] \
    && ok "uninstall: outputStyle '$from' becomes '$want'" \
    || no "uninstall: outputStyle '$from' becomes '$want'" "got '$(style)'"
done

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

# The mod reads the transcript and keeps items in $.state; it writes no file.
grep -n -E '/tmp/|\$\.process|\$\.fs\.write' "$REPO/plugin/hooks/"*.ts* >"$TMP/w" \
  && no "the mod writes no files" "$(cat "$TMP/w")" \
  || ok "the mod writes no files"

printf '\n%d passed, %d failed\n' "$pass" "$fail"
[ "$fail" = 0 ]
