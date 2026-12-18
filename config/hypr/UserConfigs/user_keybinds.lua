-- ==================================================
--  KoolDots (2026)
--  Project URL: https://github.com/LinuxBeginnings
--  License: GNU GPLv3
--  SPDX-License-Identifier: GPL-3.0-or-later
-- ==================================================

-- User keybind overrides (auto-generated).
-- Add, override, or rebind keybinds with bind("MODS", "KEY", fn, opts) and unbind("MODS", "KEY").
--
-- 1. ADDING A NEW KEYBIND (combo not used by default):
--    bind("SUPER", "Z", exec_cmd("ghostty"), { description = "Launch Ghostty" })
--    bind("SUPER SHIFT", "V", exec_cmd("pavucontrol"), { description = "Audio Control" })
--
-- 2. OVERRIDING AN EXISTING COMBO WITH A DIFFERENT APP/COMMAND:
--    unbind("SUPER", "Return")
--    bind("SUPER", "Return", exec_cmd("ghostty"), { description = "Launch Ghostty" })
--
-- 3. REBINDING AN ACTION TO A NEW KEY COMBINATION:
--    unbind("SUPER", "E")
--    unbind("SUPER", "F")
--    bind("SUPER", "F", exec_cmd("$HOME/.config/hypr/scripts/LaunchFileManager.sh '$files' '$term'"), { description = "File manager" })
--    bind("SUPER", "E", exec_cmd("emacsclient -c -a 'emacs'"), { description = "Launch Emacs" })
--
-- 4. REBINDING DISPATCHERS (e.g. killactive, workspace):
--    unbind("SUPER", "Q")
--    bind("SUPER", "Q", dispatch("killactive"), { description = "Close active window" })
--
-- 5. BIND OPTIONS (locked, repeating):
--    bind("CTRL ALT", "bracketright", exec_cmd("$HOME/.config/hypr/scripts/Brightness.sh --inc"), { description = "Brightness up", repeating = true })
--    bind("", "XF86AudioMute", exec_cmd("$HOME/.config/hypr/scripts/Volume.sh --toggle"), { description = "Mute audio", locked = true })
--
-- Helper functions live in ${XDG_CONFIG_HOME:-$HOME/.config}/hypr/lua/user_keybinds_helper.lua so they can be updated separately.
local user_keybinds_helper = nil
do
  local source = (debug.getinfo(1, "S") or {}).source or ""
  local source_path = source:match("^@(.+)$")
  local source_dir = source_path and source_path:match("^(.*)/[^/]+$") or nil
  local home = os.getenv("HOME") or ""
  local candidate_paths = {
    source_dir and (source_dir .. "/../lua/user_keybinds_helper.lua") or nil,
    home ~= "" and (home .. "/.config/hypr/lua/user_keybinds_helper.lua") or nil,
    home ~= "" and (home .. "/.config/hypr/user_keybinds_helper.lua") or nil,
  }

  local tried_paths = {}
  for _, helper_path in ipairs(candidate_paths) do
    if helper_path then
      table.insert(tried_paths, helper_path)
      local f = io.open(helper_path, "r")
      if f then
        f:close()
        local loaded_ok, loaded_helpers = pcall(dofile, helper_path)
        if loaded_ok and type(loaded_helpers) == "table" and loaded_helpers.bind then
          user_keybinds_helper = loaded_helpers
          break
        end
      end
    end
  end

  if not user_keybinds_helper then
    error("Failed to load user_keybinds_helper.lua from: " .. table.concat(tried_paths, ", "))
  end
end
local exec_cmd = user_keybinds_helper.exec_cmd
local dispatch = user_keybinds_helper.dispatch
local bind = user_keybinds_helper.bind
local unbind = user_keybinds_helper.unbind

-- Converted from UserKeybinds.conf
bind("SUPER", "L", exec_cmd("$HOME/.config/hypr/scripts/LockScreen.sh"), { description = "lock screen" })

-- Directional focus with SUPER+arrows, as in the pre-Lua setup (movefocus l/r/u/d).
-- Upstream's "layout-aware" version cycles windows in dwindle, and Hyprland 0.57's
-- hl.dsp.focus({ direction }) jumps to some other window when nothing lies in that
-- direction. This picks the nearest window that is really in that direction
-- (overlapping on the other axis), then the monitor that way, else does nothing.
-- (2026-12-18)
local function xywh(t, size)
  if type(t) ~= "table" then return 0, 0 end
  if size then return tonumber(t.x or t.w or t[1]) or 0, tonumber(t.y or t.h or t[2]) or 0 end
  return tonumber(t.x or t[1]) or 0, tonumber(t.y or t[2]) or 0
end

local function box(win)
  local x, y = xywh(win.at)
  local w, h = xywh(win.size, true)
  return { l = x, t = y, r = x + w, b = y + h }
end

local function overlap(a1, a2, b1, b2)
  return math.min(a2, b2) - math.max(a1, b1)
end

-- distance from a to b along dir, and overlap on the other axis
local function relation(a, b, dir)
  if dir == "right" then return b.l - a.r, overlap(a.t, a.b, b.t, b.b) end
  if dir == "left"  then return a.l - b.r, overlap(a.t, a.b, b.t, b.b) end
  if dir == "down"  then return b.t - a.b, overlap(a.l, a.r, b.l, b.r) end
  return a.t - b.b, overlap(a.l, a.r, b.l, b.r) -- up
