'use strict';
/**
 * Ted HUD: the lyric line a music app on the phone sends in the song's title (NetEase Cloud
 * Music's car / lock screen lyrics) on the head-up display, in Chinese, Japanese, Korean and Latin letters.
 *
 *   car/nowplaying.js    the song the car shows (BMW's MediaPlayer, CarPlay's instance), read only
 *   car/lines.js         a new title = the next line
 *   car/vehicle.js       speed, temperatures, tyres, the trip, the menu button; hud/pages.js: their HUD pages
 *   hud/hanzi.js         the letters
 *   hud/music_cluster.js the HUD layer, through the Store's Cluster renderer
 *
 * No internet, no writes to the car. The log says that lines come, never what they say.
 * Node 8 only. Nothing may throw out of a callback: every one goes through guard().
 */
const mgu = require('./kit/mgu');
const record = require('./kit/record');
const FS = require('./kit/fullscreen');
const G = require('./kit/gauges');
const { HudClaim } = require('./kit/hud_claim');
const NP = require('./nowplaying');
const MC = require('./music_cluster');
const { Lines } = require('./lines');
const { Vehicle, Tyres } = require('./vehicle');
const home = require('./home');
const Pages = require('./pages');
const { HanziCanvas, letters } = require('./hanzi');

const APP = 'ted_hud', VERSION = '0.4.0';
const IFACES = [
    { iface: 'de.bmw.infotainment.a4a.carplay.CarPlayManager', instances: ['CarPlayManagerInst1'] },
    { iface: 'de.bmw.infotainment.entertainment.mediaplayer.MediaPlayer', instances: [] },
    { iface: 'de.bmw.infotainment.hmi.hmimediastate.HmiMediaState', instances: [] },
    { iface: 'de.bmw.infotainment.entertainment.dynamicmediaplayer.DynamicMediaPlayer', instances: [] },
];
const GUIDE = [
    ['de.bmw.infotainment.navigation.navigationstatus.NavigationStatus', '1', 'guidingState', 'nav'],
    ['de.bmw.infotainment.sdi.aap.androidautoprojectedmanager.AndroidAutoProjectedManager', 'AndroidAutoProjectedManagerInst1', 'projectedGuidanceActive', 'aa'],
];
const DEMO = ['这是第一句测试歌词', '支持简体中文和繁体中文', '这一句比较长，用来确认太长的歌词会自动分成两行显示', 'English 日文 한국어 ♪'];
const DEMO_MS = 3500;
const PAGES = ['lyrics', 'tyres', 'temps', 'trip', 'none'], PAGE_NAMES = { lyrics: '歌词', tyres: '胎压', temps: '温度', trip: '行程', none: '空白' };
const LAYER_NAMES = { normal: '一般', top: '置顶', bottom: '置底' };
const COLOURS = { white: '', amber: '#ffb347', ice: '#a8dcff' };
const WELCOME_MS = 6000, WELCOME_WAIT_MS = 120000, ALERT_MS = 8000, ALERT_AGAIN_MS = 300000;
const C = { text: '#ffffff', dim: '#98989f', on: '#30d158', wait: '#ff9f0a', off: '#7a7a80', bad: '#ff453a' };

