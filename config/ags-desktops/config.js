// Desktop switcher (SUPER+A): one row of cards, only desktops that have windows.
// Run:    ags -b kdesk -c ~/.config/ags-desktops/config.js
// Toggle: ags -b kdesk -t desktops
// Keys: Left/Right or Tab/Shift+Tab move, Enter opens, 1-9/0 jump, Esc closes.
// Clicking outside the cards closes it.
import GLib from 'gi://GLib';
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
    const cur = desktops.findIndex(d => d.active);
    selected.value = desktops.length ? (cur >= 0 ? (cur + 1) % desktops.length : 0) : 0;
};

const Card = (d, index) => Widget.Button({
    class_name: 'card',
    cursor: 'pointer',
    on_clicked: () => goTo(d.id),
    on_hover: () => { selected.value = index; },
    setup: self => self.hook(selected, () => {
        self.toggleClassName('selected', selected.value === index);
        self.toggleClassName('current', d.active);
    }),
    child: Widget.Box({
        vertical: true,
        class_name: 'card-body',
        children: [
            Widget.Box({
                class_name: 'card-head',
                children: [
                    Widget.Label({ class_name: 'num', label: `${d.id}`, xalign: 0, hexpand: true }),
                    Widget.Label({ class_name: 'here', label: d.active ? 'current' : '', xalign: 1 }),
                ],
            }),
            Widget.Box({
                vertical: true,
                class_name: 'apps',
                vexpand: true,
                children: [
                    ...d.apps.slice(0, MAX_APPS).map(a => Widget.Box({
                        class_name: 'app',
                        children: [
                            a.icon.startsWith('/')
                                ? Widget.Box({ class_name: 'file-icon', css: `background-image: url("file://${a.icon}");` })
                                : Widget.Icon({ icon: a.icon, size: 24 }),
                            Widget.Label({
                                class_name: 'app-name', label: a.name, xalign: 0,
                                truncate: 'end', max_width_chars: 16, hexpand: true,
                            }),
                            Widget.Label({ class_name: 'count', label: a.count > 1 ? `×${a.count}` : '' }),
                        ],
                    })),
                    ...(d.apps.length > MAX_APPS
                        ? [Widget.Label({ class_name: 'more', xalign: 0, label: `+${d.apps.length - MAX_APPS} more` })]
                        : []),
                ],
            }),
        ],
    }),
});

const row = Widget.Box({ class_name: 'row', spacing: 10 });
const empty = Widget.Label({ class_name: 'empty', label: 'No open apps' });

const render = () => {
    collect();
    row.children = desktops.length ? desktops.map(Card) : [empty];
};

const move = step => {
    if (!desktops.length) return;
    selected.value = (selected.value + step + desktops.length) % desktops.length;
};
const openSelected = () => { if (desktops[selected.value]) goTo(desktops[selected.value].id); };

const panel = Widget.Box({
    vertical: true,
    class_name: 'panel',
    children: [
        Widget.Label({ class_name: 'title', label: 'Desktops', xalign: 0 }),
        row,
        Widget.Label({ class_name: 'hint', xalign: 0,
            label: '←/→ move   Enter open   1–9 jump   Esc close' }),
    ],
});

const win = Widget.Window({
    name: NAME,
    class_name: 'desktops-window',
    anchor: ['top', 'bottom', 'left', 'right'],
    layer: 'overlay',
    exclusivity: 'ignore',
    keymode: 'exclusive',
    visible: false,
    child: Widget.EventBox({
        on_primary_click: close,          // click outside the panel closes
        on_secondary_click: close,
        child: Widget.Box({
            hpack: 'center',
            vpack: 'center',
            hexpand: true,
            vexpand: true,
            child: Widget.EventBox({         // swallow clicks on the panel itself
                on_primary_click: () => true,
                child: panel,
            }),
        }),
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

// for testing from a shell: ags -b kdesk -r "desk.move(1)" etc.
globalThis.desk = { move, openSelected, render, get selected() { return selected.value; }, get desktops() { return desktops; } };

App.config({
    style: `${App.configDir}/style.css`,
    windows: [win],
});
