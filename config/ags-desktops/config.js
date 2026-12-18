// Desktop overview (SUPER+A): the current desktop large in the center, the other
// desktops that have windows as smaller previews below. Only occupied desktops.
// Previews come from ~/.config/hypr/UserScripts/DesktopSnapshots.py (RAM only).
// Run:    ags -b kdesk -c ~/.config/ags-desktops/config.js
// Toggle: ags -b kdesk -r 'openOverview()'   (takes a fresh snapshot first)
// Keys: Left/Right or Tab/Shift+Tab move, Enter opens, 1-9/0 jump, Esc closes.
// Clicking outside the cards closes it.
import GLib from 'gi://GLib';
import Gio from 'gi://Gio';
const hyprland = await Service.import('hyprland');
const applications = await Service.import('applications');

const NAME = 'desktops';
const MAX_APPS = 4;

const close = () => App.closeWindow(NAME);
const goTo = id => {
    Utils.execAsync(['hyprctl', 'dispatch', `hl.dsp.focus({ workspace = ${id} })`]).catch(print);
    close();
};

const appFor = cls => {
    const c = (cls || '').toLowerCase();
    const last = c.split('.').pop();
    const list = applications.list;
    const app =
        list.find(a => (a.wm_class || '').toLowerCase() === c) ||
        list.find(a => (a.desktop || '').toLowerCase().replace(/\.desktop$/, '') === c) ||
        list.find(a => (a.wm_class || '').toLowerCase() === last) ||
        list.find(a => (a.desktop || '').toLowerCase().replace(/\.desktop$/, '').split('.').pop() === last) ||
        list.find(a => (a.name || '').toLowerCase().includes(last.replace(/_.*$/, '')));
    const iconName = app && app.icon_name;
    const isFile = n => typeof n === 'string' && n.startsWith('/') && GLib.file_test(n, GLib.FileTest.EXISTS);
    const icon = isFile(iconName) ? iconName
        : (iconName && Utils.lookUpIcon(iconName)) ? iconName
        : Utils.lookUpIcon(cls) ? cls
        : Utils.lookUpIcon(last) ? last : 'application-x-executable';
    return { icon, name: app ? app.name : cls };
};

const selected = Variable(0);
let desktops = [];   // [{ id, apps: [{icon,name,count}], active }]

const collect = () => {
    const activeId = hyprland.active.workspace.id;
    const byWs = new Map();
    for (const c of hyprland.clients) {
        const id = Number(c.workspace && c.workspace.id);
        const wsName = String((c.workspace && c.workspace.name) || '');
        if (!Number.isInteger(id) || id <= 0 || wsName.startsWith('special') || c.mapped === false) continue;
        if (!byWs.has(id)) byWs.set(id, new Map());
        const apps = byWs.get(id);
        const key = c.class || c.initialClass || '?';
        apps.set(key, (apps.get(key) || 0) + 1);
    }
    desktops = [...byWs.entries()].sort((a, b) => a[0] - b[0]).map(([id, apps]) => ({
        id,
        active: id === activeId,
        apps: [...apps.entries()].map(([cls, count]) => ({ ...appFor(cls), count })),
    }));
};

const SNAP_DIR = `${GLib.get_user_runtime_dir()}/desktop-snapshots`;
const BIG_W = 1060, BIG_H = 662;      // 16:10, current desktop
const SMALL_W = 250, SMALL_H = 156;   // other desktops

const snapshotFor = id => {
    try {
        const dir = Gio.File.new_for_path(SNAP_DIR);
        const it = dir.enumerate_children('standard::name', Gio.FileQueryInfoFlags.NONE, null);
        let best = null, info;
        while ((info = it.next_file(null))) {
            const n = info.get_name();
            const m = n.match(/^ws-(\d+)-(\d+)\.png$/);
            if (m && Number(m[1]) === id && (!best || m[2] > best.ts)) best = { ts: m[2], path: `${SNAP_DIR}/${n}` };
        }
        return best && best.path;
    } catch (_) { return null; }
};

const AppIcon = (a, size) => a.icon.startsWith('/')
    ? Widget.Box({ class_name: 'file-icon', css: `min-width:${size}px;min-height:${size}px;background-size:${size}px ${size}px;background-image:url("file://${a.icon}");` })
    : Widget.Icon({ icon: a.icon, size });

