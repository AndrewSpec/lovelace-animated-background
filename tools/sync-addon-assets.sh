#!/usr/bin/env bash
# Keep the add-on image assets identical to the repository sources.
set -euo pipefail
root="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
dest="$root/addon/assets"
check=0
[[ "${1:-}" == "--check" ]] && check=1

copy() {
  local src="$1" dst="$2"
  if ((check)); then
    cmp -s "$src" "$dst" || { printf 'out of sync: %s\n' "$dst" >&2; exit 1; }
  else
    mkdir -p "$(dirname "$dst")"
    cp -f "$src" "$dst"
  fi
}

for name in install.sh update_videos.sh sources.json lovelace.yaml lovelace-cielo.yaml configuration-snippet.yaml automation.yaml; do
  copy "$root/haos/$name" "$dest/haos/$name"
done
copy "$root/dist/animated-background.js" "$dest/dist/animated-background.js"
((check)) || printf 'add-on assets synced\n'
