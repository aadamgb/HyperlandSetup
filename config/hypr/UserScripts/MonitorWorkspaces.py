#!/usr/bin/env python3
# Show a fixed workspace on each known monitor, at login and on hotplug.
# Hyprland workspace rules bind a workspace to one monitor only, so the home
# Lenovo and the work Dell can't both get workspace 2 from config alone.
# Ported to Hyprland's Lua config (0.57+) on 2026-12-18: dispatch takes hl.dsp.*
# expressions now. Pre-Lua version: ~/hypr-backup-dec18/UserScripts/MonitorWorkspaces.py
import json
import os
import socket
import subprocess

WORKSPACE_FOR = {
    "Lenovo Group Limited L15 U133MTZP": 2,  # home
    "Dell Inc. DELL P2422H 8SM0BJ3": 2,      # work center
    "Dell Inc. DELL P2422H GVCXRM3": 3,      # work right
}


def hyprctl(*args):
    return subprocess.run(["hyprctl", *args], capture_output=True, text=True).stdout


def place_workspaces():
    monitors = json.loads(hyprctl("-j", "monitors"))
    focused = next((m["name"] for m in monitors if m["focused"]), None)
    moved = False
    for m in monitors:
        ws = next((w for desc, w in WORKSPACE_FOR.items() if m["description"].startswith(desc)), None)
        if ws is not None and m["activeWorkspace"]["id"] != ws:
            hyprctl("dispatch", f"hl.dsp.focus({{ monitor = '{m['name']}' }})")
            hyprctl("dispatch", f"hl.dsp.focus({{ workspace = {ws}, on_current_monitor = true }})")
            moved = True
    if moved and focused:
        hyprctl("dispatch", f"hl.dsp.focus({{ monitor = '{focused}' }})")


def main():
    runtime = os.environ["XDG_RUNTIME_DIR"]
    instance = os.environ["HYPRLAND_INSTANCE_SIGNATURE"]
    with socket.socket(socket.AF_UNIX, socket.SOCK_STREAM) as sock:
        sock.connect(f"{runtime}/hypr/{instance}/.socket2.sock")
        place_workspaces()
        for event in sock.makefile():
            if event.startswith("monitoradded>>"):
                place_workspaces()


if __name__ == "__main__":
    main()
