# shellcheck shell=bash disable=SC2034  # read by the installer, which sources this file
# What this package installs. Sourced by install.sh and uninstall.sh.
#
# This is the mod variant: a Claude Code plugin with a hooks module, in
# plugin/. Nothing is copied into ~/.claude, and the only key it sets in
# settings.json is outputStyle (settings_merge below). install.sh writes .claude-plugin/marketplace.json beside this file,
# naming plugin/ by a relative path, then runs `claude plugin marketplace add`
# on this directory and `claude plugin install` at user scope. Claude Code then
# reads the plugin from plugin/ in place, so update.sh unpacking a new release
# here is the whole update: a running session picks it up with /reload-plugins.

PKG="related-items"
OWNS="related-items"

# The plugin's name, as in plugin/.claude-plugin/plugin.json, and the folder
# holding it. The marketplace is this package alone, named after it, so the
# plugin installs as related-items@related-items.
MOD="related-items"
PLUGIN_DIR="plugin"
MARKETPLACE="related-items"

# EDIT: commands the mod runs at runtime, checked by install.sh before it
# installs anything. jq is always checked, and claude is checked for a mod.
# REQUIRES=(perl)
REQUIRES=()

FILES=()
DIRS=()
# Other directories uninstall.sh removes. Not for state: uninstall.sh already
# removes ~/.claude/related-items/ (unless --keep-state) and ~/.local/share/related-items.
STATE_DIRS=()

REGISTRATIONS=(
  "plugin related-items@related-items, read from plugin/ in this directory"
  "outputStyle: one of the plugin's styles, by its related-items: name"
)

# Claude Code names a plugin's output styles with the plugin's prefix, so
# outputStyle has to say "related-items:Stay in step (concise)": the bare
# "Stay in step (concise)" named the user-level copies an older install
# placed, and loads nothing now they are gone. install.sh pipes settings.json
# through settings_merge, which sets the concise style when outputStyle is
# unset, rewrites the two old bare names to their prefixed forms, and leaves
# any other style alone. update.sh gets this by running install.sh.
# uninstall.sh pipes it through settings_unmerge, which removes outputStyle
# only when it names one of the two prefixed styles.
STYLE_PREFIX="$MOD:"
settings_merge() {
  jq --arg p "$STYLE_PREFIX" '
    if .outputStyle == null then .outputStyle = $p + "Stay in step (concise)"
    elif .outputStyle == "Stay in step" or .outputStyle == "Stay in step (concise)"
      then .outputStyle = $p + .outputStyle
    else . end'
}
settings_unmerge() {
  jq --arg p "$STYLE_PREFIX" '
    if .outputStyle == $p + "Stay in step" or .outputStyle == $p + "Stay in step (concise)"
      then del(.outputStyle)
    else . end'
}

# A mod is registered through Claude Code's plugin system, not settings.json
# hook entries, so the update notice (a SessionStart entry there) is left out.
# update.sh and lib/update-check.sh still work.
UPDATE_NOTICE=0

# Run by the release workflow at the tag: plugin.json's version is the
# release's, so `claude plugin list` shows the version that is installed.
BUILD_OUTPUTS=(plugin/.claude-plugin/plugin.json)
build() {
  local f=plugin/.claude-plugin/plugin.json t
  t=$(mktemp) && jq --arg v "$1" '.version = $v' "$f" > "$t" && mv "$t" "$f"
}

# Runs the mod's own tests against the installed copy: items.test.tsx feeds
# the parser real held-back lists, picked and dropped lines, and checks the
# drawn list, the band and the open list sent with each prompt.
# Run from a temp directory, because `claude plugin test` refuses a folder it
# has not been told to trust when it holds files named like its subcommands.
verify_probe() {
  local d rc
  d=$(mktemp -d) || return 1
  (cd "$d" && claude plugin test "$REPO/$PLUGIN_DIR" >/dev/null 2>&1); rc=$?
  rm -rf "$d"
  return "$rc"
}

# Optional, both. Changes outside $HOME around a real install. pre_install
# runs before any file is placed — stop services running from the package's
# directory, which a reinstall deletes and copies again; non-zero stops the
# install with nothing placed. post_install runs after the files and settings,
# before verify_probe; non-zero fails the install. Each gets $1: "install" the
# first time, "reinstall" when the package's files were already there. Neither
# runs on --dry-run or when KIT_SKIP_MACHINE_HOOKS=1 (the tests set it). Both
# must be safe to run again.
# pre_install() {
#   [ "$1" = reinstall ] && systemctl --user stop "$PKG.service" 2>/dev/null
#   return 0
# }
# post_install() {
#   loginctl enable-linger "$USER" && systemctl --user restart "$PKG.service"
# }

# Optional. Runs when install.sh stops after pre_install has run, with $1 the
# mode and $2 the reason, so services pre_install stopped are not left down.
# Skipped when KIT_SKIP_MACHINE_HOOKS=1.
# install_failed() {
#   systemctl --user start "$PKG.service" 2>/dev/null || true
# }

# Optional, both. Run by update.sh with $1 the installed version and $2 the
# new one, from the new release's manifest.sh. pre_update runs before the new
# files are unpacked; non-zero stops the update with nothing changed.
# post_update runs after install.sh succeeds; use it to migrate from an older
# version. Skipped with --dry-run and when KIT_SKIP_MACHINE_HOOKS=1.
# pre_update() {
#   systemctl --user stop "$PKG.service" 2>/dev/null || true
# }
# post_update() {
#   case "$1" in 1.*) mv "$CLAUDE_DIR/$PKG/old.conf" "$CLAUDE_DIR/$PKG/new.conf" 2>/dev/null ;; esac
#   return 0
# }

# Optional. Run by lib/update-check.sh check, in the background, once for each
# newly found release, with $1 the installed version, $2 the new one and $3 the
# release URL. It cannot show anything in a session; output goes to
# ~/.local/state/related-items/update_available.log. Skipped when
# KIT_SKIP_MACHINE_HOOKS=1.
# update_available() {
#   notify-send "related-items v$2 is available" "$3" 2>/dev/null || true
# }

# Optional. Run in the background at session start when Claude Code's version
# has changed since last time, with $1 the old version and $2 the new one.
# Output goes to ~/.local/state/related-items/claude_updated.log. Skipped when
# KIT_SKIP_MACHINE_HOOKS=1.
# claude_updated() {
#   systemctl --user restart "$PKG.service" 2>/dev/null || true
# }

# Optional. Runs in uninstall.sh before anything is removed, while the files
# are still installed: stop services started from the package's directory.
# Non-zero stops the uninstall with nothing removed. Skipped when
# KIT_SKIP_MACHINE_HOOKS=1 (the tests set it).
# pre_uninstall() {
#   systemctl --user stop "$PKG.service" 2>/dev/null || true
# }

# Optional. Runs in uninstall.sh after everything is removed, to undo a change
# outside $HOME that needs none of the package's files. Skipped when
# KIT_SKIP_MACHINE_HOOKS=1. Non-zero is reported; nothing is put back.
# post_uninstall() {
#   loginctl disable-linger "$USER"
# }
