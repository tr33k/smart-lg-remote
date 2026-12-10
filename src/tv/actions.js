// Single source of truth for everything the TV can do.
// Each action is exposed as a REST endpoint and a UI call.
import { z } from 'zod';
import { matchApp } from '../voice/appmatch.js';

// Keys every webOS remote has, then extras found on many (not all) remotes. The TV ignores names it doesn't know,
// so press_button accepts any KEY_NAME (letters/digits/underscore): that is how "all remote controls" are covered.
const CORE_BUTTONS = [
  'UP', 'DOWN', 'LEFT', 'RIGHT', 'ENTER', 'BACK', 'HOME', 'EXIT', 'MENU', 'INFO',
  'RED', 'GREEN', 'YELLOW', 'BLUE', 'CHANNELUP', 'CHANNELDOWN', 'VOLUMEUP', 'VOLUMEDOWN', 'MUTE',
  '0', '1', '2', '3', '4', '5', '6', '7', '8', '9', 'ASTERISK', 'DASH',
];
const EXTRA_BUTTONS = ['GUIDE', 'LIST', 'CC', 'AD', 'SAP', 'PLAY', 'PAUSE', 'STOP', 'REWIND', 'FASTFORWARD', 'RECORD', 'FLASHBACK', 'FAVORITES', 'QMENU', 'SETTINGS', 'SEARCH', 'MAGNIFIER_ZOOM', 'LIVE_ZOOM', 'TELETEXT', 'PIP', 'SCREEN_REMOTE'];
export const BUTTONS = [...CORE_BUTTONS, ...EXTRA_BUTTONS];
const buttonName = z.string().regex(/^[A-Za-z0-9_]{1,24}$/, 'key names use letters, digits and underscore').transform((v) => v.toUpperCase());

const PICTURE_KEYS = ['brightness', 'contrast', 'backlight', 'color', 'sharpness', 'pictureMode'];

