#!/usr/bin/env python3
"""Grouped taskbar for waybar: one button per app instead of one per window.

  TaskGroups.py watch      daemon: listens to Hyprland events, writes the groups
                           to $XDG_RUNTIME_DIR/taskgroups.json, signals waybar
  TaskGroups.py slot N     waybar custom module N: prints JSON for the Nth app
  TaskGroups.py click N    focus the app's window, or open the window picker
                           (AGS instance "kdesk") when it has several windows

Windows on special (scratchpad) workspaces, like the drop-down terminal, are
left out.
"""
import html
import json
import os
import socket
import subprocess
import sys
import time

CACHE = os.path.join(os.environ.get("XDG_RUNTIME_DIR", "/tmp"), "taskgroups.json")
SIGNAL = "RTMIN+10"
TRIGGERS = ("openwindow>>", "closewindow>>", "movewindowv2>>", "windowtitlev2>>",
            "activewindowv2>>")

# substring of the window class (lowercase) -> (name, glyph, color)
APPS = [
    ("claude", "Claude", "✻", "#D97757"),
    ("firefox", "Firefox", "\U000f0239", "#FF7139"),
    ("kitty", "Terminal", "", "#A6E3A1"),
    ("obsidian", "Obsidian", "\U000f14e7", "#A882FF"),
    ("teams", "Teams", "\U000f02bb", "#7B83EB"),
    ("code", "VS Code", "\U000f0a1e", "#3FA7F5"),
    ("codium", "VSCodium", "\U000f0a1e", "#3FA7F5"),
    ("thunar", "Files", "", "#E5C07B"),
    ("nautilus", "Files", "", "#E5C07B"),
    ("steam", "Steam", "\U000f04d3", "#66C0F4"),
    ("zotero", "Zotero", "\U000f0219", "#CC2936"),
    ("thunderbird", "Thunderbird", "\U000f01ee", "#3A8FE0"),
    ("rviz", "RViz", "\U000f0379", "#61AFEF"),
    ("gazebo", "Gazebo", "\U000f02d6", "#E06C75"),
    ("gz-sim", "Gazebo", "\U000f02d6", "#E06C75"),
]
DEFAULT_GLYPH, DEFAULT_COLOR = "\U000f05af", "#9a9590"


def describe(cls):
    low = cls.lower()
    for key, name, glyph, color in APPS:
        if key in low:
            return name, glyph, color
    base = cls.split(".")[-1].replace("_", " ").replace("-", " ").strip() or cls
    return base[:1].upper() + base[1:], DEFAULT_GLYPH, DEFAULT_COLOR


def clients():
    out = subprocess.run(["hyprctl", "-j", "clients"], capture_output=True, text=True).stdout
    try:
        return json.loads(out)
    except json.JSONDecodeError:
        return []


def active_address():
    out = subprocess.run(["hyprctl", "-j", "activewindow"], capture_output=True, text=True).stdout
    try:
        return json.loads(out).get("address", "")
    except json.JSONDecodeError:
        return ""


def build():
    groups, order = {}, []
    for c in sorted(clients(), key=lambda c: c.get("pid", 0)):   # stable: launch order
        ws = c.get("workspace") or {}
        if ws.get("id", 0) <= 0 or str(ws.get("name", "")).startswith("special"):
            continue
        if not c.get("mapped", True) or c.get("hidden"):
            continue
        cls = c.get("class") or c.get("initialClass") or "?"
        name, glyph, color = describe(cls)
        key = name.lower()
        if key not in groups:
            groups[key] = {"key": key, "cls": cls, "name": name, "glyph": glyph,
                           "color": color, "windows": []}
            order.append(key)
        groups[key]["windows"].append({
            "address": c["address"], "title": c.get("title") or name,
            "workspace": ws.get("id"), "class": cls,
        })
    return [groups[k] for k in order]


def write_cache(data):
    tmp = CACHE + ".tmp"
    with open(tmp, "w") as f:
        json.dump(data, f)
    os.replace(tmp, CACHE)


def read_cache():
    try:
        with open(CACHE) as f:
            return json.load(f)
    except (OSError, json.JSONDecodeError):
        return []


def watch():
    last = None
    def refresh():
        nonlocal last
        data = build()
        if data != last:
            write_cache(data)
            last = data
            subprocess.run(["pkill", f"-{SIGNAL}", "-x", "waybar"], capture_output=True)
    refresh()
    runtime = os.environ["XDG_RUNTIME_DIR"]
    instance = os.environ["HYPRLAND_INSTANCE_SIGNATURE"]
    with socket.socket(socket.AF_UNIX, socket.SOCK_STREAM) as sock:
        sock.connect(f"{runtime}/hypr/{instance}/.socket2.sock")
        for event in sock.makefile():
            if event.startswith(TRIGGERS):
                time.sleep(0.05)
                refresh()


def slot(n):
    groups = read_cache()
    if n >= len(groups):
        print(json.dumps({"text": "", "class": "empty"}, ensure_ascii=False))
        return
    g = groups[n]
    count = len(g["windows"])
    badge = f"  <span size='small' alpha='60%'>{count}</span>" if count > 1 else ""
    text = (f"<span color='{g['color']}' size='13pt' rise='-1500'>{g['glyph']}</span>  "
            f"{html.escape(g['name'])}{badge}")
    tip = "\n".join(f"[{w['workspace']}] {w['title']}" for w in g["windows"])
    print(json.dumps({"text": text, "tooltip": tip,
                      "class": "multi" if count > 1 else "single"}, ensure_ascii=False))


def click(n):
    groups = read_cache()
    if n >= len(groups):
        return
    g = groups[n]
    if len(g["windows"]) == 1:
        addr = g["windows"][0]["address"]
        subprocess.run(["hyprctl", "dispatch", f"hl.dsp.focus({{ window = 'address:{addr}' }})"],
                       capture_output=True)
        return
    arg = json.dumps(g["key"])
    cmd = f"openAppWindows({arg})"
    if subprocess.run(["ags", "-b", "kdesk", "-r", cmd], capture_output=True).returncode != 0:
        subprocess.Popen(["setsid", "-f", "ags", "-b", "kdesk", "-c",
                          os.path.expanduser("~/.config/ags-desktops/config.js")])
        time.sleep(1.5)
        subprocess.run(["ags", "-b", "kdesk", "-r", cmd], capture_output=True)


if __name__ == "__main__":
    mode = sys.argv[1] if len(sys.argv) > 1 else "watch"
    if mode == "watch":
        watch()
    elif mode == "slot":
        slot(int(sys.argv[2]))
    elif mode == "click":
        click(int(sys.argv[2]))
