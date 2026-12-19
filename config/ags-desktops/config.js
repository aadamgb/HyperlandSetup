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

const AppIcon = (a, size) => a.icon.startsWith('/')
    ? Widget.Box({ class_name: 'file-icon', css: `min-width:${size}px;min-height:${size}px;background-size:${size}px ${size}px;background-image:url("file://${a.icon}");` })
    : Widget.Icon({ icon: a.icon, size });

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

// Sizes per distance from the selected card (0 = zoomed in the center).
const SIZES = [[820, 512], [300, 188], [200, 125]];
const OPACITY = [1, 0.85, 0.55, 0.35];
const GAP = 16;
const ANIM_MS = 260;
const ease = x => 1 - Math.pow(1 - x, 5);   // ease-out quint, like Hyprland's default curves

const sizeFor = dist => SIZES[Math.min(dist, SIZES.length - 1)];
const opacityFor = dist => OPACITY[Math.min(dist, OPACITY.length - 1)];

// One card per desktop; its picture size and opacity are animated from JS.
const Card = (d, index) => {
    const snap = snapshotFor(d.id);
    const shotProps = { class_name: snap ? 'shot' : 'shot none', css: snap ? `background-image:url("file://${snap}");` : '' };
    if (!snap) shotProps.child = Widget.Box({ hpack: 'center', vpack: 'center', hexpand: true, spacing: 10,
        children: d.apps.slice(0, 4).map(a => AppIcon(a, 34)) });
    const shot = Widget.Box(shotProps);
    const names = Widget.Label({ class_name: 'names', hexpand: true, xalign: 0, truncate: 'end',
        label: d.apps.map(a => a.name).join('  ·  ') });
    const here = Widget.Label({ class_name: 'here', label: d.active ? 'current' : '' });
    const btn = Widget.Button({
        class_name: 'desk',
        vpack: 'center',
        cursor: 'pointer',
        on_clicked: () => (selected.value === index ? goTo(d.id) : select(index)),
        child: Widget.Box({
            vertical: true,
            children: [
                shot,
                Widget.Box({
                    class_name: 'label',
                    spacing: 8,
                    children: [
                        Widget.Label({ class_name: 'num', label: `${d.id}` }),
                        ...d.apps.slice(0, 5).map(a => AppIcon(a, 16)),
                        names,
                        here,
                    ],
                }),
            ],
        }),
    });
    btn._shot = shot;
    btn._bg = snap ? `background-image:url("file://${snap}");` : '';
    btn._details = [names, here];
    btn._w = SIZES[2][0]; btn._h = SIZES[2][1]; btn._o = OPACITY[2];
    return btn;
};

const applyFrame = card => {
    card._shot.set_size_request(Math.round(card._w), Math.round(card._h));
    card.set_opacity(card._o);
};

let cards = [];
const padL = Widget.Box();
const padR = Widget.Box();
const row = Widget.Box({ class_name: 'row', vpack: 'center', spacing: GAP });
const scroller = Widget.Scrollable({
    class_name: 'carousel',
    hscroll: 'external',
    vscroll: 'never',
    hexpand: true,
    vexpand: true,
    child: Widget.Box({ vpack: 'center', children: [padL, row, padR] }),
});
const empty = Widget.Label({ class_name: 'empty', label: 'No open apps' });

// logical width of the focused monitor (the window may not be allocated yet when opening)
const viewWidth = () => {
    const m = hyprland.monitors.find(m => m.focused) || hyprland.monitors[0];
    if (m && m.width) return Math.round(((m.transform % 2) ? m.height : m.width) / (m.scale || 1));
    return scroller.get_allocated_width() || 2048;
};

// scroll offset that puts card s in the middle (pads are half a view wide)
const offsetFor = s => {
    let x = 0;
    for (let i = 0; i < s; i++) x += cards[i]._w + 2 + GAP;
    return x + (cards[s]._w + 2) / 2;
};