const Preview = (d, index, big) => {
    const w = big ? BIG_W : SMALL_W, h = big ? BIG_H : SMALL_H;
    const snap = snapshotFor(d.id);
    const shotProps = {
        class_name: snap ? 'shot' : 'shot none',
        css: `min-width:${w}px;min-height:${h}px;` + (snap ? `background-image:url("file://${snap}");` : ''),
    };
    if (!snap) shotProps.child = Widget.Box({ hpack: 'center', vpack: 'center', hexpand: true, spacing: 10,
        children: d.apps.slice(0, 4).map(a => AppIcon(a, big ? 48 : 28)) });
    const shot = Widget.Box(shotProps);
    const label = Widget.Box({
        class_name: 'label',
        spacing: 8,
        children: [
            Widget.Label({ class_name: 'num', label: `${d.id}` }),
            ...d.apps.slice(0, big ? 6 : 4).map(a => AppIcon(a, big ? 20 : 16)),
            Widget.Label({ class_name: 'names', hexpand: true, xalign: 0, truncate: 'end',
                label: big ? d.apps.map(a => a.name).join('  ·  ') : '' }),
            Widget.Label({ class_name: 'here', label: d.active ? 'current' : '' }),
        ],
    });
    return Widget.Button({
        class_name: big ? 'desk big' : 'desk small',
        cursor: 'pointer',
        on_clicked: () => goTo(d.id),
        on_hover: () => { selected.value = index; },
        setup: self => self.hook(selected, () => self.toggleClassName('selected', selected.value === index)),
        child: Widget.Box({ vertical: true, children: [shot, label] }),
    });
};

const bigSlot = Widget.Box({ hpack: 'center' });
const smallRow = Widget.Box({ class_name: 'small-row', hpack: 'center', spacing: 14 });
const empty = Widget.Label({ class_name: 'empty', label: 'No open apps' });

const render = () => {
    collect();
    let cur = desktops.findIndex(d => d.active);
    if (cur < 0) cur = 0;
    selected.value = cur;
    if (!desktops.length) { bigSlot.child = empty; smallRow.children = []; return; }
    bigSlot.child = Preview(desktops[cur], cur, true);
    smallRow.children = desktops.map((d, i) => i === cur ? null : Preview(d, i, false)).filter(Boolean);
};

const move = step => {
    if (!desktops.length) return;
    selected.value = (selected.value + step + desktops.length) % desktops.length;
};
const openSelected = () => { if (desktops[selected.value]) goTo(desktops[selected.value].id); };

const content = Widget.Box({
    vertical: true,
    hpack: 'center',
    vpack: 'center',
    hexpand: true,
    vexpand: true,
    spacing: 22,
    children: [
        bigSlot,
        smallRow,
        Widget.Label({ class_name: 'hint', hpack: 'center', label: '←/→ move   Enter open   1–9 jump   Esc close' }),
    ],
});

const win = Widget.Window({
    name: NAME,
    class_name: 'desktops-window',
    css: 'background-color: rgba(8, 8, 9, 0.82);',
    anchor: ['top', 'bottom', 'left', 'right'],
    layer: 'overlay',
    exclusivity: 'ignore',
    keymode: 'exclusive',
    visible: false,
    child: Widget.EventBox({
        on_primary_click: close,          // click on the backdrop closes
        on_secondary_click: close,
        child: Widget.Box({ class_name: 'backdrop', hexpand: true, vexpand: true, css: 'background-color: rgba(8, 8, 9, 0.82);', child: content }),
    }),
    setup: self => {
        self.keybind('Escape', close);
        self.keybind('Right', () => move(1));
        self.keybind('Left', () => move(-1));
        self.keybind('Tab', () => move(1));
        self.keybind(['SHIFT'], 'ISO_Left_Tab', () => move(-1));
        self.keybind('Return', openSelected);
        self.keybind('KP_Enter', openSelected);
        for (const n of [1, 2, 3, 4, 5, 6, 7, 8, 9, 0])
            self.keybind(`${n}`, () => goTo(n === 0 ? 10 : n));
        self.hook(App, (_, name, visible) => { if (name === NAME && visible) render(); }, 'window-toggled');
    },
});

// Open: take a fresh snapshot of the visible desktop(s) first, then show.
globalThis.openOverview = async () => {
    if (App.getWindow(NAME).visible) { close(); return; }
    await Utils.execAsync(['pkill', '-USR1', '-f', 'DesktopSnapshots.py']).catch(() => {});
    await new Promise(r => setTimeout(r, 260));
    App.openWindow(NAME);
};

// for testing from a shell: ags -b kdesk -r "desk.move(1)" etc.
globalThis.desk = { move, openSelected, render, get selected() { return selected.value; }, get desktops() { return desktops; } };

App.config({
    style: `${App.configDir}/style.css`,
    windows: [win],
});
