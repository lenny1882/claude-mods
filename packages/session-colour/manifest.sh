# shellcheck shell=bash disable=SC2034  # read by the installer, which sources this file
# What this package installs. Sourced by install.sh and uninstall.sh.
#
# This is the mod variant: a Claude Code plugin with a hooks module, in
# plugin/. Nothing is copied into ~/.claude and nothing goes into settings.json
# by hand. install.sh writes .claude-plugin/marketplace.json beside this file,
# naming plugin/ by a relative path, then runs `claude plugin marketplace add`
# on this directory and `claude plugin install` at user scope. Claude Code then
# reads the plugin from plugin/ in place, so update.sh unpacking a new release
# here is the whole update: a running session picks it up with /reload-plugins.

PKG="session-colour"
OWNS="session-colour"

# The plugin's name, as in plugin/.claude-plugin/plugin.json, and the folder
# holding it. The marketplace is this package alone, named after it, so the
# plugin installs as session-colour@session-colour.
MOD="session-colour"
PLUGIN_DIR="plugin"
MARKETPLACE="session-colour"

# EDIT: commands the mod runs at runtime, checked by install.sh before it
# installs anything. jq is always checked, and claude is checked for a mod.
# REQUIRES=(perl)
REQUIRES=()

FILES=()
DIRS=()
# Other directories uninstall.sh removes. Not for state: uninstall.sh already
# removes ~/.claude/session-colour/ (unless --keep-state) and ~/.local/share/session-colour.
STATE_DIRS=()

REGISTRATIONS=(
  "plugin session-colour@session-colour, read from plugin/ in this directory"
)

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

# Runs the mod's own tests against the installed copy: status.test.tsx holds
# the rows to the shell build's output byte for byte, and checks the colour
# claims, the samples and the drawing.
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

# The status rows' model, effort and auto-compact icons are links to
# sessioncolour://<command>?s=<session id>. This registers lib/click-handler.sh
# as the system's handler for the scheme (a .desktop file and the xdg-mime
# default), so a click reaches the clicks file the mod reads. Where xdg-mime is
# missing (macOS, a desktop without xdg-utils) the icons stay, not clickable,
# and the install goes on. Safe to run again: it rewrites the same file.
CLICK_DESKTOP="session-colour-click.desktop"
post_install() {
  if ! command -v xdg-mime >/dev/null 2>&1; then
    echo "  xdg-mime not found: the status-row icons are not clickable"
    return 0
  fi
  local apps="${XDG_DATA_HOME:-$HOME/.local/share}/applications"
  mkdir -p "$apps" || return 1
  printf '%s\n' '[Desktop Entry]' 'Type=Application' 'Name=session-colour icon clicks' \
    "Exec=\"$REPO/lib/click-handler.sh\" %u" 'NoDisplay=true' 'Terminal=false' \
    'MimeType=x-scheme-handler/sessioncolour;' > "$apps/$CLICK_DESKTOP" || return 1
  xdg-mime default "$CLICK_DESKTOP" x-scheme-handler/sessioncolour || return 1
  command -v update-desktop-database >/dev/null 2>&1 && update-desktop-database "$apps" 2>/dev/null
  return 0
}

# Takes the handler back: the .desktop file, its entry in the desktop-file
# cache and the scheme's line in mimeapps.list, leaving every other
# association as it was.
post_uninstall() {
  local apps="${XDG_DATA_HOME:-$HOME/.local/share}/applications"
  local list="${XDG_CONFIG_HOME:-$HOME/.config}/mimeapps.list"
  rm -f "$apps/$CLICK_DESKTOP"
  # The cache post_install rebuilt still names the handler until rebuilt again.
  command -v update-desktop-database >/dev/null 2>&1 && update-desktop-database "$apps" 2>/dev/null
  if [ -f "$list" ]; then
    sed -i '/^x-scheme-handler\/sessioncolour=/d' "$list" || return 1
  fi
  return 0
}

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
# ~/.local/state/session-colour/update_available.log. Skipped when
# KIT_SKIP_MACHINE_HOOKS=1.
# update_available() {
#   notify-send "session-colour v$2 is available" "$3" 2>/dev/null || true
# }

# Optional. Run in the background at session start when Claude Code's version
# has changed since last time, with $1 the old version and $2 the new one.
# Output goes to ~/.local/state/session-colour/claude_updated.log. Skipped when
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
