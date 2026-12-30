'use strict';
/**
 * pages.js - the HUD's pages besides the lyrics: tyres, temperatures, this trip, the welcome and the warnings.
 * Each is { key, draw(cv, w, h, col) }: key says what it shows (the same key: the same picture), draw paints it on
 * black. Numbers not known are '--', never a guess. Node 8.
 */
const { Tyres } = require('./vehicle');
const DIM = '#bcc2ce', TONE = { hot: '#ff4a3d', warm: '#ffa928' };
const c = (cv, s, x, y, z, col) => cv.text(s, x, y, z, col, { align: 'center' });
const n0 = (v) => (v === null ? '--' : String(Math.round(v)));

function tyres(car) {
    const ty = car.tyres.value();
    const at = { FL: [0, 0], FR: [1, 0], RL: [0, 1], RR: [1, 1] };
    const cells = Object.keys(at).map((k) => ({ k, p: ty ? Tyres.fmtP(ty.p[k], 'bar') : '--', t: ty && ty.t[k] !== null ? Math.round(ty.t[k]) + '°' : '', tone: ty ? Tyres.toneOf(ty.p[k], ty.tgt[k]) : null }));
    return { key: 'tyres' + JSON.stringify(cells), draw(cv, w, h, col) {
        c(cv, '胎压 bar', w / 2, 30, 20, DIM);
        cells.forEach((e) => {
            const a = at[e.k], x = w / 2 + (a[0] ? 95 : -95), y = 88 + a[1] * 66;
            c(cv, e.p, x, y, 38, TONE[e.tone] || col);
            if (e.t) cv.text(e.t, x + (a[0] ? 42 : -42), y, 20, DIM, { align: a[0] ? 'left' : 'right' });
        });
        cv.roundRect(w / 2 - 17, 58, 34, 100, 12, '#4a4e57'); cv.roundRect(w / 2 - 13, 78, 26, 58, 7, '#000000');
    } };
}
function temps(car) {
    const a = n0(car.coolant()), b = n0(car.oil());
    return { key: 'temps' + a + '|' + b, draw(cv, w, h, col) {
        [['水温', a], ['油温', b]].forEach((e, i) => { const x = w / 2 + (i ? 105 : -105); c(cv, e[0], x, 58, 22, DIM); c(cv, e[1] + (e[1] === '--' ? '' : '°'), x, 112, 38, col); });
    } };
}
function trip(car) {
    const t = car.trip, km = t.m / 1000, min = Math.floor(t.ms / 60000);
    const v = [['里程', km < 100 ? km.toFixed(1) : String(Math.round(km)), 'km'], ['时间', (min >= 60 ? Math.floor(min / 60) + ':' + ('0' + min % 60).slice(-2) : String(min)), min >= 60 ? '' : '分'],
        ['均速', t.moving > 30000 ? String(Math.round(t.m / t.moving * 3600)) : '--', 'km/h']];
    return { key: 'trip' + JSON.stringify(v), draw(cv, w, h, col) {
        v.forEach((e, i) => { const x = w / 2 + (i - 1) * 148; c(cv, e[0], x, 54, 22, DIM); c(cv, e[1], x, 106, 38, col); c(cv, e[2], x, 134, 18, DIM); });
    } };
}
function welcome(hour, car) {
    const hi = hour < 5 ? '夜深了' : hour < 11 ? '早安' : hour < 18 ? '午安' : '晚安';
    const ty = car.tyres.value(), known = ty && Tyres.CORNERS.every((k) => ty.p[k] !== null && ty.tgt[k] !== null);
    const low = known && Tyres.lowCorners(ty).length > 0, line = low ? '请检查胎压' : known ? '胎压正常，路上小心' : '路上小心';
    return { key: 'welcome' + hi + line, draw(cv, w, h, col) {
        c(cv, hi, w / 2, 92, 38, col);
        c(cv, line, w / 2, 138, 24, low ? TONE.warm : DIM);
    } };
}
function alert(a) {
    return { key: 'alert' + a.id + a.text, draw(cv, w) {
        cv.roundRect(w / 2 - 190, 34, 380, 122, 20, '#ff4a3d'); cv.roundRect(w / 2 - 186, 38, 372, 114, 17, '#000000');
        c(cv, a.title, w / 2, 84, 34, '#ff4a3d');
        let z = 26; while (z > 15 && cv.textWidth(a.text, z) > 350) z--;
        c(cv, a.text, w / 2, 128, z, '#ffffff');
    } };
}
/** While the layout is being set: the box's outline and a sample, so its edges are seen on the glass. */
function editor(name) {
    return { key: 'editor' + name, draw(cv, w, h, col) {
        cv.roundRect(0, 0, w, h, 16, '#4aa8ff'); cv.roundRect(3, 3, w - 6, h - 6, 13, '#000000');
        c(cv, '歌词显示位置', w / 2, 96, 38, col);
        c(cv, name, w / 2, 142, 24, DIM);
    } };
}
module.exports = { editor, tyres, temps, trip, welcome, alert };
