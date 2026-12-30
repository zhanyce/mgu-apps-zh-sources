'use strict';
/**
 * lines.js - the lyric line out of the song's name. NetEase Cloud Music (and QQ Music, Kugou ...) with its car / lock
 * screen lyrics on puts the line being sung where the song's title goes, and a new one at each line. So nothing is
 * looked up and nothing is timed: a new title is the next line.
 *
 * Which field carries it (title, artist or album) differs between apps and versions: 'auto' takes the one that keeps
 * changing on its own; a new song changes several at once and counts for none.
 * Node 8.
 */
const FIELDS = ['title', 'artist', 'album'];
const LEAD_MS = 250;            // music_cluster.js shows a line this long before its time
const KEEP = 6;

class Lines {
    /** opts: now() (ms, monotonic enough), clean(s) (the letters that can be drawn). */
    constructor(opts) {
        const o = opts || {};
        this.now = o.now || Date.now;
        this.clean = o.clean || ((s) => s);
        this.source = 'auto';
        this.last = null;                       // { title, artist, album } as last told
        this.score = { title: 0, artist: 0, album: 0 };
        this.lines = []; this.at = 0; this.count = 0;
        this.t0 = this.now();
    }
    pos() { return this.now() - this.t0; }
    field() {
        if (FIELDS.indexOf(this.source) >= 0) return this.source;
        return FIELDS.reduce((a, b) => (this.score[b] > this.score[a] + 1 ? b : a), 'title');
    }
    setSource(s) { if (s !== this.source) { this.source = s; this.lines = []; if (this.last) this._push(this.last[this.field()]); } }
    /** The song changes line by line (true once a few lines came). */
    live() { return this.score[this.field()] >= 2; }

    /** What the car tells now; true when a new line came. */
    feed(t) {
        if (!t) return false;
        const cur = {};
        FIELDS.forEach((f) => { cur[f] = String(t[f] || '').replace(/\s+/g, ' ').trim(); });
        const was = this.last;
        this.last = cur;
        if (was) {
            const diff = FIELDS.filter((f) => cur[f] !== was[f]);
            if (!diff.length) return false;
            const before = this.field();
            if (diff.length === 1) this.score[diff[0]] = Math.min(20, this.score[diff[0]] + 1);
            const f = this.field();
            if (f !== before) this.lines = [];
            // title and artist both new, and neither only swapped a line: another song, its lines start over
            if (diff.length > 1) this.lines = [];
            if (diff.indexOf(f) < 0 && f === before) return false;
            return this._push(cur[f]);
        }
        return this._push(cur[this.field()]);
    }
    _push(s) {
        const text = this.clean(s).replace(/\s+/g, ' ').trim();
        const top = this.lines[this.lines.length - 1];
        this.at = this.now();
        if (!text || (top && top.text === text)) return false;
        const t = Math.max(this.pos() + LEAD_MS, top ? top.t + 1 : 0);
        this.lines = this.lines.concat([{ t, text }]).slice(-KEEP);
        this.count++;
        return true;
    }
    /** ms since the car last told a new line. */
    age() { return this.now() - this.at; }
    text() { const l = this.lines[this.lines.length - 1]; return l ? l.text : ''; }
}

module.exports = { Lines };
