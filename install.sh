#!/usr/bin/env bash
# Link every folder in ./config into ~/.config.
# An existing real folder is moved aside to <name>.pre-dotfiles-<timestamp>, never deleted.
# Usage: ./install.sh            link everything
#        ./install.sh hypr kitty link only these
set -euo pipefail
REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
TARGET="${XDG_CONFIG_HOME:-$HOME/.config}"
TS="$(date +%Y%m%d-%H%M%S)"
mkdir -p "$TARGET"

if [ "$#" -gt 0 ]; then apps=("$@"); else
  apps=(); for d in "$REPO"/config/*/; do apps+=("$(basename "$d")"); done
fi

for app in "${apps[@]}"; do
  src="$REPO/config/$app"; dst="$TARGET/$app"
  [ -d "$src" ] || { echo "skip $app (not in repo)"; continue; }
  if [ -L "$dst" ] && [ "$(readlink -f "$dst")" = "$(readlink -f "$src")" ]; then
    echo "ok    $app (already linked)"; continue
  fi
  if [ -e "$dst" ] || [ -L "$dst" ]; then
    mv "$dst" "$dst.pre-dotfiles-$TS"; echo "moved $dst -> $dst.pre-dotfiles-$TS"
  fi
  ln -s "$src" "$dst"; echo "link  $dst -> $src"
done

if command -v hyprctl >/dev/null 2>&1 && hyprctl version >/dev/null 2>&1; then
  hyprctl reload >/dev/null && echo "Hyprland reloaded"
fi