end

local function monitor_box(m)
  local x = tonumber(m.x) or select(1, xywh(m.position)) or 0
  local y = tonumber(m.y) or select(2, xywh(m.position)) or 0
  local s = tonumber(m.scale) or 1
  return { l = x, t = y, r = x + (tonumber(m.width) or 0) / s, b = y + (tonumber(m.height) or 0) / s }
end

local function focus_monitor_towards(dir)
  local cur = hl.get_active_monitor and hl.get_active_monitor()
  if not cur then return end
  local a, best, best_d = monitor_box(cur), nil, nil
  for _, m in ipairs(hl.get_monitors and hl.get_monitors() or {}) do
    if m.name ~= cur.name and m.enabled ~= false then
      local d, ov = relation(a, monitor_box(m), dir)
      if d >= -1 and ov > 0 and (not best_d or d < best_d) then best, best_d = m, d end
    end
  end
  if best then hl.dispatch(hl.dsp.focus({ monitor = best.name })) end
end

local function smart_focus(dir)
  local active = hl.get_active_window and hl.get_active_window()
  if not active or not active.workspace then return focus_monitor_towards(dir) end
  local a, best, best_key = box(active), nil, nil
  for _, w in ipairs(hl.get_windows({ workspace = active.workspace.id }) or {}) do
    if w.address ~= active.address and w.mapped and not w.hidden then
      local d, ov = relation(a, box(w), dir)
      if d >= -1 and ov > 0 then
        -- nearest first, then most recently focused, then largest shared edge
        local key = { d, tonumber(w.focus_history_id) or 1e9, -ov }
        local better = not best_key
          or key[1] < best_key[1]
          or (key[1] == best_key[1] and (key[2] < best_key[2]
          or (key[2] == best_key[2] and key[3] < best_key[3])))
        if better then best, best_key = w, key end
      end
    end
  end
  if best then
    hl.dispatch(hl.dsp.focus({ window = "address:" .. best.address }))
  else
    focus_monitor_towards(dir)
  end
end

USER_SMART_FOCUS = smart_focus -- callable via: hyprctl eval 'USER_SMART_FOCUS("left")'
for _, dir in ipairs({ "left", "right", "up", "down" }) do
  unbind("SUPER", dir)
  bind("SUPER", dir, function() smart_focus(dir) end, { description = "focus " .. dir })
end

-- Close the power menu (wlogout) when clicking outside its buttons. wlogout has
-- no click-outside handling and its layer covers the whole screen, so this
-- non-consuming left-click bind (clicks still reach apps) checks for the wlogout
-- layer and closes it when the click lands in the margins around the cards.
-- Margins are read from ~/.config/wlogout/.theme_flags. (2026-12-18)
local function wlogout_margins()
  local m = { L = 0, R = 0, T = 0, B = 0 }
  local f = io.open((os.getenv("HOME") or "") .. "/.config/wlogout/.theme_flags", "r")
  if f then
    local flags = f:read("*a") or ""
    f:close()
    for k, v in flags:gmatch("%-([LRTB])%s+(%d+)") do m[k] = tonumber(v) end
  end
  return m
end

local function is_wlogout(pid)
  local f = pid and io.open("/proc/" .. tostring(pid) .. "/comm", "r")
  if not f then return false end
  local comm = (f:read("*l") or "")
  f:close()
  return comm == "wlogout"
end

local function wlogout_click_outside()
  for _, layer in ipairs(hl.get_layers and hl.get_layers({ namespace = "gtk-layer-shell" }) or {}) do
    if layer.mapped ~= false and is_wlogout(layer.pid) then
      local cur = hl.get_cursor_pos and hl.get_cursor_pos()
      local cx, cy = tonumber(cur and (cur.x or cur[1])), tonumber(cur and (cur.y or cur[2]))
      if not cx then return end
      local m = wlogout_margins()
      local inside = cx >= layer.x + m.L and cx <= layer.x + layer.w - m.R
                 and cy >= layer.y + m.T and cy <= layer.y + layer.h - m.B
      if not inside then hl.dispatch(hl.dsp.exec_cmd("pkill -x wlogout")) end
      return
    end
  end
end
USER_WLOGOUT_CLICK = wlogout_click_outside -- test: hyprctl eval 'USER_WLOGOUT_CLICK()'
hl.bind("mouse:272", wlogout_click_outside, { non_consuming = true, description = "close power menu on outside click" })

-- SUPER+D: apps-only launcher with the minimal theme (no drun/files/run/window tabs).
-- Press again to close. (2026-12-18)
local LAUNCHER = "pkill -x rofi || rofi -show drun -config $HOME/.config/hypr/rofi/launcher-minimal.rasi"
unbind("SUPER", "D")
bind("SUPER", "D", exec_cmd(LAUNCHER), { description = "app launcher" })

-- SUPER+A: desktop overview (current desktop large, other occupied desktops as previews),
-- AGS instance "kdesk"; snapshots from UserScripts/DesktopSnapshots.py.
-- Starts it on first use if it is not running yet. (2026-12-18)
local DESKTOPS = "ags -b kdesk -r 'openOverview()' || (setsid -f ags -b kdesk -c $HOME/.config/ags-desktops/config.js && sleep 1.5 && ags -b kdesk -r 'openOverview()')"
unbind("SUPER", "A")
bind("SUPER", "A", exec_cmd(DESKTOPS), { description = "desktop switcher" })
