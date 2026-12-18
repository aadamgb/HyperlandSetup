#!/usr/bin/env bash
# Tiled MRS layout for Hyprland (dwindle).
#   Gazebo GUI present: [Gazebo 75% / RViz 25%] | tmux   (left/right 50/50)
#   Headless:           RViz | tmux                       (50/50)
#
# Ported to Hyprland's Lua config (0.57+) on 2026-12-18: `hyprctl dispatch` takes
# hl.dsp.* expressions now. Pre-Lua version: ~/hypr-backup-dec18/scripts/mrs_layout.sh

GZ_CLASS="${GZ_CLASS:-^Gazebo GUI$}"
RVIZ_CLASS="${RVIZ_CLASS:-^rviz2$}"
RVIZ_TIMEOUT="${RVIZ_TIMEOUT:-180}"  # s to wait for RViz
GZ_TIMEOUT="${GZ_TIMEOUT:-60}"       # s to wait for Gazebo after RViz; none = headless
GZ_FRAC="${GZ_FRAC:-0.60}"           # Gazebo's share of the left column height

find_win() {  # class regex -> address
  hyprctl clients -j | jq -r --arg c "$1" \
    '[.[] | select(.class | test($c))][0].address // empty'
}

wait_for() {  # class timeout -> address
  local t=0 a
  while (( t < $2 )); do
    a=$(find_win "$1"); [[ -n $a ]] && { echo "$a"; return 0; }
    sleep 1; ((t++))
  done
  return 1
}

term_addr() {  # the kitty window this tmux session is attached in
  local clients pid addr
  clients=$(hyprctl clients -j)
  for pid in $(tmux list-clients -t "$(tmux display -p '#S')" -F '#{client_pid}' 2>/dev/null); do
    while (( pid > 1 )); do
      addr=$(jq -r --argjson p "$pid" '[.[] | select(.pid == $p)][0].address // empty' <<<"$clients")
      [[ -n $addr ]] && { echo "$addr"; return; }
      pid=$(ps -o ppid= -p "$pid" | tr -d ' ')
    done
  done
  hyprctl activewindow -j | jq -r .address   # fallback: focused window
}

win_size() {  # address -> "w h"
  hyprctl clients -j | jq -r --arg a "$1" \
    '.[] | select(.address == $a) | "\(.size[0]) \(.size[1])"'
}

ensure_tiled() {  # address
  local f
  f=$(hyprctl clients -j | jq -r --arg a "$1" '.[] | select(.address == $a) | .floating')
  [[ $f == true ]] && hyprctl dispatch "hl.dsp.window.float({ window = 'address:$1', action = 'off' })" >/dev/null
}

insert_next_to() {  # window target direction(l/r/u/d)
  ensure_tiled "$1"
  hyprctl eval "
hl.dispatch(hl.dsp.window.move({ window = 'address:$1', workspace = 'special:mrs', follow = false }))
hl.dispatch(hl.dsp.focus({ window = 'address:$2' }))
hl.dispatch(hl.dsp.layout('preselect $3'))
hl.dispatch(hl.dsp.window.move({ window = 'address:$1', workspace = $WS, follow = false }))
" >/dev/null
}

# --- main -------------------------------------------------------------------

TERM_ADDR=$(term_addr)
WS=$(hyprctl clients -j | jq -r --arg a "$TERM_ADDR" '.[] | select(.address == $a) | .workspace.id')
ensure_tiled "$TERM_ADDR"

RV=$(wait_for "$RVIZ_CLASS" "$RVIZ_TIMEOUT") || { echo "RViz not found" >&2; exit 1; }

# if Gazebo is already up, park it so it doesn't affect the RViz split
GZ=$(find_win "$GZ_CLASS")
if [[ -n $GZ ]]; then
  ensure_tiled "$GZ"
  hyprctl dispatch "hl.dsp.window.move({ window = 'address:$GZ', workspace = 'special:mrs', follow = false })" >/dev/null
fi

insert_next_to "$RV" "$TERM_ADDR" r         # RViz | tmux

[[ -z $GZ ]] && GZ=$(wait_for "$GZ_CLASS" "$GZ_TIMEOUT")
if [[ -n $GZ ]]; then
  insert_next_to "$GZ" "$RV" u               # Gazebo above RViz
  sleep 0.5                                  # let dwindle settle
  ensure_tiled "$GZ"

  read -r _ GH < <(win_size "$GZ")
  read -r _ RH < <(win_size "$RV")
  DELTA=$(awk "BEGIN{print int(($GH + $RH) * $GZ_FRAC - $GH)}")
  echo "Gazebo h=$GH, RViz h=$RH -> resize by $DELTA"
  hyprctl eval "
hl.dispatch(hl.dsp.focus({ window = 'address:$GZ' }))
hl.dispatch(hl.dsp.window.resize({ x = 0, y = $DELTA, relative = true }))
"
fi

hyprctl dispatch "hl.dsp.focus({ window = 'address:$TERM_ADDR' })" >/dev/null
