# dotfiles

Hyprland desktop on Ubuntu 24.04: KooL's Hyprland-Dots v2.3.28 (Lua config, Hyprland 0.57+)
plus my own changes.

## New laptop

1. Install the base system with JaKooLit's [Ubuntu-Hyprland](https://github.com/JaKooLit/Ubuntu-Hyprland)
   installer (packages, fonts, waybar, rofi, swww, ...).
2. Clone and link:
   ```bash
   git clone git@github.com:aadamgb/HyperlandSetup.git ~/dotfiles
   ~/dotfiles/install.sh
   ```
   Existing folders in `~/.config` are moved to `<name>.pre-dotfiles-<timestamp>`, never deleted.
3. Log out and back in so startup apps run.

## Machine-specific bits to check on another laptop

- `config/hypr/UserConfigs/monitors.lua`, `workspaces.lua`, `UserScripts/MonitorWorkspaces.py`: this laptop's panel and my Dell / Lenovo monitors.
- `config/hypr/UserConfigs/user_env.lua`: NVIDIA PRIME offload variables (hybrid-GPU laptops only).
- `config/hypr/scripts/Brightness.sh`: picks the real backlight on hybrid-GPU laptops.

## My customizations (where they live)

- Keybinds: `config/hypr/UserConfigs/user_keybinds.lua`
- Settings restored from the pre-Lua setup (es keyboard, VRR, master layout, gestures): `UserConfigs/user_settings.lua`
- Window rules (ignore app maximize requests): `UserConfigs/user_window_rules.lua`
- Waybar: colored workspace icons + icon taskbar in `config/hypr/waybar/UserModules`, bottom-bar styling at the end of `waybar/style/Retro-Simple-Style.css`
- Top bar (static modules, CPU temp from coretemp) + calendar popup: `config/ags-calendar/` (ags -b kcal), started from `UserConfigs/user_startup.lua`
- Desktop overview (SUPER+A: current desktop large, other occupied desktops as previews): `config/ags-desktops/` (ags -b kdesk) + snapshot watcher `config/hypr/UserScripts/DesktopSnapshots.py` (snapshots in $XDG_RUNTIME_DIR, RAM only)
- Grouped taskbar (one button per app, window picker when an app has several windows): `config/hypr/UserScripts/TaskGroups.py` + `custom/app#N` in waybar UserModules + picker in `config/ags-desktops/`
- Own scripts: `UserScripts/WorkLayout.sh`, `scripts/mrs_layout.sh`, `UserScripts/MonitorWorkspaces.py`

## Outside ~/.config

- `~/.icons/default/index.theme` with `Inherits=Bibata-Modern-Ice`, so apps without cursor env vars use Bibata too:
  ```bash
  mkdir -p ~/.icons/default && printf '[Icon Theme]\nInherits=Bibata-Modern-Ice\n' > ~/.icons/default/index.theme
  ```

Not included: `~/.config/nvim` (it is its own git repo).
