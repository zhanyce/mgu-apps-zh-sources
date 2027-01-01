'use strict';
/**
 * regen-request.js - asks the diesel engine unit (DDE, 0x12) for a particulate filter regeneration: the one write
 * DPF Monitoring can send, only from the Regeneration page (Settings > Experimental, off by default), only after the
 * driver has confirmed it twice.
 *
 * The request is a WriteDataByIdentifier (2E) of 5FB4, the SGBD's CSF service record (ABGLEICH_CSF_PROG, CSF_WERTE),
 * as BimmerLink sends it from its DPF screen: a record of zeros but for QFL, the fuel burnt since the last
 * regeneration, set to 200.00 l (4E 20, x 0.01 l). The engine unit then counts a regeneration as due and runs it as
 * soon as the driving allows (engine warm, 20-30 min at a steady 60 km/h or more). 6E 5F B4 = accepted.
 *   d83 (DDE 8.3)           2E 5F B4 + 95 bytes, QFL in the record's bytes 43-44
 *   d7x / d94 (DDE 7 / 9)   2E 5F B4 04 06 05 + 94 bytes (service case 06, EEPROM value 05 = QFL), QFL in bytes 45-46
 * An engine unit of another family gets nothing. The write goes over its own link (kit/diag.js), opened on the first
 * request; every read stays on the read-only link.
 *
 * Just before the write the engine unit is asked again (opts.check): it must be the same unit, with no regeneration
 * running or requested and none blocked; anything it doesn't tell stops the request. The 10 minutes start before the
 * write, whatever comes back, and outlive a restart (opts.lastAt / onAttempt): without an answer the engine unit may
 * still have taken it. Only a refusal, or a write that never left the head unit, ends them.
 *
 *   const rq = new RegenRequest({ signals, log, lastAt, onAttempt(at) });   // at: Date.now() of the attempt, 0 = none
 *   rq.blocked(s)            -> null (may send) or why not; s = { family, live, running, lock, coolant, demo }
 *   await rq.send(fam, opts) -> { ok: true } | { ok: false, why, unknown }   // unknown: sent, no answer
 *     opts = { demo } or { was: { opMode, pid8b }, check: async () => ({ same, regenReq, lock, opMode, pid8b }), still() }
 */
const { Diag, NRC, replyTo } = require('./kit/diag');

const DDE = 0x12;
const DID = [0x5F, 0xB4];
const QFL = [0x4E, 0x20];                 // 200.00 l
const WARM_C = 75;                        // coolant: a regeneration needs a warm engine
const AGAIN_MS = 10 * 60 * 1000;          // after a request, none for 10 minutes
const CHECK_MS = 8000;                    // the check before the write is good for this long

/** The bytes after 2E for an engine unit family, or null. */
function record(family) {
    let rec, at;
    if (family === 'd83') { rec = new Array(95).fill(0); at = 43; }
    else if (family === 'd7x' || family === 'd94') { rec = [0x04, 0x06, 0x05].concat(new Array(94).fill(0)); at = 45; }
    else return null;
    rec[at] = QFL[0]; rec[at + 1] = QFL[1];
    return DID.concat(rec);
}

const LOCKED = 'The engine unit blocks regenerations now', UNKNOWN = 'Regeneration state or lock not known';

const mono = () => { const h = process.hrtime(); return h[0] * 1000 + h[1] / 1e6; };

class RegenRequest {
    constructor(opts) {
        this.signals = opts.signals;
        this.log = opts.log || { info() {}, warn() {} };
        this.diag = null;
        this.sending = false;
        this.at = null;                                   // the last attempt, on the monotonic clock
        this.lastAt = opts.lastAt || 0;                   // the same on the wall clock, kept over a restart
        this.onAttempt = opts.onAttempt || (() => {});
    }

    attempt(at) { this.at = at ? mono() : null; this.lastAt = at; this.onAttempt(at); }

