#!/usr/bin/env python3
"""Keep a recent low-res snapshot of every desktop for the SUPER+A overview.

Hyprland only renders the visible desktop, so hidden desktops cannot be captured
live. This watcher snapshots whatever desktop each monitor shows:
  - shortly after a desktop switch / window open, close or move,
  - every PERIOD seconds while you stay on a desktop,
  - immediately on SIGUSR1 (sent by the overview right before it opens).
Snapshots live in $XDG_RUNTIME_DIR/desktop-snapshots (RAM only) as
ws-<id>-<timestamp>.png. Nothing is captured while the screen is locked or while
a special (scratchpad) workspace is shown on that monitor.
"""
import glob
import json
import os
import signal
import socket
import subprocess
import threading
import time

PERIOD = 5.0
DEBOUNCE = 0.45
SCALE = "0.5"
OUT = os.path.join(os.environ.get("XDG_RUNTIME_DIR", "/tmp"), "desktop-snapshots")
TRIGGERS = ("workspacev2>>", "focusedmonv2>>", "openwindow>>", "closewindow>>",
            "movewindowv2>>", "changefloatingmode>>", "fullscreen>>")

lock = threading.Lock()
wake = threading.Event()


def hyprctl_json(*args):
    out = subprocess.run(["hyprctl", "-j", *args], capture_output=True, text=True).stdout
    try:
        return json.loads(out)
    except json.JSONDecodeError:
        return []


def screen_locked():
    return subprocess.run(["pgrep", "-x", "hyprlock"], capture_output=True).returncode == 0


def snap_all():
    with lock:
        if screen_locked():
            return
        os.makedirs(OUT, mode=0o700, exist_ok=True)
        for m in hyprctl_json("monitors"):
            if m.get("disabled"):
                continue
            ws = (m.get("activeWorkspace") or {}).get("id", 0)
            special = (m.get("specialWorkspace") or {}).get("name", "")
            if ws <= 0 or special:
                continue
            tmp = os.path.join(OUT, f".ws-{ws}.png.tmp")
            res = subprocess.run(["grim", "-o", m["name"], "-s", SCALE, "-l", "1", tmp],
                                 capture_output=True)
            if res.returncode != 0 or not os.path.exists(tmp):
                continue
            final = os.path.join(OUT, f"ws-{ws}-{time.time_ns()}.png")
            os.replace(tmp, final)
            for old in glob.glob(os.path.join(OUT, f"ws-{ws}-*.png")):
                if old != final:
                    try:
                        os.remove(old)
                    except OSError:
                        pass


def worker():
    while True:
        triggered = wake.wait(PERIOD)
        if triggered:
            time.sleep(DEBOUNCE)
            wake.clear()
        try:
            snap_all()
        except Exception:
            pass


def main():
    signal.signal(signal.SIGUSR1, lambda *_: snap_all())
    threading.Thread(target=worker, daemon=True).start()
    runtime = os.environ["XDG_RUNTIME_DIR"]
    instance = os.environ["HYPRLAND_INSTANCE_SIGNATURE"]
    with socket.socket(socket.AF_UNIX, socket.SOCK_STREAM) as sock:
        sock.connect(f"{runtime}/hypr/{instance}/.socket2.sock")
        wake.set()
        for event in sock.makefile():
            if event.startswith(TRIGGERS):
                wake.set()


if __name__ == "__main__":
    main()
