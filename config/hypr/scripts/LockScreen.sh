#!/usr/bin/env bash
# /* ---- 💫 https://github.com/JaKooLit 💫 ---- */  ##

# Lock immediately; refresh the weather cache in the background afterwards
# (it used to run first and block the lock on network checks).
pidof hyprlock >/dev/null || hyprlock &
(bash "$HOME/.config/hypr/UserScripts/WeatherWrap.sh" >/dev/null 2>&1 &)
