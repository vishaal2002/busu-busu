#!/bin/bash
# Puts the Mac app on a disk image, next to a shortcut to Applications.
# usage: dmg.sh "path/to/Busu Busu.app" Busu-Busu.dmg
set -euo pipefail
work=$(mktemp -d)
mkdir "$work/disk" "$work/check"
ditto "$1" "$work/disk/Busu Busu.app"
ln -s /Applications "$work/disk/Applications"
# Newer Macs have a way that never mounts anything. The old one can fail there.
if diskutil image create from --help >/dev/null 2>&1; then
  diskutil image create from --format UDZO --volumeName "Busu Busu" "$work/disk" "$2"
else
  hdiutil create -volname "Busu Busu" -srcfolder "$work/disk" -format UDZO "$2"
fi
# What people get out of it has to be sealed as well as what went in.
hdiutil attach -nobrowse -readonly -mountpoint "$work/check" "$2" >/dev/null
trap 'hdiutil detach "$work/check" >/dev/null' EXIT
codesign --verify --deep --strict --verbose=1 "$work/check/Busu Busu.app"
