#!/bin/sh
# The system's handler for sessioncolour:// links, registered by post_install
# in manifest.sh. A click on a status-row icon (model, effort, auto-compact)
# opens sessioncolour://<command>?s=<session id>; this appends the URL to the
# clicks file, which the session it names reads every 400 ms and answers by
# running the command. Any other URL is ignored. The file starts over once it
# passes 64 KiB: the mod reads it again from the start when it shrinks.
case "$1" in
  sessioncolour://*) ;;
  *) exit 0 ;;
esac
dir="${XDG_STATE_HOME:-$HOME/.local/state}/session-colour"
mkdir -p "$dir" || exit 1
file="$dir/clicks"
if [ -f "$file" ] && [ "$(wc -c < "$file")" -gt 65536 ]; then : > "$file"; fi
printf '%s\n' "$1" >> "$file"
