-- ==================================================
--  KoolDots (2026)
--  Project URL: https://github.com/LinuxBeginnings
--  License: GNU GPLv3
--  SPDX-License-Identifier: GPL-3.0-or-later
-- ==================================================

-- User settings overrides (auto-generated).
-- This file is intentionally split from other user overrides.
-- Add only user-specific Lua overrides here.
-- Example:
-- hl.config({ general = { gaps_in = 4, gaps_out = 8 } })

-- Source reference from UserSettings.conf (hyprlang):
-- misc {
-- on_focus_under_fullscreen = 2
-- }

-- ---------------------------------------------------------------
-- Restored from the pre-Lua setup (v2.3.20 SystemSettings.conf +
-- UserSettings.conf), ported 2026-12-18. Upstream defaults differ.
-- ---------------------------------------------------------------
hl.config({
  input = {
    kb_layout = "es",
  },
  master = {
    new_status = "master",
    new_on_top = true,
    mfact = 0.5,
  },
  gestures = {
    workspace_swipe_distance = 500,
    workspace_swipe_forever = true,
  },
  misc = {
    vrr = 2,
    on_focus_under_fullscreen = 2,
  },
})

-- SUPER+<n> on the desktop you are already on does nothing (no jump back to the
-- previous desktop). (2026-12-18)
hl.config({ binds = { workspace_back_and_forth = false } })