export function buildActions(tv) {
  const r = (uri, payload) => tv.request(uri, payload);
  const ok = (extra = {}) => ({ ok: true, ...extra });

  return [
    {
      name: 'get_status',
      description: 'Connection status, volume, mute state and foreground app of the TV.',
      input: {},
      run: async () => ({ status: tv.status, ...tv.state, info: tv.info }),
    },
    {
      name: 'power_on',
      description: 'Wake the TV with Wake-on-LAN (needs TV_MAC and "Turn on via Wi-Fi/LAN" enabled on the TV).',
      input: {},
      run: async () => { await tv.wake(); return ok(); },
    },
    {
      name: 'power_off',
      description: 'Turn the TV off (standby).',
      input: {},
      run: async () => { await r('ssap://system/turnOff'); setTimeout(() => tv.dropConnection?.(), 1500); return ok(); },
    },
    {
      name: 'set_volume',
      description: 'Set the volume (0-100).',
      input: { volume: z.number().int().min(0).max(100) },
      run: async ({ volume }) => { await r('ssap://audio/setVolume', { volume }); return ok({ volume }); },
    },
    {
      name: 'volume_step',
      description: 'Raise or lower the volume by one step.',
      input: { direction: z.enum(['up', 'down']) },
      run: async ({ direction }) => {
        await r(direction === 'up' ? 'ssap://audio/volumeUp' : 'ssap://audio/volumeDown');
        return ok();
      },
    },
    {
      name: 'set_mute',
      description: 'Mute or unmute the TV.',
      input: { mute: z.boolean() },
      run: async ({ mute }) => { await r('ssap://audio/setMute', { mute }); return ok({ mute }); },
    },
    {
      name: 'press_button',
      description: `Press a remote-control button. Always-present keys: ${CORE_BUTTONS.join(', ')}. Often present (model-dependent; unknown keys are ignored by the TV): ${EXTRA_BUTTONS.join(', ')}.`,
      input: { button: buttonName, repeat: z.number().int().min(1).max(20).default(1) },
      run: async ({ button, repeat = 1 }) => {
        for (let i = 0; i < repeat; i++) await tv.button(button);
        return ok();
      },
    },
    {
      name: 'press_sequence',
      description: 'Press several remote buttons in order with a short pause between them (e.g. RIGHT, RIGHT, DOWN, ENTER). '
        + 'You cannot see the screen, so keep sequences short and verify nothing: say so if the result is uncertain.',
      input: {
        buttons: z.array(buttonName).min(1).max(15),
        delay_ms: z.number().int().min(100).max(3000).default(500),
      },
      run: async ({ buttons, delay_ms = 500 }) => {
        for (let i = 0; i < buttons.length; i++) {
          await tv.button(buttons[i]);
          if (i < buttons.length - 1) await new Promise((res) => setTimeout(res, delay_ms));
        }
        return ok({ pressed: buttons.length });
      },
    },
    {
      name: 'wait',
      description: 'Pause for a few seconds, e.g. after launching an app so it can finish loading before the next step.',
      input: { seconds: z.number().min(0).max(10) },
      run: async ({ seconds }) => { await new Promise((res) => setTimeout(res, seconds * 1000)); return ok({ waited: seconds }); },
    },
    {
      name: 'media_control',
      description: 'Playback control for whatever is playing.',
      input: { command: z.enum(['play', 'pause', 'stop', 'rewind', 'fastForward']) },
      run: async ({ command }) => { await r(`ssap://media.controls/${command}`); return ok(); },
    },
    {
      name: 'list_apps',
      description: 'List installed apps (id and title). Use the id with launch_app.',
      input: {},
      run: async () => {
        const { launchPoints = [] } = await r('ssap://com.webos.applicationManager/listLaunchPoints');
        return { apps: launchPoints.map((a) => ({ id: a.id, title: a.title, icon: a.largeIcon || a.icon || null })) };
      },
    },
    {
      name: 'open_app',
      description: 'Open an app by the name the user said ("YouTube", "yt", "Netflix", "Prime Video", "Spotify", "browser"). '
        + 'Matches against the apps installed on this TV, so no need to call list_apps first. Fails with the installed list if there is no match.',
      input: { name: z.string().min(1).max(60), exact: z.boolean().optional().describe('Require the whole name to match an app (no guessing from single words).') },
      run: async ({ name, exact }) => {
        const { launchPoints = [] } = await r('ssap://com.webos.applicationManager/listLaunchPoints');
        const apps = launchPoints.map((a) => ({ id: a.id, title: a.title }));
        const hit = matchApp(name, apps, { exact: !!exact });
        if (!hit) throw new Error(`"${name}" is not installed on this TV. Installed apps: ${apps.map((a) => a.title).join(', ')}`);
        await r('ssap://system.launcher/launch', { id: hit.id });
        return ok({ id: hit.id, title: hit.title });
      },
    },
    {
      name: 'launch_app',
      description: 'Launch an app by id (e.g. netflix, youtube.leanback.v4, com.webos.app.hdmi1). '
        + 'Optional params is an app-specific deep-link object (for YouTube: {"contentTarget":"https://www.youtube.com/watch?v=VIDEO_ID"}); '
        + 'only use params when you are sure the app supports them.',
      input: { id: z.string().min(1), params: z.record(z.string(), z.unknown()).optional() },
      run: async ({ id, params }) => {
        await r('ssap://system.launcher/launch', { id, ...(params ? { params } : {}) });
        return ok({ id });
      },
    },
    {
      name: 'close_app',
      description: 'Close a running app, by id or by the name a person would say ("Stremio", "YouTube").',
      input: { id: z.string().min(1).optional(), name: z.string().min(1).max(60).optional() },
      run: async ({ id, name }) => {
        let title;
        if (!id) {
          if (!name) throw new Error('give an app id or name');
          const { launchPoints = [] } = await r('ssap://com.webos.applicationManager/listLaunchPoints');
          const apps = launchPoints.map((a) => ({ id: a.id, title: a.title }));
          const hit = matchApp(name, apps, { exact: true });
          if (!hit) throw new Error(`"${name}" is not installed on this TV`);
          ({ id, title } = hit);
        }
        await r('ssap://system.launcher/close', { id });
        return ok({ id, ...(title ? { title } : {}) });
      },
    },
    {
      name: 'open_url',
      description: 'Open a web page in the TV browser.',
      input: { url: z.string().url() },
      run: async ({ url }) => { await r('ssap://system.launcher/open', { target: url }); return ok(); },
    },
    {
      name: 'list_inputs',
      description: 'List external inputs (HDMI etc.). "connected" means a device is plugged in, not that the input is on screen; appId matches the foreground app when it is.',
      input: {},
      run: async () => {
        const { devices = [] } = await r('ssap://tv/getExternalInputList');
        return { inputs: devices.map((d) => ({ id: d.id, label: d.label, appId: d.appId, connected: d.connected })) };
      },
    },
    {
      name: 'switch_input',
      description: 'Switch to an external input by id, e.g. HDMI_2 (see list_inputs).',
      input: { id: z.string().min(1) },
      run: async ({ id }) => { await r('ssap://tv/switchInput', { inputId: id }); return ok({ id }); },
    },
    {
      name: 'channel_step',
      description: 'Channel up or down (live TV).',
      input: { direction: z.enum(['up', 'down']) },
      run: async ({ direction }) => {
        await r(direction === 'up' ? 'ssap://tv/channelUp' : 'ssap://tv/channelDown');
        return ok();
      },
    },
    {
      name: 'send_text',
      description: 'Type text into the on-screen keyboard field that is currently focused.',
      input: { text: z.string().max(500), submit: z.boolean().default(false) },
      run: async ({ text, submit }) => {
        await r('ssap://com.webos.service.ime/insertText', { text, replace: 0 });
        if (submit) await r('ssap://com.webos.service.ime/sendEnterKey');
        return ok();
      },
    },
    {
      name: 'submit_text',
      description: 'Press Enter in the focused on-screen text field (submits a search / address). Falls back to the OK button if the TV has no text field open.',
      input: {},
      run: async () => {
        try { await r('ssap://com.webos.service.ime/sendEnterKey'); return ok({ via: 'keyboard' }); }
        catch { await tv.button('ENTER'); return ok({ via: 'ok-button' }); }
      },
    },
    {
      name: 'delete_text',
      description: 'Delete characters in the focused on-screen text field.',
      input: { count: z.number().int().min(1).max(100).default(1) },
      run: async ({ count }) => { await r('ssap://com.webos.service.ime/deleteCharacters', { count }); return ok(); },
    },
    {
      name: 'show_toast',
      description: 'Show a notification toast on the TV screen.',
      input: { message: z.string().min(1).max(200) },
      run: async ({ message }) => { await r('ssap://system.notifications/createToast', { message }); return ok(); },
    },
    {
      name: 'get_picture_settings',
      description: `Read picture settings (${PICTURE_KEYS.join(', ')}). Support varies by model/webOS version.`,
      input: {},
      run: async () => {
        const res = await r('ssap://settings/getSystemSettings',
          { category: 'picture', keys: PICTURE_KEYS });
        return { settings: res.settings ?? res };
      },
    },
    {
      name: 'set_picture_setting',
      description: 'Change a picture setting, e.g. brightness/backlight/contrast/color/sharpness 0-100, or pictureMode. '
        + 'Best-effort: depends on model and webOS version.',
      input: { setting: z.enum(PICTURE_KEYS), value: z.union([z.number().min(0).max(100), z.string()]) },
      run: async ({ setting, value }) => {
        await r('ssap://settings/setSystemSettings',
          { category: 'picture', settings: { [setting]: value } });
        return ok({ setting, value });
      },
    },
    {
      name: 'screen_off',
      description: 'Turn the panel off while the TV keeps playing audio (OLED-friendly). Best-effort, model-dependent.',
      input: {},
      run: async () => {
        await r('ssap://com.webos.service.tvpower/power/turnOffScreen', { standbyMode: 'active' });
        return ok();
      },
    },
    {
      name: 'screen_on',
      description: 'Turn the panel back on after screen_off. Best-effort, model-dependent.',
      input: {},
      run: async () => {
        await r('ssap://com.webos.service.tvpower/power/turnOnScreen', { standbyMode: 'active' });
        return ok();
      },
    },
  ];
}
