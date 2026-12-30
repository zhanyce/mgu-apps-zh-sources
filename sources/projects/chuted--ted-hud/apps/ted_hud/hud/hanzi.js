'use strict';
/**
 * hanzi.js - text in Traditional / Simplified Chinese, Japanese, Korean and Latin for the HUD's picture.
 * data/hanzi.pack (tools/bake_hanzi.py: Noto Sans CJK TC Bold, OFL) is read a glyph at a time, so 24,000
 * letters cost the app only the ones a song uses. HanziCanvas is the kit's Canvas with text() and
 * textWidth() drawn from it: each glyph is averaged down to the asked size and kept (a small cache).
 * Node 8: no optional chaining, no ??, no object spread.
 */
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { Canvas, rgba } = require('./kit/canvas');

const REC = 20, HEAD = 16, KEEP = 600;
let F = null;

function file() {
    const near = path.join(__dirname, 'hanzi.pack');                    // installed: side by side
    return fs.existsSync(near) ? near : path.join(__dirname, '..', 'data', 'hanzi.pack');
}
function open(p) {
    const fd = fs.openSync(p || file(), 'r'), h = Buffer.alloc(HEAD);
    fs.readSync(fd, h, 0, HEAD, 0);
    if (h.toString('latin1', 0, 4) !== 'HZF1') { fs.closeSync(fd); throw new Error('hanzi.pack: not a font pack'); }
    const n = h.readUInt32LE(12), t = Buffer.alloc(n * REC);
    fs.readSync(fd, t, 0, t.length, HEAD);
    return { fd, px: h.readUInt16LE(4), n, t, base: HEAD + t.length, cache: new Map() };
}
function font() { if (!F) F = open(); return F; }

/** The record's offset in the table for a code point, or -1. */
function find(f, code) {
    let lo = 0, hi = f.n - 1;
    while (lo <= hi) {
        const m = (lo + hi) >> 1, c = f.t.readUInt32LE(m * REC);
        if (c === code) return m * REC;
        if (c < code) lo = m + 1; else hi = m - 1;
    }
    return -1;
}
function has(ch) { return find(font(), ch.codePointAt(0)) >= 0; }
/** What a letter is drawn as: itself, a space for control and joining characters, nothing for emoji. */
function letters(s) {
    return Array.from(String(s === undefined || s === null ? '' : s)).filter((c) => has(c));
}
function advance(ch) { const f = font(), o = find(f, ch.codePointAt(0)); return o < 0 ? 0 : f.t.readUInt16LE(o + 14) / 64; }

/** The glyph at size (px): { w, h, x, y, a } (a: coverage 0-255; x, y from the pen and the baseline). */
function glyph(ch, size) {
    const f = font(), key = ch + '|' + size, hit = f.cache.get(key);
    if (hit) { f.cache.delete(key); f.cache.set(key, hit); return hit; }
    const o = find(f, ch.codePointAt(0));
    if (o < 0) return null;
    const t = f.t, len = t.readUInt16LE(o + 8), w = t[o + 10], h = t[o + 11], l = t.readInt8(o + 12), top = t.readInt8(o + 13);
    let g = { w: 0, h: 0, x: 0, y: 0, a: null };
    if (len && w && h) {
        const z = Buffer.alloc(len);
        fs.readSync(f.fd, z, 0, len, f.base + t.readUInt32LE(o + 4));
        const raw = zlib.inflateRawSync(z), row = (w + 1) >> 1, k = size / f.px;
        const at = (x, y) => (((x & 1) ? raw[y * row + (x >> 1)] & 15 : raw[y * row + (x >> 1)] >> 4) * 17);
        const x0 = Math.floor(l * k), y0 = Math.floor(top * k), x1 = Math.ceil((l + w) * k), y1 = Math.ceil((top + h) * k);
        const W = x1 - x0, H = y1 - y0, a = Buffer.alloc(W * H);
        const src = (u, v) => (u < 0 || v < 0 || u >= w || v >= h ? 0 : at(u, v));
        if (k > 1) for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {       // larger than baked: between the pixels
            const u = (x0 + x + 0.5) / k - l - 0.5, v = (y0 + y + 0.5) / k - top - 0.5, iu = Math.floor(u), iv = Math.floor(v), fu = u - iu, fv = v - iv;
            const c = (src(iu, iv) * (1 - fu) + src(iu + 1, iv) * fu) * (1 - fv) + (src(iu, iv + 1) * (1 - fu) + src(iu + 1, iv + 1) * fu) * fv;
            a[y * W + x] = Math.max(0, Math.min(255, Math.round((c - 128) * Math.min(1.6, k) + 128)));   // the edge kept crisp
        }
        else for (let y = 0; y < H; y++) {
            const sy0 = (y0 + y) / k - top, sy1 = (y0 + y + 1) / k - top;
            for (let x = 0; x < W; x++) {
                const sx0 = (x0 + x) / k - l, sx1 = (x0 + x + 1) / k - l;
                let sum = 0;                                            // the source's area under this pixel
                for (let v = Math.max(0, Math.floor(sy0)); v < Math.min(h, sy1); v++) {
                    const hy = Math.min(sy1, v + 1) - Math.max(sy0, v);
                    if (hy <= 0) continue;
                    for (let u = Math.max(0, Math.floor(sx0)); u < Math.min(w, sx1); u++) {
                        const hx = Math.min(sx1, u + 1) - Math.max(sx0, u);
                        if (hx > 0) sum += at(u, v) * hx * hy;
                    }
                }
                a[y * W + x] = Math.min(255, Math.round(sum * k * k));
            }
        }
        g = { w: W, h: H, x: x0, y: y0, a };
    }
    f.cache.set(key, g);
    if (f.cache.size > KEEP) f.cache.delete(f.cache.keys().next().value);
    return g;
}

class HanziCanvas extends Canvas {
    textWidth(str, size, opts) {
        const cs = letters(str), k = size / font().px, sp = (opts && opts.spacing) || 0;
        return cs.reduce((w, c) => w + advance(c) * k, 0) + sp * Math.max(0, cs.length - 1);
    }
    text(str, x, y, size, c, opts) {
        const o = opts || {}, cs = letters(str), w = this.textWidth(str, size, o), col = rgba(c), sp = o.spacing || 0;
        // quarter-px sizes while a line scrolls would each fill the cache: whole and half px only
        const gs = Math.max(1, Math.round(size * 2) / 2), k = size / font().px;
        let pen = o.align === 'center' ? x - w / 2 : o.align === 'right' ? x - w : x;
        const by = Math.round(y);
        cs.forEach((ch) => {
            const g = glyph(ch, gs), px = Math.round(pen);
            if (g && g.a) for (let j = 0; j < g.h; j++) {
                const Y = by + g.y + j;
                if (Y < 0 || Y >= this.h) continue;
                for (let i = 0; i < g.w; i++) {
                    const X = px + g.x + i, v = g.a[j * g.w + i];
                    if (v && X >= 0 && X < this.w) this._blend(X, Y, col, v / 255);
                }
            }
            pen += advance(ch) * k + sp;
        });
        return w;
    }
}

module.exports = { HanziCanvas, letters, has, open, font };