    recent() {
        const age = Date.now() - this.lastAt;             // under 0: the clock was set back, it tells nothing
        return (this.at !== null && mono() - this.at < AGAIN_MS) || (!!this.lastAt && age >= 0 && age < AGAIN_MS);
    }

    blocked(s) {
        if (this.sending) return 'Sending...';
        if (s.running) return 'A regeneration is running';
        if (typeof s.lock === 'number' && s.lock !== 0) return LOCKED;
        if (s.demo) return null;
        if (!record(s.family)) return 'Not for this engine unit';
        if (!s.live) return 'The engine unit is not answering';
        if (s.lock !== 0) return UNKNOWN;
        if (typeof s.coolant === 'number' && s.coolant < WARM_C) return 'Engine not warm yet (coolant under ' + WARM_C + ' °C)';
        if (this.recent()) return 'Already requested';
        return null;
    }

    /** What the engine unit says just before the write: null (may send) or why not. was = its flags as last read. */
    static recheck(now, was) {
        if (!now || !now.same) return 'The engine unit is not answering';
        const has = (v) => typeof v === 'number';
        if ((has(now.opMode) && (now.opMode >>> 1) & 1) || (has(now.pid8b) && now.pid8b & 1)) return 'A regeneration is running';
        if (has(now.lock) && now.lock !== 0) return LOCKED;
        if (now.regenReq >= 1 && now.regenReq <= 6) return 'Already requested';
        // a flag it had a moment ago and doesn't tell now may hide a regeneration
        const lost = ['opMode', 'pid8b'].some((k) => was && has(was[k]) && !has(now[k]));
        return now.lock !== 0 || now.regenReq !== 0 || lost ? UNKNOWN : null;
    }

    async send(family, opts) {
        if (this.sending) return { ok: false, why: 'Sending...' };
        const o = opts || {};
        if (o.demo) { this.at = mono(); return { ok: true, demo: true }; }
        const data = record(family);
        if (!data) return { ok: false, why: 'Not for this engine unit' };
        this.sending = true;
        let wrote = false;
        try {
            if (!this.diag) { const g = new Diag(this.signals, this.log); await g.init(); if (g.p) this.diag = g; }
            if (!this.diag) return { ok: false, why: 'No diagnostic link' };
            const t0 = mono();
            const stop = RegenRequest.recheck(o.check ? await o.check() : null, o.was);
            if (stop) { this.log.info('regeneration request stopped before the write: ' + stop); return { ok: false, why: stop }; }
            if (mono() - t0 > CHECK_MS || (o.still && !o.still())) return { ok: false, why: 'The engine unit is not answering' };
            this.attempt(Date.now());
            wrote = true;
            this.log.info('regeneration request confirmed by the driver: 2E 5F B4 to the DDE (' + family + ')');
            const u = await this.diag.physical(DDE, 0x2E, data, 5000, replyTo(0x2E, DID));
            if (u && u[0] === 0x6E) { this.log.info('regeneration request accepted'); return { ok: true }; }
            const why = !u ? 'No answer' : u[0] === 0x7F ? 'Refused: ' + (NRC[u[2]] || 'NRC ' + u[2]) : 'Unexpected answer';
            this.log.warn('regeneration request: ' + why);
            if (u && u[0] === 0x7F) this.attempt(0);
            return { ok: false, why, unknown: !u };
        } catch (e) {
            const m = String(e && e.message || e);
            this.log.warn('regeneration request: ' + m);
            // turned away by the head unit's transport: it never left; anything else may have
            if (/^transport refused/.test(m)) { this.attempt(0); wrote = false; }
            return { ok: false, why: wrote ? 'No answer' : 'No diagnostic link', unknown: wrote };
        } finally { this.sending = false; }
    }
}

RegenRequest.record = record;
RegenRequest.WARM_C = WARM_C;
RegenRequest.AGAIN_MS = AGAIN_MS;
module.exports = { RegenRequest };
