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

printf '\n%d passed, %d failed\n' "$pass" "$fail"
[ "$fail" = 0 ]
