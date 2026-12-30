'use strict';
/**
 * home.js - the centre screen: black, one big line, thin rules, no cards, nothing that moves.
 *
 * Kept cheap: Chinese is drawn into small pictures (tiles), each made again only when its own text changes; the
 * numbers and the rules are the renderer's own text and boxes, which cost a few bytes. No tile is wider than 1024 px:
 * the renderer (mgu-render/1) doesn't take a larger picture.
 * Everything is laid out in screen px (1760 x 600 below the header) and scaled by k to the page. Node 8.
 */
const { HanziCanvas, letters } = require('./hanzi');
const W = 1600, H = 520, PW = 1760, PH = 600, MAX = 1024;
const C = { text: '#ffffff', dim: '#8e8e93', faint: '#5a5a60', rule: '#2c2c2e', bar: '#1c1c1e', sel: '#3a3a3e' };
const TONE = { hot: '#ff453a', warm: '#ff9f0a' };
const COL = 1200, SEG = { y: 524, h: 68, w: 1000 };
const BLUE = '#4aa8ff', HUD = { w: 800, h: 480, k: 0.95 };          // the HUD in the layout page's preview
let nextId = 310;

/** s in at most max rows of w px (Chinese breaks anywhere, words at spaces), the last cut with an ellipsis. */
function rowsOf(cv, s, z, w, max) {
    const out = [];
    let line = '';
    (letters(s).join('').match(/[A-Za-z0-9'’.,!?-]+\s*|[^]/g) || []).forEach((p) => {
        if (line && cv.textWidth(line + p, z) > w && !/^[，。、！？；：）」』]/.test(p)) { out.push(line.trim()); line = p.replace(/^\s+/, ''); } else line += p;
    });
    if (line.trim()) out.push(line.trim());
    if (out.length > max) { out.length = max; const l = letters(out[max - 1]); while (l.length && cv.textWidth(l.join('') + '…', z) > w) l.pop(); out[max - 1] = l.join('') + '…'; }
    return out;
}

/** One picture of w x h px, painted again only when its key changes. */
function tile(record, w, h) {
    if (w > MAX || h > MAX) throw new Error('home: a tile over ' + MAX + ' px');
    const id = nextId++, t = { id, w, h, key: null, d: null, painted: 0 };
    t.set = (key, draw) => {
        if (key === t.key) return;
        t.key = key; t.painted++;
        const cv = new HanziCanvas(w, h);
        cv.clear('#000000'); draw(cv);
        t.d = cv.d;
        if (typeof record.setImage === 'function') record.setImage(id, w, h, t.d);
    };
    return t;
}

/** A pill button in a tile. */
function pill(cv, x, y, w, h, label, on) {
    cv.roundRect(x, y, w, h, h / 2, on ? C.sel : C.bar);
    cv.text(label, x + w / 2, y + h / 2 + 10, 28, on === false ? C.dim : C.text, { align: 'center' });
}

function create(o) {
    const { ctx, record, FS, G } = o;
    const T = { top: tile(record, 1024, 44), line: tile(record, 1024, 300), names: tile(record, 150, 470), hud: tile(record, 1024, 40), seg: tile(record, SEG.w, SEG.h), nav: tile(record, 560, SEG.h),
        ctl: tile(record, 880, 500), cap: tile(record, 760, 36), foot: tile(record, 880, SEG.h), setL: tile(record, 850, 500), setR: tile(record, 850, 500), done: tile(record, 270, SEG.h) };
    const n0 = (v) => (v === null ? '--' : String(Math.round(v)));
    const ROW = 98;

    /** m: what main.js knows; returns the frame for ui.image. */
    const paint = (m) => {
        const cv = ctx.canvas(W, H), a = FS.area(cv);
        cv.fillRect(0, 0, W, H + (cv.extra || 0), '#000000');
        if (cv.chrome) G.frame(cv, ctx.theme(), ['HUD'], 0, []);
        // one picture pixel a screen pixel where it fits: the renderer scales pictures without smoothing
        const k = Math.min(1 / (a.scale || 1), a.w / PW, a.h / PH), ox = a.x + (a.w - PW * k) / 2, oy = a.y;
        const X = (x) => ox + x * k, Y = (y) => oy + y * k;
        const pic = (t, x, y) => { if (typeof cv.image === 'function') cv.image(t.id, X(x), Y(y), t.w * k, t.h * k); else cv.drawImage(t.d, t.w, t.h, X(x), Y(y), t.w * k, t.h * k); };
        const num = (s, x, y, z, col, al) => cv.text(s, X(x), Y(y), z * k, col || C.text, { font: 'bold', align: al || 'right', literal: true });
        const box = (x, y, w, h, col) => cv.fillRect(X(x), Y(y), w * k, h * k, col);
        const hit = (key, x, y, w, h) => FS.button(cv, key, X(x), Y(y), w * k, h * k, m.taps[key], { r: Math.min(34, h / 2) * k, slop: 3 });
        const g = { cv, own: a.own, pic, num, box, hit };
        if (a.own && m.view === 'layout') layout(m, g);
        else if (a.own && m.view === 'settings') sets(m, g);
        else main(m, g);
        return cv;
    };

    function main(m, g) {
        T.top.set(JSON.stringify(m.top), (cv) => {
            cv.circle(9, 23, 7, m.top[0]);
            cv.text(rowsOf(cv, m.top[1], 26, 980, 1)[0] || '', 32, 32, 26, C.dim);
        });
        T.line.set(m.prev + '\n' + m.now, (cv) => {
            if (m.prev) cv.text(rowsOf(cv, m.prev, 32, 1010, 1)[0] || '', 0, 44, 32, C.dim);
            const big = rowsOf(cv, m.now || '播放歌曲，歌词就会出现', m.now ? 56 : 38, 1010, 2);
            big.forEach((l, i) => cv.text(l, 0, 136 + i * 78, m.now ? 56 : 38, m.now ? C.text : C.dim));
        });
        T.names.set('names', (cv) => { [['胎压', 'bar', 62], ['水温', '°C', 222], ['油温', '°C', 312], ['行程', '', 432]].forEach((e) => { cv.text(e[0], 0, e[2], 28, C.dim); if (e[1]) cv.text(e[1], 68, e[2], 20, C.dim); }); });
        T.hud.set(JSON.stringify(m.hud), (cv) => { cv.circle(9, 21, 7, m.hud[0]); cv.text(rowsOf(cv, 'HUD ' + m.hud[1], 24, 980, 1)[0] || '', 32, 30, 24, C.dim); });
        g.pic(T.top, 0, 14); g.pic(T.line, 0, 110); g.pic(T.names, COL, 10); g.pic(T.hud, 0, 456);
        g.box(COL - 56, 24, 2, 456, C.rule);
        [172, 356].forEach((y) => g.box(COL, y, PW - COL, 2, C.rule));
        m.tyres.forEach((e, i) => g.num(e[0], i % 2 ? PW - 8 : PW - 190, i < 2 ? 74 : 144, 44, TONE[e[1]]));
        g.num(n0(m.coolant), PW - 8, 236, 44); g.num(n0(m.oil), PW - 8, 326, 44);
        const min = m.min >= 60 ? Math.floor(m.min / 60) + ' h ' + m.min % 60 + ' min' : m.min + ' min';
        g.num((m.km < 100 ? m.km.toFixed(1) : Math.round(m.km)) + ' km', PW - 8, 424, 44); g.num(min, PW - 8, 470, 28, C.dim);
        if (!g.own) return;
        const step = SEG.w / m.pages.length;
        T.seg.set(m.page, (cv) => {
            cv.roundRect(0, 0, SEG.w, SEG.h, 34, C.bar);
            m.pages.forEach((p, i) => {
                const on = p[0] === m.page;
                if (on) cv.roundRect(i * step + 5, 5, step - 10, SEG.h - 10, 29, C.sel);
                cv.text(p[1], (i + 0.5) * step, 44, 28, on ? C.text : C.dim, { align: 'center' });
            });
        });
        T.nav.set('nav', (cv) => { pill(cv, 0, 0, 270, SEG.h, '布局与图层'); pill(cv, 290, 0, 270, SEG.h, '设置'); });
        g.pic(T.seg, 0, SEG.y); g.pic(T.nav, COL, SEG.y);
        m.pages.forEach((p, i) => g.hit('page_' + p[0], i * step, SEG.y, step, SEG.h));
        g.hit('layout', COL, SEG.y, 270, SEG.h); g.hit('settings', COL + 290, SEG.y, 270, SEG.h);
    }

    /* the layout: the HUD in small on the left, the box on it; its place, size and layer on the right */
    const NOTE = { normal: '来电或媒体列表等原厂窗口出现时暂时隐藏', top: '置于其他应用上方，原厂窗口出现时仍显示', bottom: '置于其他应用的 HUD 内容下方' };
    function layout(m, g) {
        const K = HUD.k, px = 0, py = 20, pw = HUD.w * K, ph = HUD.h * K, RX = PW - 880;
        const frame = (x, y, w, h, t, col) => { g.box(x, y, w, t, col); g.box(x, y + h - t, w, t, col); g.box(x, y, t, h, col); g.box(x + w - t, y, t, h, col); };
        g.box(px, py, pw, ph, '#111113'); frame(px, py, pw, ph, 2, C.sel);
        // BMW's speed, as measured on a 2020 X3 (x 150-355, y 314-378)
        frame(px + 150 * K, py + 314 * K, 205 * K, 64 * K, 1, C.faint); g.num('km/h', px + 252 * K, py + 356 * K, 24, C.faint, 'center');
        const b = m.box; g.box(px + b.x * K, py + b.y * K, b.w * K, b.h * K, '#16304a'); frame(px + b.x * K, py + b.y * K, b.w * K, b.h * K, 3, BLUE);
        g.num('HUD', px + (b.x + b.w / 2) * K, py + (b.y + b.h / 2) * K + 12, 36, C.text, 'center');
        T.cap.set('cap', (cv) => cv.text('请将蓝框移到原厂车速上方', 0, 27, 22, C.dim));
        T.ctl.set(JSON.stringify([m.scale, m.layer, b.dx, b.dy]), (cv) => {
            cv.text('位置', 0, 60, 28, C.dim); cv.text('大小', 0, 202, 28, C.dim); cv.text('图层', 0, 344, 28, C.dim);
            [[0, -1], [1, 1], [2, 2], [3, 3]].forEach((q) => {
                const x = 120 + q[0] * 142, i = q[0], cx = x + 61, cy = 49;
                cv.roundRect(x, 8, 122, 82, 24, C.bar);
                for (let s = 0; s < 14; s++) { const l = s * 2 + 1; if (i === 0) cv.fillRect(cx - 14 + s * 2, cy - s, 2, l, C.text); else if (i === 1) cv.fillRect(cx + 12 - s * 2, cy - s, 2, l, C.text); else if (i === 2) cv.fillRect(cx - s, cy - 14 + s * 2, l, 2, C.text); else cv.fillRect(cx - s, cy + 12 - s * 2, l, 2, C.text); }
            });
            cv.text((b.dx > 0 ? '+' : '') + b.dx + ', ' + (b.dy > 0 ? '+' : '') + b.dy, 880, 60, 26, C.dim, { align: 'right' });
            [[120, 0], [404, 1]].forEach((q) => { cv.roundRect(q[0], 150, 122, 82, 24, C.bar); cv.fillRect(q[0] + 47, 189, 28, 4, C.text); if (q[1]) cv.fillRect(q[0] + 59, 177, 4, 28, C.text); });
            cv.text(m.scale + '%', 323, 204, 36, C.text, { align: 'center' });
            cv.roundRect(120, 292, 760, 82, 41, C.bar);
            [['normal', '一般'], ['top', '置顶'], ['bottom', '置底']].forEach((l, i) => {
                const on = m.layer === l[0], w = 760 / 3;
                if (on) cv.roundRect(120 + i * w + 6, 298, w - 12, 70, 35, C.sel);
                cv.text(l[1], 120 + (i + 0.5) * w, 343, 28, on ? C.text : C.dim, { align: 'center' });
            });
            cv.text(NOTE[m.layer] || '', 120, 424, 24, C.dim);
            cv.text('原厂车速、限速和警告始终优先显示', 120, 464, 24, C.faint);
        });
        T.foot.set('foot', (cv) => { pill(cv, 0, 0, 270, SEG.h, '测试显示'); pill(cv, 305, 0, 270, SEG.h, '恢复默认'); pill(cv, 610, 0, 270, SEG.h, '完成', true); });
        g.pic(T.cap, 0, py + ph + 20); g.pic(T.ctl, RX, 12); g.pic(T.foot, RX, SEG.y);
        ['left', 'right', 'up', 'down'].forEach((q, i) => g.hit(q, RX + 120 + i * 142, 20, 122, 82));
        g.hit('smaller', RX + 120, 162, 122, 82); g.hit('bigger', RX + 404, 162, 122, 82);
        ['normal', 'top', 'bottom'].forEach((l, i) => g.hit('layer_' + l, RX + 120 + i * 760 / 3, 304, 760 / 3, 82));
        ['test', 'reset', 'done'].forEach((q, i) => g.hit(q, RX + i * 305, SEG.y, 270, SEG.h));
    }

    /* the settings: a press on a row takes its next value */
    function sets(m, g) {
        [[T.setL, 0, m.rows.slice(0, 5)], [T.setR, PW - 850, m.rows.slice(5)]].forEach((q) => {
            q[0].set(JSON.stringify(q[2]), (cv) => q[2].forEach((r, i) => {
                const y = i * ROW;
                cv.text(r[1], 0, y + 60, 30, C.text);
                cv.text(r[2], 846, y + 60, 30, r[2] === '关' ? C.dim : BLUE, { align: 'right' });
                cv.fillRect(0, y + ROW - 2, 850, 2, C.rule);
            }));
            g.pic(q[0], q[1], 8);
            q[2].forEach((r, i) => g.hit('set_' + r[0], q[1], 8 + i * ROW, 850, ROW - 6));
        });
        T.done.set('done', (cv) => pill(cv, 0, 0, 270, SEG.h, '完成', true));
        g.pic(T.done, PW - 270, SEG.y); g.hit('done', PW - 270, SEG.y, 270, SEG.h);
    }
    paint.tiles = T;
    return paint;
}
module.exports = { create, rowsOf, MAX };
