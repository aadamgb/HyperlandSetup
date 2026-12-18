#!/usr/bin/env bash
# Open the work session layout:
#   eDP-1 (left, laptop)  ws1: Teams
#   DP-3  (middle Dell)   ws2: kitty
#   DP-4  (right Dell)    ws3: Claude | Obsidian (top) / Firefox (bottom)
# Apps that are already running are moved to their workspace instead of relaunched.
#
# All missing apps are launched at once; each window is then moved to its workspace as
# it maps. [workspace N] exec rules are not used: they match by PID, and snap /
# electron apps fork, so the rule is lost and the window lands on the focused workspace.
#
# Ported to Hyprland's Lua config (0.57+) on 2026-12-18: `hyprctl dispatch` now takes
# hl.dsp.* expressions and `hyprctl keyword` is gone (use `hyprctl eval`).
# Pre-Lua version: ~/hypr-backup-dec18/UserScripts/WorkLayout.sh

MID='desc:Dell Inc. DELL P2422H 8SM0BJ3'
RIGHT='desc:Dell Inc. DELL P2422H GVCXRM3'

d() { hyprctl dispatch "$1" >/dev/null; }   # d '<hl.dsp expression>'

hyprctl eval "
hl.workspace_rule({ workspace = '1', monitor = 'eDP-1' })
hl.workspace_rule({ workspace = '2', monitor = '$MID' })
hl.workspace_rule({ workspace = '3', monitor = '$RIGHT' })
hl.dispatch(hl.dsp.workspace.move({ workspace = 1, monitor = 'eDP-1' }))
hl.dispatch(hl.dsp.workspace.move({ workspace = 2, monitor = '$MID' }))
hl.dispatch(hl.dsp.workspace.move({ workspace = 3, monitor = '$RIGHT' }))
" >/dev/null 2>&1

# New tiles always go right/bottom (not wherever the mouse happens to be)
old_split=$(hyprctl getoption dwindle:force_split -j | jq -r '.int')
hyprctl eval "hl.config({ dwindle = { force_split = 2 } })" >/dev/null
trap 'hyprctl eval "hl.config({ dwindle = { force_split = ${old_split:-0} } })" >/dev/null' EXIT

addr_of() { # first window address (not on a special workspace) whose class matches $1
  hyprctl clients -j | jq -r --arg c "$1" \
    '[.[] | select(.workspace.id > 0 and (.class | test($c)))][0].address // empty'
}

wait_for() { # wait up to 30 s for a window of class $1
  for _ in $(seq 150); do
    a=$(addr_of "$1"); [ -n "$a" ] && { echo "$a"; return; }
    sleep 0.2
  done
}

launch() { # launch <class-regex> <command>: start the app unless it is already running
  [ -z "$(addr_of "$1")" ] && d "hl.dsp.exec_cmd('$2')"
}

place() { # place <class-regex> <workspace> [anchor-class-regex]
  local a; a=$(wait_for "$1")
  [ -z "$a" ] && return
  sleep 0.3 # let a freshly mapped window settle before moving it
  d "hl.dsp.focus({ workspace = $2 })"
  # windows map on whatever workspace was focused when they appeared; pull it over
  d "hl.dsp.window.move({ window = 'address:$a', workspace = $2 })"
  # (re)tile it next to the anchor window: dwindle inserts new tiles beside the
  # focused window, and apps like Claude steal focus back while others start up
  local anchor; [ -n "$3" ] && anchor=$(addr_of "$3")
  d "hl.dsp.window.float({ window = 'address:$a', action = 'on' })"
  [ -n "$anchor" ] && d "hl.dsp.focus({ window = 'address:$anchor' })"
  d "hl.dsp.window.float({ window = 'address:$a', action = 'off' })"
  d "hl.dsp.focus({ window = 'address:$a' })"
}

# Start everything that is missing at once, then place windows as they appear
launch '^teams-for-linux'        teams-for-linux
launch '^kitty$'                 kitty
launch '^com\.anthropic\.Claude$' claude-desktop
launch 'obsidian'                obsidian
launch '^firefox'                firefox

place '^teams-for-linux' 1
place '^kitty$'          2

# Right screen: order matters for the dwindle split
# Claude (full) -> Obsidian splits it to the right -> Firefox splits Obsidian below
place '^com\.anthropic\.Claude$' 3
place 'obsidian'                 3 '^com\.anthropic\.Claude$'
place '^firefox'                 3 'obsidian'

d "hl.dsp.focus({ monitor = '$MID' })"