let animId = 0;
const animateTo = s => {
    const id = ++animId;
    const from = cards.map(c => [c._w, c._h, c._o]);
    const to = cards.map((_, i) => { const d = Math.abs(i - s); const [w, h] = sizeFor(d); return [w, h, opacityFor(d)]; });
    const adj = scroller.hadjustment;
    const startOff = adj.value;
    cards.forEach((card, i) => {
        card.toggleClassName('selected', i === s);
        for (const w of card._details) w.visible = i === s;
    });
    const t0 = GLib.get_monotonic_time();
    const frame = () => {
        if (id !== animId) return GLib.SOURCE_REMOVE;
        const k = Math.min(1, (GLib.get_monotonic_time() - t0) / 1000 / ANIM_MS);
        const e = ease(k);
        cards.forEach((card, i) => {
            card._w = from[i][0] + (to[i][0] - from[i][0]) * e;
            card._h = from[i][1] + (to[i][1] - from[i][1]) * e;
            card._o = from[i][2] + (to[i][2] - from[i][2]) * e;
            applyFrame(card);
        });
        const target = offsetFor(s);   // pads are half a view wide, so this centres card s
        adj.upper = Math.max(adj.upper, target + viewWidth() * 2);
        adj.value = startOff + (target - startOff) * e;
        return k < 1 ? GLib.SOURCE_CONTINUE : GLib.SOURCE_REMOVE;
    };
    GLib.timeout_add(GLib.PRIORITY_DEFAULT, 8, frame);
};

const select = i => { selected.value = i; animateTo(i); };

const render = () => {
    collect();
    const cur = Math.max(0, desktops.findIndex(d => d.active));
    for (const c of cards) c.destroy();
    for (const ch of row.children) row.remove(ch);
    cards = desktops.map(Card);
    if (!desktops.length) { row.add(empty); row.show_all(); return; }
    const half = Math.round(viewWidth() / 2);
    padL.set_size_request(half, 1);
    padR.set_size_request(half, 1);
    cards.forEach(c => { applyFrame(c); row.add(c); });
    row.show_all();
    selected.value = cur;
    // start from the zoomed-out state and zoom the current desktop in
    const [w, h] = SIZES[1];
    cards[cur]._w = w; cards[cur]._h = h;
    scroller.hadjustment.value = offsetFor(cur);
    animateTo(cur);
};

const move = step => {
    if (!desktops.length) return;
    select((selected.value + step + desktops.length) % desktops.length);
};
const openSelected = () => { if (desktops[selected.value]) goTo(desktops[selected.value].id); };

