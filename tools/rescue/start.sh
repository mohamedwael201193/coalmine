#!/bin/sh
# Starts the guided Coalmine rescue tool with the ready build for this computer (macOS or Linux).
d="$(cd "$(dirname "$0")" && pwd)"
case "$(uname -s)-$(uname -m)" in
  Darwin-arm64) exec "$d/bin/rescue-macos-apple" "$@" ;;
  Darwin-*) exec "$d/bin/rescue-macos-intel" "$@" ;;
  Linux-x86_64 | Linux-amd64) exec "$d/bin/rescue-linux-x64" "$@" ;;
  *) echo "No ready build for $(uname -sm). With Go installed: cd \"$d\" && go run ." ; exit 1 ;;
esac