mgu.run({
    async start(ctx) {
        const { ui, settings, log } = ctx;
        const guard = (name, fn) => function () {
            try { return fn.apply(this, arguments); } catch (e) { log.error('error in ' + name + ': ' + (e && e.stack || e)); return undefined; }
        };
        try {
            const np = new NP.NowPlaying(ctx.signals, log, IFACES);
            const clean = (s) => letters(s).join('');
            const lines = new Lines({ clean });
            let song = null, playing = false;
            let demo = null, demoAt = 0, demoN = 0;
            const car = new Vehicle(log);
            let view = 'home', looked = 0, forced = false;       // the centre screen: home, layout or settings
            let page = 'lyrics';                     // the HUD's page: every start begins with the lyrics
            const setPage = (p) => { page = p; log.info('page: ' + p); };
            car.onDouble = guard('menu button', () => { if (settings.get('wheel') !== false) { setPage(PAGES[(PAGES.indexOf(page) + 1) % PAGES.length]); hudTick(); } });
            // the welcome: once a start, only standing still, and only if the HUD comes up soon enough
            const born = Date.now();
            let welcomeAt = 0, welcomed = false;
            const welcomeTick = (now) => {
                if (welcomed) return null;
                const v = car.speed();
                if (settings.get('welcome') === false || (v !== null && v > 3) || now - born > WELCOME_WAIT_MS || (welcomeAt && now - welcomeAt > WELCOME_MS)) { welcomed = true; return null; }
                if (!welcomeAt && mh.text && mh.tState === 'shown') welcomeAt = now;
                return Pages.welcome(new Date().getHours(), car);
            };
            // a warning: ALERT_MS, then the page again; the same one comes back every ALERT_AGAIN_MS while it lasts
            const told = {};
            let warn = null;
            const alertTick = (now) => {
                const list = settings.get('alerts') === false ? [] : car.alerts();
                if (warn && (now - warn.at > ALERT_MS || !list.some((a) => a.id === warn.a.id))) warn = null;
                if (!warn) { const a = list.filter((x) => !told[x.id] || now - told[x.id] > ALERT_AGAIN_MS)[0]; if (a) { told[a.id] = now; warn = { a, at: now }; log.info('warning: ' + a.id); } }
                return warn ? Pages.alert(warn.a) : null;
            };
            const mh = new MC.MusicCluster({ log, app: APP, Canvas: HanziCanvas, target: 'hud' });

            const follow = () => {
                const t = np.track();
                if (!t) return;
                song = t;
                playing = t.direct ? !!t.playing : true;
                if (lines.feed(t) && (lines.count === 1 || lines.count === 5)) log.info('lines: ' + lines.count + ' so far, from the ' + lines.field());
            };

            /* ---------- the HUD ---------- */
            const guide = { nav: null, carplay: null, aa: null };
            const pushGuide = () => {
                const show = !!settings.get('navShow') || !!demo;
                Object.keys(guide).forEach((k) => { if (guide[k] !== null) mh.guidance(k, show ? (k === 'nav' ? 0 : false) : guide[k]); });
            };
            let others = [], claimAt = 0;
            const yielding = () => {
                const now = Date.now();
                if (now - claimAt >= 1000) { claimAt = now; others = HudClaim.others(APP); }
                return others.length > 0;
            };
            const startDemo = () => {
                demo = new Lines({ clean }); demo.source = 'title'; demoAt = 0; demoN = 0;
                pushGuide();
                log.info('test on the HUD');
            };
            const demoTick = () => {
                const now = Date.now();
                if (!demo || now - demoAt < DEMO_MS) return;
                if (demoN >= DEMO.length) { demo = null; pushGuide(); return; }
                demo.feed({ title: DEMO[demoN++] }); demoAt = now;
            };
            const held = () => { const h = Number(settings.get('hold')); return h > 0 && lines.age() > h * 1000; };
            const hudTick = () => {
                demoTick();
                const src = demo || lines, on = !!demo || view === 'layout' || (!!settings.get('hud') && !yielding());
                const quiet = !demo && held(), now = Date.now();
                const alert = alertTick(now), hello = alert || demo ? null : welcomeTick(now);
                if (view !== 'home' && now - looked > 2000) { view = 'home'; if (demo) demo = null; }      // the page was left
                const editing = view === 'layout' && !demo, layer = settings.get('layer');
                const own = alert || (editing ? Pages.editor(LAYER_NAMES[layer] || '') : null) || hello || (demo || page === 'lyrics' || page === 'none' ? null : Pages[page](car));
                mh.setPlace(settings.get('posX'), settings.get('posY'), (Number(settings.get('scale')) || 100) / 100);
                mh.setLayer(settings.get('layer'));
                mh.update({
                    setting: (on && (own || demo || page !== 'none')) ? 'lyrics' : 'off', ok: true,
                    page: own, force: !!alert || editing, col: COLOURS[settings.get('colour')] || '',
                    track: own ? { uri: 'page', title: '-', artist: '', kind: 'track', duration: 0, ad: false } : src.lines.length ? { uri: demo ? 'demo' : 'car', title: '-', artist: '', kind: 'track', duration: 0, ad: false } : null,
                    playing: demo || own ? true : playing, pos: src.pos(), posFn: () => src.pos(),
                    lyrics: quiet ? { state: 'loading' } : { state: 'synced', lines: src.lines },
                    size: 'medium', lines: settings.get('lines') === '3' ? 3 : 1,
                });
            };
            np.onChange(guard('change', (key) => {
                if (/^CarPlayManager\//.test(key) && /\.projectedGuidanceActive$/.test(key)) { const e = np.store.get(key); guide.carplay = e ? e.value : null; pushGuide(); return; }
                const n = lines.count;
                follow();
                if (lines.count !== n) hudTick();        // a new line: shown now, not at the next tick
            }));
            GUIDE.forEach((g) => {
                const h = {};
                h[g[2]] = guard('guidance', (v) => { guide[g[3]] = v; pushGuide(); });
                ctx.signals.watch(g[0], g[1], h, log).catch(() => {});
            });
            lines.setSource(settings.get('source') || 'auto');
            setInterval(guard('hud', hudTick), 250);
            settings.onChange(guard('settings', (k) => {
                if (k === 'navShow') pushGuide();
                if (k === 'source') lines.setSource(settings.get('source') || 'auto');
                if (view === 'home' && ['posX', 'posY', 'scale', 'layer', 'lines', 'colour'].indexOf(k) >= 0) startDemo();      // seen on the glass at once
                hudTick();
            }));
            ui.onClick('BTN_TEST', guard('test', startDemo));
            ui.onClick('BTN_NEXT', guard('page', () => { setPage(PAGES[(PAGES.indexOf(page) + 1) % PAGES.length]); hudTick(); }));
            process.once('exit', () => { try { mh.close(); } catch (e) { /* closing */ } });

            /* ---------- the centre screen (hud/home.js) ---------- */
            const hudState = () => {
                if (demo) return [C.on, '测试中'];
                if (!settings.get('hud')) return [C.off, '已关闭'];
                if (others.length) return [C.wait, '已让其他 HUD 应用显示（' + others.join('、') + '）'];
                if (mh.err) return [C.bad, mh.err.error === 'missing' ? '请先在商店安装仪表渲染器' : 'Cluster renderer：' + mh.err.text];
                if (mh.reason === 'failed') return [C.bad, 'HUD 拒绝显示，请重启车机'];
                if (mh.guiding) return [C.wait, '导航中，已隐藏（可在设置中调整）'];
                if (page === 'none') return [C.off, '空白页'];
                if (page !== 'lyrics') return [C.on, '显示中：' + PAGE_NAMES[page]];
                if (mh.reason === 'paused') return [C.off, '音乐暂停'];
                if (!lines.lines.length) return [C.off, '等待歌曲'];
                if (held()) return [C.off, '没有新歌词，已隐藏'];
                if (!mh.ready || !mh.text) return [C.wait, '连接中'];
                if (mh.tState && mh.tState !== 'shown') return [C.wait, '等待 HUD（' + mh.tState + (mh.tHolder ? '，' + mh.tHolder : '') + '）'];
                return [C.on, '显示中'];
            };
            const songState = () => (!song ? [C.off, '没有播放'] : !playing ? [C.wait, '已暂停'] : [C.on, '播放中']);
            const lineState = () => {
                const f = ({ title: '歌名', artist: '歌手', album: '专辑' })[lines.field()];
                if (!song) return [C.off, '等待歌曲'];
                return lines.live() ? [C.on, '逐句更新中（' + f + '）'] : [C.wait, '还没收到逐句歌词，请打开音乐应用 的车载／锁屏歌词'];
            };
            const paint = home.create({ ctx, record, FS, G, log });
            const choose = (p) => guard('page', () => { setPage(p); hudTick(); forced = true; });
            const taps = { test: guard('test', () => { startDemo(); forced = true; }) };
            PAGES.forEach((p) => { taps['page_' + p] = choose(p); });
            const go = (v) => guard('view', () => { view = v; demo = null; pushGuide(); hudTick(); forced = true; });
            taps.layout = go('layout'); taps.settings = go('settings'); taps.done = go('home');
            // the layout: each press saved, and on the glass at once
            const move = (dx, dy, dk) => guard('move', () => {
                demo = null;
                const k = Math.max(60, Math.min(150, (Number(settings.get('scale')) || 100) + dk));
                const p = MC.place((Number(settings.get('posX')) || 0) + dx, (Number(settings.get('posY')) || 0) + dy, k / 100);
                if (k !== settings.get('scale')) settings.set('scale', k);
                if (p.dx !== settings.get('posX')) settings.set('posX', p.dx);
                if (p.dy !== settings.get('posY')) settings.set('posY', p.dy);
                hudTick(); forced = true;
            });
            taps.left = move(-10, 0, 0); taps.right = move(10, 0, 0); taps.up = move(0, -10, 0); taps.down = move(0, 10, 0);
            taps.smaller = move(0, 0, -10); taps.bigger = move(0, 0, 10);
            taps.reset = guard('reset', () => { settings.set('posX', 0); settings.set('posY', 0); settings.set('scale', 100); settings.set('layer', 'normal'); hudTick(); forced = true; });
            Object.keys(LAYER_NAMES).forEach((l) => { taps['layer_' + l] = guard('layer', () => { settings.set('layer', l); hudTick(); forced = true; }); });
            const KEYS = ['hud', 'navShow', 'lines', 'colour', 'hold', 'wheel', 'welcome', 'alerts', 'source'];
            KEYS.forEach((k) => { taps['set_' + k] = guard('setting', () => { settings.cycle(k); forced = true; }); });
            const rows = () => KEYS.map((k) => { const s = settings.item(k); return [k, s ? s.label : k, s && s.type === 'bool' ? (settings.get(k) ? '开' : '关') : settings.display(k)]; });
            FS.setup(ctx);                              // the bar's buttons are on the page
            // the kit asks up to 60 times a second; nothing here moves, so 3 looks a second are plenty
            ctx.loop('MAIN', 3, guard('draw', async () => {
                const t = Date.now();
                if (!forced && t - looked < 320 && t >= looked) return;
                looked = t; forced = false;
                const src = demo || lines, n = src.lines.length, ty = car.tyres.value(), ls = lineState();
                await ui.image('MAIN_GFX', paint({
                    view, box: mh.box, scale: Number(settings.get('scale')) || 100, layer: settings.get('layer') || 'normal', rows: view === 'settings' ? rows() : [],
                    now: src.text(), prev: n > 1 ? src.lines[n - 2].text : '',
                    // all well: who sings; else what is missing
                    top: song && ls[0] === C.on && playing ? [C.on, [song.artist, song.album].filter(Boolean).join('  ') || '正在播放'] : song && !playing ? songState() : ls,
                    hud: hudState(), page, pages: PAGES.map((p) => [p, PAGE_NAMES[p]]), taps,
                    tyres: ['FL', 'FR', 'RL', 'RR'].map((c) => (ty ? [Tyres.fmtP(ty.p[c], 'bar'), Tyres.toneOf(ty.p[c], ty.tgt[c])] : ['--', null])),
                    coolant: car.coolant(), oil: car.oil(), km: car.trip.m / 1000, min: Math.floor(car.trip.ms / 60000),
                }));
            }));

            car.start(ctx.signals);
            np.start().then(() => log.info('subscribed: ' + np.status().filter((r) => r.available).map((r) => r.instance).join(', ')), (e) => log.error('nowplaying start: ' + (e && e.stack || e)));
            log.info('started ' + VERSION + ', HUD ' + (settings.get('hud') ? 'on' : 'off'));
        } catch (e) {
            log.error('start: ' + (e && e.stack || e));
        }
    },
});
