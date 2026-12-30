'use strict';
/**
 * vehicle.js - what the HUD pages show about the car: speed, coolant and oil, the tyres (tyres.js, Redline's), and
 * this trip's distance, time and average speed worked out from the speed. Read only. Scalings: the kit's car.js.
 * Each value is null until the car sends it, and again once it is old. Node 8.
 */
const Tyres = require('./tyres');
const CDS = 'de.bmw.infotainment.vehicle.CDS', V2 = 'de.bmw.infotainment.vehicle.Vehicle2';
const WHEEL = 'de.bmw.infotainment.controlelements.SteeringWheelPushButton';
const STALE = { speed: 5000, temp: 60000 };
// warning limits, °C and share of the target pressure; the value has to hold for HOLD_MS
const LIMIT = { coolant: 118, oil: 135 }, CLEAR = 5, HOLD_MS = 5000;
const DOUBLE_MS = 700;

const num = (v) => typeof v === 'number' && isFinite(v);

/** An enum or struct as the car sends it: pressed true / false, null when not valid. */
function pressed(v) {
    if (v && typeof v === 'object') v = v[Object.keys(v)[0]];
    if (typeof v === 'string') return v === 'SIGNAL_UNGUELTIG' ? null : v === 'TASTER_GEDRUECKT';
    return typeof v === 'number' ? (v === 3 ? null : v === 1) : null;
}

class Vehicle {
    constructor(log, now) {
        this.log = log; this.now = now || Date.now;
        this.v = {}; this.at = {};
        this.tyres = new Tyres(log, null);
        this.trip = { m: 0, ms: 0, moving: 0 }; this.lastSpeed = null;
        this.over = {}; this.active = {};
        this.down = false; this.pressAt = -1e9; this.onDouble = null;
    }
    _put(k, v) { this.v[k] = v; this.at[k] = this.now(); }
    _get(k, age) { return num(this.v[k]) && this.now() - this.at[k] < age ? this.v[k] : null; }
    speed() { return this._get('speed', STALE.speed); }
    coolant() { return this._get('coolant', STALE.temp); }
    oil() { return this._get('oil', STALE.temp); }

    feedSpeed(raw) {
        if (!num(raw) || raw >= 65535) return;
        const kmh = raw * 0.015625, now = this.now(), l = this.lastSpeed;
        if (kmh > 320) return;
        if (l && now - l.t < 3000) {
            const dt = now - l.t, m = (kmh + l.v) / 2 / 3.6 * dt / 1000;
            this.trip.m += m; this.trip.ms += dt;
            if ((kmh + l.v) / 2 > 1) this.trip.moving += dt;
        }
        this.lastSpeed = { v: kmh, t: now };
        this._put('speed', kmh);
    }
    feedTemps(v) {
        if (!v) return;
        const c = v.temperatureEngineDrive, o = v.temperatureEngineOilDrive;
        if (num(c) && c < 255 && c > 0) this._put('coolant', c - 48);
        if (num(o) && o < 255 && o > 0) this._put('oil', o - 48);
    }
    feedMenu(v) {
        const p = pressed(v);
        if (p === null) return;
        if (p && !this.down) {
            const now = this.now();
            if (now - this.pressAt < DOUBLE_MS) { this.pressAt = -1e9; if (this.onDouble) this.onDouble(); } else this.pressAt = now;
        }
        this.down = p;
    }

    start(signals) {
        const g = (fn) => (v) => { try { fn(v); } catch (e) { this.log.warn('vehicle: ' + e.message); } };
        const watch = (i, h) => signals.watch(i, '1', h, this.log).then((s) => { if (s && s.error) this.log.info('vehicle: ' + i.split('.').pop() + ' not there: ' + s.error); }, () => {});
        watch(V2, { statusCarSpeed2: g((v) => this.feedSpeed(v && v.speedVehicleCentreOfGravity)) });
        watch(CDS, { statusEngineTemperature: g((v) => this.feedTemps(v)) });
        watch(WHEEL, { statusSpecialFunctionButton: g((v) => this.feedMenu(v)) });
        const t = this.tyres.handlers();
        Object.keys(t).forEach((i) => watch(i, t[i]));
    }

    /** What is wrong now: [{ id, title, text }], each only after it held for HOLD_MS. */
    alerts() {
        const now = this.now(), out = [];
        const check = (id, bad, still, title, text) => {
            if (this.active[id] ? still : bad) {
                if (!this.over[id]) this.over[id] = now;
                if (now - this.over[id] >= HOLD_MS) { this.active[id] = true; out.push({ id, title, text }); }
            } else { this.over[id] = 0; this.active[id] = false; }
        };
        const c = this.coolant(), o = this.oil(), ty = this.tyres.value(), NAMES = { FL: '左前', FR: '右前', RL: '左后', RR: '右后' };
        check('coolant', c !== null && c >= LIMIT.coolant, c !== null && c > LIMIT.coolant - CLEAR, '水温过高', Math.round(c) + ' °C');
        check('oil', o !== null && o >= LIMIT.oil, o !== null && o > LIMIT.oil - CLEAR, '油温过高', Math.round(o) + ' °C');
        const low = Tyres.lowCorners(ty);
        check('tyre' + low.join(''), low.length > 0, low.length > 0, '胎压偏低', low.map((k) => NAMES[k] + ' ' + Tyres.fmtP(ty.p[k], 'bar')).join('  ') + ' bar');
        return out;
    }
}
module.exports = { Vehicle, Tyres, LIMIT, pressed };