const content = Widget.Box({
    vertical: true,
    vpack: 'center',
    hexpand: true,
    vexpand: true,
    children: [scroller],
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


// ---- Window picker for the grouped taskbar (TaskGroups.py click N) ----------
const PICK = 'appwindows';
const TASKS_CACHE = `${GLib.get_user_runtime_dir()}/taskgroups.json`;
const pickSel = Variable(0);
let pickWins = [];
const pickList = Widget.Box({ vertical: true, class_name: 'pick-list', spacing: 2 });
const pickTitle = Widget.Label({ class_name: 'pick-title', xalign: 0 });
const PICK_W = 520;
const pickPanel = Widget.Box({
    vertical: true, class_name: 'pick-panel', hpack: 'start', vpack: 'end', vexpand: true,
    css: 'background-color: rgba(17, 18, 19, 0.98);',
    children: [pickTitle, pickList],
});
// place the picker above the clicked taskbar button (= the pointer)
const placePicker = () => {
    let x = 0;
    try { x = JSON.parse(Utils.exec('hyprctl -j cursorpos')).x; } catch (_) {}
    const m = hyprland.monitors.find(m => m.focused) || hyprland.monitors[0];
    const mx = m ? m.x : 0;
    const mw = m ? Math.round(((m.transform % 2) ? m.height : m.width) / (m.scale || 1)) : 2048;
    const left = Math.max(8, Math.min(mw - PICK_W - 8, Math.round(x - mx - PICK_W / 2)));
    pickPanel.css = `background-color: rgba(17, 18, 19, 0.98); margin-left: ${left}px; min-width: ${PICK_W}px;`;
};
const closePick = () => App.closeWindow(PICK);
const focusWin = addr => {
    Utils.execAsync(['hyprctl', 'dispatch', `hl.dsp.focus({ window = 'address:${addr}' })`]).catch(print);
    closePick();
};
const pickRender = key => {
    let groups = [];
    try { groups = JSON.parse(Utils.readFile(TASKS_CACHE) || '[]'); } catch (_) {}
    const g = groups.find(g => g.key === key);
    pickWins = g ? g.windows : [];
    pickTitle.label = g ? `${g.name}  ·  ${pickWins.length} windows` : '';
    for (const ch of pickList.children) pickList.remove(ch);
    const activeAddr = hyprland.active.client.address;
    pickWins.forEach((w, i) => {
        const row = Widget.Button({
            class_name: 'pick-row',
            cursor: 'pointer',
            on_clicked: () => focusWin(w.address),
            on_hover: () => { pickSel.value = i; },
            setup: self => self.hook(pickSel, () => self.toggleClassName('selected', pickSel.value === i)),
            child: Widget.Box({
                spacing: 12,
                children: [
                    Widget.Label({ class_name: 'pick-ws', label: `${w.workspace}` }),
                    Widget.Label({ class_name: 'pick-name', label: w.title, xalign: 0, hexpand: true,
                        truncate: 'end', max_width_chars: 60 }),
                    Widget.Label({ class_name: 'pick-here', label: w.address === activeAddr ? 'active' : '' }),
                ],
            }),
        });
        pickList.add(row);
    });
    pickList.show_all();
    pickSel.value = 0;
};
const pickWin = Widget.Window({
    name: PICK,
    anchor: ['top', 'bottom', 'left', 'right'],
    layer: 'overlay',
    exclusivity: 'ignore',
    keymode: 'exclusive',
    visible: false,
    child: Widget.EventBox({
        on_primary_click: closePick,
        on_secondary_click: closePick,
        child: Widget.Box({
            hexpand: true, vexpand: true,
            child: pickPanel,
        }),
    }),
    setup: self => {
        self.keybind('Escape', closePick);
        self.keybind('Down', () => { if (pickWins.length) pickSel.value = (pickSel.value + 1) % pickWins.length; });
        self.keybind('Up', () => { if (pickWins.length) pickSel.value = (pickSel.value - 1 + pickWins.length) % pickWins.length; });
        self.keybind('Tab', () => { if (pickWins.length) pickSel.value = (pickSel.value + 1) % pickWins.length; });
        self.keybind('Return', () => { if (pickWins[pickSel.value]) focusWin(pickWins[pickSel.value].address); });
    },
});
globalThis.openAppWindows = key => {
    const w = App.getWindow(PICK);
    if (w.visible) { closePick(); return; }
    pickRender(key);
    placePicker();
    App.openWindow(PICK);
};


// ---- Bluetooth popup (waybar bluetooth button) ------------------------------
const bluetooth = await Service.import('bluetooth');
const BT = 'btmenu';
const BT_W = 380;
const closeBt = () => App.closeWindow(BT);
const btScanning = Variable(false);

const btScan = () => {
    if (btScanning.value) return;
    btScanning.value = true;
    Utils.execAsync(['bluetoothctl', '--timeout', '12', 'scan', 'on']).catch(() => {})
        .finally(() => { btScanning.value = false; });
};

const BtRow = dev => Widget.Button({
    class_name: 'bt-row',
    cursor: 'pointer',
    on_clicked: () => {
        if (dev.paired) dev.setConnection(!dev.connected);
        else { closeBt(); Utils.execAsync(['blueman-manager']).catch(print); }
    },
    child: Widget.Box({
        spacing: 12,
        children: [
            Widget.Icon({ icon: (dev.icon_name || 'bluetooth') + '-symbolic', size: 18, class_name: 'bt-icon' }),
            Widget.Box({
                vertical: true, hexpand: true,
                children: [
                    Widget.Label({ class_name: 'bt-name', xalign: 0, truncate: 'end', label: dev.alias || dev.name || dev.address }),
                    Widget.Label({ class_name: 'bt-state', xalign: 0,
                        label: dev.connecting ? 'Connecting…'
                            : dev.connected ? 'Connected'
                            : dev.paired ? 'Paired' : 'Click to pair' }),
                ],
            }),
            Widget.Label({ class_name: 'bt-battery',
                label: dev.connected && dev.battery_percentage > 0 ? `${Math.round(dev.battery_percentage)}%` : '' }),
            Widget.Label({ class_name: dev.connected ? 'bt-action on' : 'bt-action',
                label: dev.paired ? (dev.connected ? 'Disconnect' : 'Connect') : '' }),
        ],
    }),
});

const btList = Widget.Box({ vertical: true, class_name: 'bt-list', spacing: 2 });
const btRender = () => {
    for (const ch of btList.children) btList.remove(ch);
    const devs = bluetooth.devices
        .filter(d => d.paired || d.alias || d.name)
        .sort((a, b) => (b.connected - a.connected) || (b.paired - a.paired) || String(a.alias).localeCompare(String(b.alias)));
    if (!bluetooth.enabled) btList.add(Widget.Label({ class_name: 'bt-empty', label: 'Bluetooth is off' }));
    else if (!devs.length) btList.add(Widget.Label({ class_name: 'bt-empty', label: 'No devices' }));
    else devs.forEach(d => btList.add(BtRow(d)));
    btList.show_all();
};

const btSwitch = Widget.Switch({ class_name: 'bt-switch', vpack: 'center',
    setup: self => self.hook(bluetooth, () => { self.active = bluetooth.enabled; }),
    on_activate: ({ active }) => { if (active !== bluetooth.enabled) bluetooth.enabled = active; },
});

const btPanel = Widget.Box({
    vertical: true, class_name: 'bt-panel', hpack: 'end', vpack: 'end', vexpand: true, hexpand: true,
    css: `background-color: rgba(17, 18, 19, 0.98); margin-right: 8px; min-width: ${BT_W}px;`,
    children: [
        Widget.Box({ class_name: 'bt-head', children: [
            Widget.Label({ class_name: 'bt-title', label: 'Bluetooth', xalign: 0, hexpand: true }),
            btSwitch,
        ]}),
        btList,
        Widget.Box({ class_name: 'bt-foot', spacing: 8, children: [
            Widget.Button({ class_name: 'bt-btn', cursor: 'pointer', on_clicked: btScan,
                child: Widget.Label({ setup: self => self.hook(btScanning, () => {
                    self.label = btScanning.value ? 'Scanning…' : 'Scan for devices'; }) }) }),
            Widget.Box({ hexpand: true }),
            Widget.Button({ class_name: 'bt-btn', cursor: 'pointer',
                on_clicked: () => { closeBt(); Utils.execAsync(['blueman-manager']).catch(print); },
                child: Widget.Label({ label: 'More settings' }) }),
        ]}),
    ],
});

const placeBt = () => {};   // pinned to the right edge, above the bluetooth button

const btWin = Widget.Window({
    name: BT,
    anchor: ['top', 'bottom', 'left', 'right'],
    layer: 'overlay',
    exclusivity: 'ignore',
    keymode: 'on-demand',
    visible: false,
    child: Widget.EventBox({
        on_primary_click: closeBt,
        on_secondary_click: closeBt,
        child: Widget.Box({ hexpand: true, vexpand: true, child: btPanel }),
    }),
    setup: self => {
        self.keybind('Escape', closeBt);
        self.hook(bluetooth, () => { if (self.visible) btRender(); });
    },
});

globalThis.openBluetooth = () => {
    const w = App.getWindow(BT);
    if (w.visible) { closeBt(); return; }
    btRender();
    placeBt();
    App.openWindow(BT);
};

// for testing from a shell: ags -b kdesk -r "desk.move(1)" etc.
globalThis.desk = { move, openSelected, render, get selected() { return selected.value; }, get desktops() { return desktops; },
    debug: () => { const a = scroller.hadjustment; return JSON.stringify({ viewW: scroller.get_allocated_width(), v: a.value, up: a.upper, page: a.page_size,
        padL: padL.get_allocated_width(), row: row.get_allocated_width(), cards: cards.map(c => Math.round(c._w)), off: cards.length ? offsetFor(selected.value) : 0 }); } };

App.config({
    style: `${App.configDir}/style.css`,
    windows: [win, pickWin, btWin],
});
