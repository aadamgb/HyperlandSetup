// Windows-10-style calendar popup for the waybar clock.
// Run:    ags -b kcal -c ~/.config/ags-calendar/config.js
// Toggle: ags -b kcal -t calendar   (waybar clock on-click)
import GLib from 'gi://GLib';

const now = () => GLib.DateTime.new_now_local();
const time = Variable('', { poll: [1000, () => now().format('%H:%M:%S')] });
const date = Variable('', { poll: [30000, () => now().format('%A, %-d %B %Y')] });

const calendar = Widget.Calendar({
    class_name: 'cal',
    show_day_names: true,
    show_heading: true,
    show_week_numbers: true,
});

const goToday = () => {
    const d = now();
    calendar.select_month(d.get_month() - 1, d.get_year());
    calendar.select_day(d.get_day_of_month());
};

const panel = Widget.Box({
    vertical: true,
    class_name: 'panel',
    children: [
        Widget.Label({ class_name: 'time', xalign: 0, label: time.bind() }),
        Widget.Button({
            class_name: 'date',
            on_clicked: goToday,
            tooltip_text: 'Back to today',
            child: Widget.Label({ xalign: 0, label: date.bind() }),
        }),
        Widget.Separator({ class_name: 'sep' }),
        calendar,
    ],
});

const win = Widget.Window({
    name: 'calendar',
    class_name: 'calendar-window',
    anchor: ['top'],
    margins: [6, 0],
    layer: 'overlay',
    exclusivity: 'normal',
    keymode: 'on-demand',
    visible: false,
    child: panel,
    setup: self => {
        self.keybind('Escape', () => App.closeWindow('calendar'));
        self.hook(App, (_, name, visible) => {
            if (name === 'calendar' && visible) goToday();
        }, 'window-toggled');
    },
});

App.config({
    style: `${App.configDir}/style.css`,
    windows: [win],
});
