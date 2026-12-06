'use strict';
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const DURS = [15, 30, 60, 120, 300, 600], FONTS = { Small: 20, Medium: 24, Large: 30 }, LINE = 50, MAX_EXTRA = 6;
const GROUPS = { ess: 'Essentials', chal: 'Challenges', skill: 'Skills & training' };
// API base: same origin when served by Express (Render, localhost:3000). Fallback only for a plain file:// open.
const API = location.protocol === 'file:' ? 'http://localhost:3000' : '';
const WAKE_MS = 4000, NET_TIMEOUT = 70000;
const MODES = [
    { id: 'focus', g: 'ess', i: '🎯', t: 'Focus', d: 'The classic. Live letter-by-letter highlighting.', v: 'inline' },
    { id: 'input', g: 'ess', i: '⌨', t: 'TypingTQ', d: 'Text up top, you type below. Type freely.', v: 'box' },
    { id: 'word', g: 'ess', i: '🔤', t: 'Word Hint', d: 'One word at a time, with letter feedback.', v: 'word' },
    { id: 'guided', g: 'ess', i: '🧭', t: 'Guided', d: 'Only your current word is marked.', v: 'guided' },
    { id: 'sudden', g: 'chal', i: '💀', t: 'Sudden Death', d: 'The first misspelled word ends your run.', v: 'inline', sudden: 1 },
    { id: 'noback', g: 'chal', i: '🚫', t: 'No Backspace', d: 'Every key you press is final.', v: 'inline', nb: 1 },
    { id: 'blind', g: 'chal', i: '🙈', t: 'Blind', d: 'Text is visible, your typing is hidden.', v: 'box', blind: 1 },
    { id: 'burst', g: 'chal', i: '💥', t: 'Burst', d: '10 seconds flat out. Pure sprint.', v: 'inline', fixed: 10 },
    { id: 'zen', g: 'chal', i: '🧘', t: 'Zen', d: '40 relaxed words, no timer.', v: 'inline', timed: 0, words: 40 },
    { id: 'marathon', g: 'chal', i: '🏃', t: 'Marathon', d: '150 words. Just finish the run.', v: 'inline', timed: 0, words: 150 },
    { id: 'numbers', g: 'skill', i: '🔢', t: 'Numbers', d: 'Digits only. Train that top row.', v: 'inline', cs: 'numbers' },
    { id: 'caps', g: 'skill', i: '🔠', t: 'Caps', d: 'Mixed-case words. Forces you to use Shift.', v: 'inline', cs: 'caps' },
    { id: 'signs', g: 'skill', i: '🔣', t: 'Signs', d: 'Your passage blended with symbols: @ # $ % & brackets and more.', v: 'inline', cs: 'signs' },
    { id: 'drill', g: 'skill', i: '🎯', t: 'Drill', d: 'Built from the words you miss most. Turn weaknesses into strengths.', v: 'inline', cs: 'drill' }];
const MODE = {}; MODES.forEach(m => MODE[m.id] = m);
const FALLBACK = "The quick brown fox jumps over the lazy dog. Practice makes progress, so keep your eyes on the screen and let your fingers find the keys. Speed comes from accuracy, and accuracy comes from slow, steady, relaxed typing every single day. Great typists build rhythm before speed, they read ahead, breathe evenly, and never look down at the keyboard while the words flow across the page. Small habits, repeated daily, turn into skill; patience, not panic, wins the race.";
let TEXTS = [];
let S = { settings: { dur: 60, punct: true, mode: 'focus', font: 24, osk: false, sound: true, dark: true, text: '', para: 0, goal: 10, name: '', fx: false, bkey: '' }, hist: [], xpBase: 0 };
try {
    const x = JSON.parse(localStorage.getItem('tm'));
    if (x && typeof x === 'object') {
        if (x.settings && typeof x.settings === 'object') Object.assign(S.settings, x.settings);
        if (Array.isArray(x.hist)) S.hist = x.hist.filter(e => e && typeof e === 'object' && isFinite(e.wpm) && isFinite(e.acc) && typeof e.t === 'string');
        S.xpBase = +x.xpBase || 0;
    }
} catch (e) { }
const st = S.settings;
if (typeof st.text !== 'string') st.text = '';
if (typeof st.name !== 'string') st.name = '';
st.name = st.name.trim().slice(0, 20);
if (typeof st.bkey !== 'string') st.bkey = '';
st.fx = st.fx === true; // effects are OFF by default
st.para = +st.para || 0;
if (!MODE[st.mode]) st.mode = 'focus';
if (!DURS.includes(st.dur)) st.dur = 60;
if (!Object.values(FONTS).includes(st.font)) st.font = 24;
if (!(st.goal > 0)) st.goal = 10;
const save = () => { try { localStorage.setItem('tm', JSON.stringify(S)) } catch (e) { } };
// ---------- sound
let AC = null;
function beep(f, d, type = 'sine', v = .08) {
    if (!st.sound) return;
    try {
        AC = AC || new (window.AudioContext || window.webkitAudioContext)();
        if (AC.state === 'suspended') AC.resume();
        const o = AC.createOscillator(), g = AC.createGain();
        o.type = type; o.frequency.value = f;
        g.gain.setValueAtTime(v, AC.currentTime); g.gain.exponentialRampToValueAtTime(.0001, AC.currentTime + d);
        o.connect(g).connect(AC.destination); o.start(); o.stop(AC.currentTime + d);
    } catch (e) { }
}
const snd = {
    click: () => beep(170 + Math.random() * 40, .04, 'triangle', .1),
    error: () => beep(130, .12, 'sawtooth', .06),
    finish: () => { beep(784, .3); setTimeout(() => beep(1046, .4), 110) },
    fail: () => { beep(196, .3); setTimeout(() => beep(147, .4), 120) },
    win: () => [523, 659, 784, 1046, 1318].forEach((f, i) => setTimeout(() => beep(f, .7), i * 90))
};
// ---------- words
const pretty = f => { const x = f.replace(/\.txt$/i, '').replace(/[_-]/g, ' ').trim(); return x ? x[0].toUpperCase() + x.slice(1) : f };
const curFile = () => st.text ? TEXTS.find(t => t.name === st.text) : null;
const paras = f => f.text.split(/\r?\n\s*\r?\n/).map(p => p.trim()).filter(Boolean);
let tokenPos = 0, textUsed = '', lastRand = '', psgName = '', psgPara = 0;
function tokens(punct) {
    let text = FALLBACK; const f = curFile();
    if (f) { const p = paras(f); if (st.para > 0 && st.para <= p.length) text = p[st.para - 1]; else if (p.length) text = p.join('\n\n') }
    else if (TEXTS.length) { const r = TEXTS[Math.floor(Math.random() * TEXTS.length)]; text = r.text; lastRand = r.name }
    const t = text.replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/[—–]/g, '-').replace(/--/g, ' ').split(/\s+/).filter(Boolean);
    const r = punct ? t.filter(w => /^[A-Za-z0-9.,;:!?'"()\-]+$/.test(w) && w.length <= 16) : t.map(w => w.toLowerCase().replace(/[^a-z]/g, '')).filter(w => w && w.length <= 14);
    return r.length ? r : ['the', 'quick', 'brown', 'fox']
}
const rcase = w => [...w].map(c => Math.random() < .42 ? c.toUpperCase() : c.toLowerCase()).join('');
const pick = a => a[Math.floor(Math.random() * a.length)];
const rnd = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
const shuffle = a => { const r = a.slice(); for (let i = r.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1));[r[i], r[j]] = [r[j], r[i]] } return r };
// ---------- Signs mode
const SIGNS = {
    wrap: [['(', ')'], ['[', ']'], ['{', '}'], ['<', '>'], ['"', '"'], ["'", "'"]],
    tag: ['@', '#', '~'],
    tail: ['!', '?', '%', '&', ';', ':'],
    join: ['+', '/', '&', '_', '=', '-', '|'],
    solo: ['&', '+', '=', '%', '#', '@', '*', '/', '|', '~', '^', '>', '<']
};
const SIGN_NUMS = [
    () => '$' + rnd(5, 99), () => rnd(5, 99) + '%', () => '#' + rnd(1, 99),
    () => { const a = rnd(2, 9), b = rnd(2, 9); return a + '+' + b + '=' + (a + b) },
    () => { const a = rnd(2, 9), b = rnd(2, 9); return a + '*' + b },
    () => rnd(1, 20) + '/' + rnd(1, 20)
];
function splitWord(w) {
    const m = /^([^A-Za-z0-9]*)(.*?)([^A-Za-z0-9]*)$/.exec(w) || [w, '', w, ''];
    return { core: m[2], tail: (m[3].match(/[.,;:!?]+$/) || [''])[0] };
}
function blend(list, n) {
    const out = []; let i = 0, run = 0, last = '';
    while (out.length < n) {
        const w = list[i++ % list.length], { core, tail } = splitWord(w);
        let kind = 'plain';
        if (core && run < 2) {
            const r = Math.random();
            kind = r < .52 ? 'plain' : r < .64 ? 'wrap' : r < .72 ? 'tag' : r < .79 ? 'tail' : r < .86 ? 'join' : r < .94 ? 'num' : 'solo';
            if (kind === last && kind !== 'plain') kind = 'plain';
        }
        let made = null;
        if (kind === 'wrap') { const [a, b] = pick(SIGNS.wrap); made = a + core + b + tail }
        else if (kind === 'tag') made = pick(SIGNS.tag) + core + tail;
        else if (kind === 'tail' && !tail) made = core + pick(SIGNS.tail);
        else if (kind === 'join' && !tail) {
            const v = splitWord(list[i % list.length]).core;
            if (v && core.length + v.length <= 14) { i++; made = core + pick(SIGNS.join) + v }
        }
        if (made !== null) { out.push(made); run++; last = kind }
        else if (kind === 'num' || kind === 'solo') {
            out.push(kind === 'num' ? pick(SIGN_NUMS)() : pick(SIGNS.solo));
            if (out.length < n) out.push(w);
            run++; last = kind;
        } else { out.push(w); run = 0; last = 'plain' }
    }
    return { words: out.slice(0, n), used: i };
}
function weakWords(last = 100) { const t = {}; S.hist.slice(-last).forEach(e => Object.entries(e.mw || {}).forEach(([k, v]) => t[k] = (t[k] || 0) + v)); return Object.entries(t).sort((a, b) => b[1] - a[1]) }
function getWords(n, cs) {
    if (cs === 'numbers') return Array.from({ length: n }, () => { const k = [1, 2, 2, 3, 3, 4][Math.floor(Math.random() * 6)], v = Math.floor(Math.random() * 10 ** k); return Math.random() < .35 ? String(v).padStart(k, '0') : String(v) });
    if (cs === 'drill') {
        const pool = weakWords().slice(0, 30).map(x => x[0]), base = shuffle(tokens(false)), out = [];
        const mix = pool.length ? pool.concat(pool.length < 8 ? base.slice(0, 8) : []) : base.slice(0, 30);
        while (out.length < n) out.push(...shuffle(mix));
        return out.slice(0, n);
    }
    if (cs === 'signs') {
        let t = tokens(true); const need = n * 2;
        if (curFile()) {
            const base = Array.from({ length: need }, (_, i) => t[(tokenPos + i) % t.length]), r = blend(base, n);
            tokenPos = (tokenPos + r.used) % t.length; return r.words;
        }
        while (t.length < need) t = t.concat(t);
        const p = Math.floor(Math.random() * (t.length - need + 1));
        return blend(t.slice(p, p + need), n).words;
    }
    let t = tokens(st.punct), out;
    if (curFile()) { out = []; for (let i = 0; i < n; i++)out.push(t[(tokenPos + i) % t.length]); tokenPos = (tokenPos + n) % t.length }
    else { while (t.length < n) t = t.concat(t); const p = Math.floor(Math.random() * (t.length - n + 1)); out = t.slice(p, p + n) }
    return cs === 'caps' ? out.map(rcase) : out
}
// ---------- Data folder loading
const lsGet = k => { try { const v = JSON.parse(localStorage.getItem(k)); return Array.isArray(v) ? v : [] } catch (e) { return [] } };
async function loadData() {
    let files = [];
    try {
        let names = null;
        try { const r = await fetch('Data/manifest.json'); if (r.ok) names = await r.json() } catch (e) { }
        if (!names) { try { const r = await fetch('Data/'); if (r.ok) { const h = await r.text(); names = [...h.matchAll(/href="([^"]+\.txt)"/gi)].map(m => decodeURIComponent(m[1].split('/').pop())) } } catch (e) { } }
        if (Array.isArray(names)) for (const n of names) { try { const r = await fetch('Data/' + encodeURIComponent(n)); if (r.ok) files.push({ name: n, text: await r.text() }) } catch (e) { } }
    } catch (e) { }
    if (!files.length && Array.isArray(window.DATA_TEXTS)) files = window.DATA_TEXTS.slice();
    if (!files.length) files = lsGet('tm_data');
    const by = (a, b) => a.name.localeCompare(b.name);
    TEXTS = [...files.sort(by), ...lsGet('tm_texts').sort(by)];
    fillTexts(); refreshSettings()
}
function fillTexts() {
    const f = curFile(); if (!f && st.text) { st.text = ''; st.para = 0 }
    const ps = f ? paras(f) : []; if (st.para > ps.length) st.para = 0;
    const opts = '<option value="">🎲  Random text</option>' + TEXTS.map(t => `<option value="${esc(t.name)}">📖  ${esc(pretty(t.name))}</option>`).join('');
    const po = '<option value="0">📄  Whole text</option>' + ps.map((p, i) => { let v = p.replace(/\s+/g, ' ').slice(0, 42); if (p.length > 42) v += '…'; return `<option value="${i + 1}">${i + 1}.  ${esc(v)}</option>` }).join('');
    $$('.textSel').forEach(e => { e.innerHTML = opts; e.value = st.text });
    $$('.paraSel').forEach(e => { e.innerHTML = po; e.value = st.para; e.disabled = !f })
}
// ---------- session
class Session {
    constructor(words, dur, o) {
        this.words = words; this.dur = dur; Object.assign(this, { sudden: 0, timed: 1, nb: 0 }, o);
        this.entered = []; this.cur = ''; this.wrong = {};
        this.start = null; this.end = null; this.keys = 0; this.backs = 0;
        this.cum = []; this.inst = []; this.ls = 0; this.lc = 0; this.failed = false;
    }
    get idx() { return this.entered.length }
    get typed() { return this.entered.join(' ') + (this.entered.length ? ' ' : '') + this.cur }
    get err() { return Object.keys(this.wrong).length }
    el() { if (!this.start) return 0; return Math.min(((this.end ?? performance.now()) - this.start) / 1000, this.dur) }
    rem() { return Math.max(0, this.dur - this.el()) }
    done() { return this.failed || this.idx >= this.words.length || this.rem() <= 0 }
    correctChars() { let c = 0; this.entered.forEach((g, i) => { if (g === this.words[i]) c += g.length + 1 }); const w = this.words[this.idx] || ''; if (this.cur && w.startsWith(this.cur)) c += this.cur.length; return c }
    wpm() { return this.correctChars() / 5 / (Math.max(this.el(), 1) / 60) }
    raw() { return this.typed.length / 5 / (Math.max(this.el(), 1) / 60) }
    acc() { return this.idx ? (this.idx - this.err) / this.idx * 100 : 100 }
    results() { return this.entered.map((g, i) => g === this.words[i]) }
    sample() { if (!this.start) return; const s = Math.floor(this.el()); while (this.ls < s) { this.ls++; const c = this.correctChars(); this.cum.push(c / 5 / (this.ls / 60)); this.inst.push((c - this.lc) / 5 * 60); this.lc = c } }
    cons() { if (this.inst.length < 3) return null; const m = this.inst.reduce((a, b) => a + b) / this.inst.length; if (m <= 0) return 0; const sd = Math.sqrt(this.inst.reduce((a, b) => a + (b - m) ** 2, 0) / this.inst.length); return Math.max(0, Math.min(100, 100 - sd / m * 100)) }
    peak() { const a = this.inst; if (a.length >= 3) { let b = 0; for (let i = 0; i <= a.length - 3; i++)b = Math.max(b, (a[i] + a[i + 1] + a[i + 2]) / 3); return b } return a.length ? Math.max(...a) : this.wpm() }
    commit() {
        const i = this.idx, w = this.words[i], g = this.cur;
        this.entered.push(g); this.cur = '';
        if (g !== w) { this.wrong[i] = { e: w, g, t: this.el() }; if (this.sudden) this.failed = true }
    }
    type(k) {
        if (this.done()) return;
        if (!this.start) this.start = performance.now();
        const w = this.words[this.idx] || '';
        if (k === ' ') { if (!this.cur.length) return; this.keys++; this.commit(); return }
        this.keys++;
        if (this.cur.length >= w.length + MAX_EXTRA) return;
        this.cur += k;
        if (this.idx === this.words.length - 1 && this.cur === w) this.commit();
    }
    back() {
        if (this.nb) return false;
        if (this.cur.length) { this.cur = this.cur.slice(0, -1); this.backs++; return true }
        if (this.entered.length) { const i = this.entered.length - 1; this.cur = this.entered.pop(); delete this.wrong[i]; this.backs++; return true }
        return false;
    }
    lines() { if (this._l && this._n === this.words.length) return this._l; const L = []; let l = [], u = 0; this.words.forEach((w, i) => { if (l.length && u + w.length + 1 > LINE) { L.push(l); l = []; u = 0 } l.push(i); u += w.length + 1 }); L.push(l); this._n = this.words.length; return this._l = L }
}
function missKeys(wrong) { const m = {}; Object.values(wrong).forEach(({ e, g }) => { let p = 0; while (p < e.length && p < g.length && e[p] === g[p]) p++; const c = e[p]; if (c) { const n = c === ' ' ? 'space' : c.toLowerCase(); m[n] = (m[n] || 0) + 1 } }); return m }
function missWords(wrong) { const m = {}; Object.values(wrong).forEach(({ e }) => { const w = e.replace(/^[^A-Za-z0-9]+|[^A-Za-z0-9]+$/g, '') || e; m[w] = (m[w] || 0) + 1 }); return m }
// ---------- rendering helpers
function wordHTML(s, i) {
    const w = s.words[i];
    if (i < s.idx) return `<span class="${s.entered[i] === w ? 'c-ok' : 'c-bad'}">${esc(w)}</span>`;
    if (i > s.idx) return `<span class="c-dim">${esc(w)}</span>`;
    let o = ''; const t = s.cur;
    for (let p = 0; p < w.length; p++)o += p < t.length ? `<span class="${t[p] === w[p] ? 'l-ok' : 'l-bad'}">${esc(w[p])}</span>` : p === t.length ? `<span class="l-next">${esc(w[p])}</span>` : `<span class="l-rest">${esc(w[p])}</span>`;
    for (const c of t.slice(w.length)) o += `<span class="l-bad">${esc(c)}</span>`; return o
}
const nb = () => '&nbsp;';
// ---------- progression
const TITLES = ['Rookie', 'Apprentice', 'Typist', 'Skilled', 'Expert', 'Master', 'Grandmaster'];
const dayKey = d => d.toLocaleDateString('sv');
const xpOf = e => Math.round((e.cw ?? Math.round(e.wpm * (e.secs || 0) / 60)) * 5 * (e.acc >= 95 ? 1.2 : 1));
const xpTotal = h => S.xpBase + h.reduce((x, e) => x + xpOf(e), 0);
function levelInfo(xp = xpTotal(S.hist)) {
    let l = 1; while (xp >= 60 * l * l) l++;
    const lo = 60 * (l - 1) ** 2, hi = 60 * l * l;
    return { xp, l, t: TITLES[Math.min(TITLES.length - 1, Math.floor((l - 1) / 3))], p: (xp - lo) / (hi - lo), need: Math.ceil(hi - xp) };
}
function streak(h) {
    const days = new Set(h.map(e => e.t.slice(0, 10))); const d = new Date(); d.setHours(0, 0, 0, 0);
    if (!days.has(dayKey(d))) d.setDate(d.getDate() - 1);
    let n = 0; while (days.has(dayKey(d))) { n++; d.setDate(d.getDate() - 1) } return n;
}
const todayMin = () => { const k = dayKey(new Date()); return S.hist.filter(e => e.t.startsWith(k)).reduce((x, e) => x + (e.secs || 0), 0) / 60 };
const ACH = [
    { id: 'first', i: '🚀', t: 'First steps', d: 'Finish your first run', f: c => c.n >= 1 },
    { id: 'n10', i: '🔟', t: 'Getting serious', d: 'Finish 10 runs', f: c => c.n >= 10 },
    { id: 'n50', i: '🏋️', t: 'Dedicated', d: 'Finish 50 runs', f: c => c.n >= 50 },
    { id: 'n100', i: '💯', t: 'Centurion', d: 'Finish 100 runs', f: c => c.n >= 100 },
    { id: 'w30', i: '🐢', t: 'Warming up', d: 'Reach 30 WPM', f: c => c.best >= 30 },
    { id: 'w50', i: '🐇', t: 'Quick fingers', d: 'Reach 50 WPM', f: c => c.best >= 50 },
    { id: 'w70', i: '⚡', t: 'Lightning', d: 'Reach 70 WPM', f: c => c.best >= 70 },
    { id: 'w100', i: '🔥', t: 'Elite typist', d: 'Reach 100 WPM', f: c => c.best >= 100 },
    { id: 'acc', i: '🎯', t: 'Sharpshooter', d: '98% word accuracy in a 30s+ run', f: c => c.h.some(e => e.secs >= 30 && e.acc >= 98) },
    { id: 'flaw', i: '✨', t: 'Flawless', d: 'A 30s+ run with zero word errors', f: c => c.h.some(e => e.secs >= 30 && e.errors === 0) },
    { id: 'sd', i: '💀', t: 'Survivor', d: 'Finish a 30s+ Sudden Death run', f: c => c.h.some(e => e.mid === 'sudden' && !e.failed && e.secs >= 30) },
    { id: 'sg', i: '🔣', t: 'Symbol master', d: '30 WPM at 90%+ in Signs mode', f: c => c.h.some(e => e.mid === 'signs' && e.wpm >= 30 && e.acc >= 90) },
    { id: 'dr', i: '🛠️', t: 'Fixer-upper', d: 'Finish a Drill run at 90%+', f: c => c.h.some(e => e.mid === 'drill' && e.acc >= 90) },
    { id: 'mar', i: '🏃', t: 'Marathoner', d: 'Type all 150 words in Marathon', f: c => c.h.some(e => e.mid === 'marathon' && (e.words || 0) >= 150) },
    { id: 'str3', i: '📅', t: 'On a roll', d: 'Practise 3 days in a row', f: c => c.streak >= 3 },
    { id: 'str7', i: '🗓️', t: 'Habit formed', d: 'Practise 7 days in a row', f: c => c.streak >= 7 },
    { id: 'hour', i: '⏳', t: 'Time well spent', d: 'Practise for 60 minutes in total', f: c => c.min >= 60 }];
const achIds = h => { const c = { h, n: h.length, best: Math.max(0, ...h.map(e => e.wpm)), streak: streak(h), min: h.reduce((x, e) => x + (e.secs || 0), 0) / 60 }; return new Set(ACH.filter(a => a.f(c)).map(a => a.id)) };
// ---------- passages
const passKey = (n, p) => n + '|' + (p || 0);
const passOf = e => e.psg ? { n: e.psg, p: e.pp || 0 } : e.text ? { n: e.text, p: 0 } : null;
function passStats() {
    const m = {};
    S.hist.forEach(e => { const p = passOf(e); if (!p) return; const k = passKey(p.n, p.p), r = m[k] || (m[k] = { n: p.n, p: p.p, c: 0, best: 0, acc: 0, last: '' }); r.c++; r.best = Math.max(r.best, e.wpm); r.acc += e.acc; r.last = e.t });
    return m
}
const passCount = (n, p) => { const r = passStats()[passKey(n, p)]; return r ? r.c : 0 };
const passName = (n, p) => pretty(n) + (p ? ' · Paragraph ' + p : '');
// ---------- online: leaderboard + score submission
const PEND = 'tm_pending';
const pendGet = () => lsGet(PEND);
const pendSet = a => { try { localStorage.setItem(PEND, JSON.stringify(a.slice(-50))) } catch (e) { } };

// fetch with a timeout so a sleeping free-tier server can't hang the UI forever
async function netFetch(path, opts = {}) {
    const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), NET_TIMEOUT);
    try { return await fetch(API + path, { ...opts, signal: ctl.signal }) }
    finally { clearTimeout(t) }
}
// true = delivered (or permanently rejected, so never retry); false = try again later
async function postRun(p) {
    try {
        const r = await netFetch('/api/submit', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(p) });
        if (r.status === 403) { reservedName(); return true }   // reserved name without the right code: drop the run
        return r.ok || r.status === 400;
    } catch (e) { return false }
}
let reservedShown = false;
function reservedName() {
    st.name = ''; st.bkey = ''; save();
    if (!reservedShown) { reservedShown = true; alert('That name is reserved for the builder. Please choose another name.') }
    checkName();
}
let flushing = false;
async function flushPending() {
    if (flushing) return; flushing = true;
    try {
        for (; ;) {
            const q = pendGet(); if (!q.length) break;
            if (!(await postRun(q[0]))) break;
            const n = pendGet(); n.shift(); pendSet(n);
        }
    } finally { flushing = false }
}
const runId = () => (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : Date.now() + '-' + Math.random().toString(36).slice(2, 10);
// runs are queued first, so a cold-starting server or a lost connection never drops a score
function submitRun(p) { pendSet([...pendGet(), p]); boardAt = 0; flushPending() }

// ---------- leaderboard v2
const BUILDER_NAME = 'haji suleman';
const normName = n => String(n || '').toLowerCase().replace(/\s+/g, ' ').trim();
const isBuilder = n => normName(n) === BUILDER_NAME;
const builderTag = '<span class="tag builder" title="Built TypingTQ">🛠 BUILDER</span>';
const lvlOf = xp => { let l = 1; while (xp >= 60 * l * l) l++; return l };
const titleOf = xp => TITLES[Math.min(TITLES.length - 1, Math.floor((lvlOf(xp) - 1) / 3))];
const MEDALS = ['🥇', '🥈', '🥉'];
const SORTS = {
    xp: { label: 'Total XP', unit: 'XP', val: p => p.xp, show: p => p.xp.toLocaleString() + ' XP', crown: ['👑 Champion', '🥈 Runner-up', '🥉 Challenger'] },
    wpm: { label: 'Fastest', unit: 'WPM', val: p => p.bestWpm, show: p => p.bestWpm + ' WPM', crown: ['⚡ Fastest Fingers', '🔥 Lightning', '💨 Speedster'] },
    acc: { label: 'Most accurate', unit: '%', val: p => +p.avgAcc, show: p => p.avgAcc + '%', crown: ['🎯 Sharpshooter', '✨ Precision', '🔬 Steady Hands'] },
    runs: { label: 'Most active', unit: 'runs', val: p => p.runs, show: p => p.runs + ' runs', crown: ['🏃 Marathoner', '💪 Grinder', '🔁 Regular'] }
};
let boardSort = 'xp', boardData = null, boardAt = 0;

const ago = ts => {
    if (!ts) return ''; const m = Math.round((Date.now() - new Date(ts)) / 6e4);
    if (m < 2) return 'just now'; if (m < 60) return m + 'm ago';
    const h = Math.round(m / 60); if (h < 24) return h + 'h ago';
    return Math.round(h / 24) + 'd ago';
};
const isMe = p => !!st.name && normName(p.name) === normName(st.name);
const initial = p => esc((p.name || '?').trim()[0] || '?').toUpperCase();

async function fetchBoard(force) {
    if (!force && boardData && Date.now() - boardAt < 30000) return boardData;
    const r = await netFetch('/api/leaderboard');
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const d = await r.json();
    if (!Array.isArray(d)) throw new Error('Bad response');
    boardData = d; boardAt = Date.now(); return d;
}
// accuracy ranking needs 3+ runs so a single perfect run can't take the crown
function ranked(data, key) {
    const K = SORTS[key];
    return data.filter(p => key !== 'acc' || p.runs >= 3).slice()
        .sort((a, b) => K.val(b) - K.val(a) || b.xp - a.xp)
        .map((p, i) => ({ ...p, rank: i + 1 }));
}
const tagsHTML = p =>
    (p.rank <= 3 ? `<span class="tag crown c${p.rank}">${SORTS[boardSort].crown[p.rank - 1]}</span>` : '') +
    (p.builder || isBuilder(p.name) ? builderTag : '') +
    (isMe(p) ? '<span class="tag you">YOU</span>' : '');

function renderBoard() {
    const el = $('#lbList'), K = SORTS[boardSort], list = ranked(boardData, boardSort);
    const players = boardData.length, runs = boardData.reduce((x, p) => x + p.runs, 0), xp = boardData.reduce((x, p) => x + p.xp, 0);
    const top = list.length ? Math.max(1, K.val(list[0])) : 1, mine = list.find(isMe);

    let you = '';
    if (mine) {
        const nxt = list[mine.rank - 2], gap = nxt ? K.val(nxt) - K.val(mine) : 0;
        you = `<div class="lbx-you"><div class="lbx-yr">#${mine.rank}</div><div><b>${esc(mine.name)}</b>${isBuilder(mine.name) ? ' ' + builderTag : ''}<br>
            <small>Lv ${lvlOf(mine.xp)} ${titleOf(mine.xp)} · ${K.show(mine)} · ` +
            (nxt ? (gap > 0 ? `${boardSort === 'acc' ? gap.toFixed(1) : Math.ceil(gap)} ${K.unit} to pass <b>${esc(nxt.name)}</b>` : `tied with <b>${esc(nxt.name)}</b>`) : '<b>you are on top 👑</b>') + `</small></div></div>`;
    } else if (st.name) {
        you = `<div class="lbx-you"><div class="lbx-yr">—</div><div><b>${esc(st.name)}</b><br><small>${boardSort === 'acc' ? 'Finish 3 runs to get an accuracy rank' : 'Finish a run to join the ranking'}</small></div></div>`;
    }

    const meta = p => `Lv ${lvlOf(p.xp)} ${titleOf(p.xp)}${MODE[p.favMode] ? ' · ' + MODE[p.favMode].i + ' ' + MODE[p.favMode].t : ''}${p.last ? ' · ' + ago(p.last) : ''}`;
    const hero = p => `<div class="lbx-pod p1 hero ${isMe(p) ? 'me' : ''}">
        <div class="lbx-crown">👑</div><i class="sp s1"></i><i class="sp s2"></i><i class="sp s3"></i>
        <div class="lbx-hl"><div class="lbx-medal">🥇</div><div class="lbx-av big">${initial(p)}</div></div>
        <div class="lbx-hm"><b class="lbx-pname">${esc(p.name)}</b><div class="lbx-tags">${tagsHTML(p)}</div><small>${meta(p)}</small></div>
        <div class="lbx-hr"><div class="lbx-pval">${K.show(p)}</div>
            <div class="lbx-hstats"><div><small>Best</small><b>${+p.bestWpm}</b></div><div><small>Acc</small><b>${esc(p.avgAcc)}%</b></div><div><small>Runs</small><b>${+p.runs}</b></div></div></div></div>`;
    const pod = p => `<div class="lbx-pod p${p.rank} ${isMe(p) ? 'me' : ''}">
        <div class="lbx-medal">${MEDALS[p.rank - 1]}</div><div class="lbx-av big">${initial(p)}</div>
        <b class="lbx-pname">${esc(p.name)}</b><div class="lbx-tags">${tagsHTML(p)}</div>
        <div class="lbx-pval">${K.show(p)}</div><small>Lv ${lvlOf(p.xp)} ${titleOf(p.xp)}</small></div>`;
    // the leader always comes first, full width; #2 and #3 sit side by side underneath
    const podium = list.length ? `<div class="lbx-podium">${hero(list[0])}${list.length > 1 ? `<div class="lbx-runners">${list.slice(1, 3).map(pod).join('')}</div>` : ''}</div>` : '';

    const row = p => `<div class="lbx-row ${isMe(p) ? 'me' : ''}">
        <div class="lbx-rank">${p.rank}</div><div class="lbx-av">${initial(p)}</div>
        <div class="lbx-main"><div class="lbx-name">${esc(p.name)}${tagsHTML(p)}</div>
            <small class="dim">Lv ${lvlOf(p.xp)} ${titleOf(p.xp)}${MODE[p.favMode] ? ' · ' + MODE[p.favMode].i + ' ' + MODE[p.favMode].t : ''}${p.last ? ' · ' + ago(p.last) : ''}</small>
            <div class="lbx-bar"><i style="width:${Math.max(3, K.val(p) / top * 100).toFixed(0)}%"></i></div></div>
        <div class="lbx-stats"><div><small>Best</small><b>${+p.bestWpm}</b></div><div><small>Acc</small><b>${esc(p.avgAcc)}%</b></div><div><small>Runs</small><b>${+p.runs}</b></div></div>
        <div class="lbx-val">${K.show(p)}</div></div>`;

    el.innerHTML = `<div class="lbx-sum"><div><b>${players}</b><small>Players</small></div><div><b>${runs.toLocaleString()}</b><small>Runs</small></div><div><b>${xp.toLocaleString()}</b><small>Total XP</small></div></div>
        ${you}<div id="lbChips" class="lbx-chips"></div>
        ${list.length ? podium + `<div class="lbx-list">${list.slice(3, 50).map(row).join('')}</div>` : '<p class="dim center" style="padding:40px;">Nobody ranked here yet. Be the first!</p>'}
        ${boardSort === 'acc' ? '<p class="dim sm center">Accuracy ranking needs 3+ runs.</p>' : ''}`;
    chips($('#lbChips'), Object.entries(SORTS).map(([k, v]) => [v.label, k]), boardSort, k => { boardSort = k; renderBoard() });
}

let boardReq = 0;
async function refreshBoard() {
    const el = $('#lbList'), id = ++boardReq;
    const msg = (t, retry) => {
        if (id !== boardReq) return;
        el.innerHTML = `<p class="dim center" style="padding:40px 20px 16px;">${t}</p>` + (retry ? '<div class="center" style="padding-bottom:32px;"><button class="btn" id="lbRetry">↻&nbsp; Retry</button></div>' : '');
        if (retry) $('#lbRetry').onclick = refreshBoard;
    };
    if (boardData) renderBoard(); else msg('Loading leaderboard...');   // show last known board instantly
    const wake = setTimeout(() => { if (!boardData) msg('Server is waking up (free hosting sleeps when idle). This can take up to a minute...') }, WAKE_MS);
    try {
        await fetchBoard(true);
        if (id === boardReq) renderBoard();
    } catch (e) {
        if (!boardData) msg(e.name === 'AbortError' ? 'The server took too long to answer.' : 'Could not load the leaderboard. Check your connection and try again.', true);
        else if (id === boardReq) { renderBoard(); el.insertAdjacentHTML('afterbegin', '<p class="dim sm center" style="margin:0 0 12px;">Offline right now, showing the last loaded board.</p>') }
    } finally { clearTimeout(wake) }
}

// dashboard card: your rank + top 3
async function dashRank() {
    const el = $('#dashRank'); if (!el) return;
    const head = '<h3>LEADERBOARD · your standing</h3>';
    el.innerHTML = head + '<span class="dim">Loading your rank…</span>';
    try {
        const list = ranked(await fetchBoard(), 'xp'), mine = list.find(isMe), K = SORTS.xp;
        const top3 = list.slice(0, 3).map(p => `<div class="lbx-mini ${isMe(p) ? 'me' : ''}"><span>${MEDALS[p.rank - 1]}</span><b>${esc(p.name)}</b>${p.builder || isBuilder(p.name) ? builderTag : ''}<em>${K.show(p)}</em></div>`).join('');
        const nxt = mine && list[mine.rank - 2];
        el.innerHTML = head + `<div class="lbx-dash">
            <div class="lbx-dyou"><div class="lbx-yr">${mine ? '#' + mine.rank : '—'}</div>
                <div><b>${mine ? `of ${list.length} players` : 'Not ranked yet'}</b><br><small class="dim">${mine ? (nxt ? `${Math.max(1, Math.ceil(K.val(nxt) - K.val(mine)))} XP to pass ${esc(nxt.name)}` : 'You are on top 👑') : 'Finish a run to join'}</small></div></div>
            <div class="lbx-dtop">${top3 || '<span class="dim">No runs yet.</span>'}</div>
            <button class="btn" id="dashBoardBtn">🏆&nbsp; Full leaderboard</button></div>`;
        $('#dashBoardBtn').onclick = () => go('board');
    } catch (e) {
        el.innerHTML = head + '<span class="dim">Leaderboard is offline right now.</span>';
    }
}

// ---------- state
let s = null, spec = MODE.focus, modeKey = '', cfgText = '', best = 0, timer = null, hfilter = 'all';
const page = n => { $$('.page').forEach(p => p.classList.toggle('on', p.id === n)); $$('.nav').forEach(b => b.classList.toggle('on', b.dataset.go === n)); $('#side').style.display = n === 'test' ? 'none' : '' };

function go(n) {
    clearInterval(timer); document.body.classList.remove('typing');
    ({
        dashboard: refreshDash,
        practice: refreshPractice,
        ach: refreshAch,
        stats: refreshStats,
        settings: refreshSettings,
        board: refreshBoard
    }[n] || (() => { }))();
    refreshSide(); page(n); window.scrollTo(0, 0)
}

function chips(el, opts, cur, cb) { el.innerHTML = ''; opts.forEach(([l, v]) => { const b = document.createElement('button'); b.className = 'btn' + (v === cur ? ' on' : ''); b.textContent = l; b.onclick = () => { [...el.children].forEach(c => c.classList.remove('on')); b.classList.add('on'); cb(v) }; el.appendChild(b) }) }
function card(title, icon, val) { return `<div class="card row"><span style="font-size:24px">${icon}</span><div><small>${title}</small><b>${val}</b></div></div>` }
function graph(cv, vals, h = 170, o = {}) {
    const dpr = devicePixelRatio || 1, w = cv.clientWidth || 600; cv.width = w * dpr; cv.height = h * dpr; cv.style.height = h + 'px'; const c = cv.getContext('2d'); c.scale(dpr, dpr); const cs = getComputedStyle(document.body);
    if (!vals.length) { c.fillStyle = cs.getPropertyValue('--dim'); c.textAlign = 'center'; c.fillText('Finish a test to see your progress', w / 2, h / 2); return }
    const lo = o.min || 0, hi = o.max || Math.max(10, Math.max(...vals) * 1.15), span = Math.max(1, hi - lo), L = 46, R = w - 16, T = 14, B = h - 14;
    c.strokeStyle = cs.getPropertyValue('--grid'); c.fillStyle = cs.getPropertyValue('--dim'); c.textAlign = 'right';
    for (let k = 0; k < 5; k++) { const y = T + (B - T) * k / 4; c.beginPath(); c.moveTo(L, y); c.lineTo(R, y); c.stroke(); c.fillText(Math.round(lo + span * (1 - k / 4)), 40, y + 4) }
    const n = vals.length, pts = vals.map((v, i) => [L + (R - L) * (n > 1 ? i / (n - 1) : .5), B - (B - T) * Math.max(0, v - lo) / span]);
    const acc = cs.getPropertyValue('--acc').trim(), g = c.createLinearGradient(0, T, 0, B); g.addColorStop(0, acc + '88'); g.addColorStop(1, acc + '00');
    c.beginPath(); pts.forEach((p, i) => i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1])); c.strokeStyle = acc; c.lineWidth = 2.6; c.stroke();
    c.lineTo(pts[n - 1][0], B); c.lineTo(pts[0][0], B); c.fillStyle = g; c.fill();
    c.fillStyle = cs.getPropertyValue('--gold'); c.beginPath(); c.arc(...pts[n - 1], 5, 0, 7); c.fill()
}
const accCol = a => a >= 97 ? 'var(--good)' : a >= 90 ? 'var(--gold)' : 'var(--bad)';
const stars = w => { const n = [20, 40, 60, 80, 100].filter(t => w >= t).length; return '★'.repeat(n) + '☆'.repeat(5 - n) };
const rating = w => w < 25 ? 'Warming up' : w < 40 ? 'Average' : w < 60 ? 'Above average' : w < 80 ? 'Fast' : w < 100 ? 'Very fast' : 'Elite';
const fmt = x => { x = +x; if (x < 60) return Math.round(x) + 's'; return Math.floor(x / 60) + 'm ' + String(Math.floor(x % 60)).padStart(2, '0') + 's' };
function prettyTime(t) { const d = new Date(t.replace(' ', 'T')); if (isNaN(d)) return t; const gap = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(d).setHours(0, 0, 0, 0)) / 864e5); return (gap === 0 ? 'Today' : gap === 1 ? 'Yesterday' : d.toDateString().slice(4)) + ', ' + t.slice(11) }
function histCard(e, compact) {
    const m = MODE[e.mid]; return `<div class="hist"><span style="font-size:26px">${m ? m.i : '⌨'}</span><div><b style="font-size:17px">${m ? m.t : 'Run'}</b><br><small class="dim">${esc(e.cfg || '')}${e.text ? ' · ' + esc(pretty(e.text)) : ''} · ${prettyTime(e.t)}</small></div>
 ${e.pb ? '<span class="pill gold">★ PERSONAL BEST</span>' : ''}${e.failed ? '<span class="pill" style="color:var(--bad)">☠ ENDED ON MISTAKE</span>' : ''}
 <span class="dim sm">Acc <b style="color:${accCol(e.acc)}">${e.acc.toFixed(1)}%</b> · Raw ${e.raw} · Word errors ${e.errors} · ${fmt(e.secs)}${compact ? '' : ` · Cons ${e.cons == null ? '-' : Math.round(e.cons) + '%'} · Peak ${e.peak} · Keys ${e.keys} · Back ${e.backs}`}</span>
 <div class="wpm">${e.wpm.toFixed(1)}<small class="dim sm"> WPM</small><br><small class="gold sm">${stars(e.wpm)} ${rating(e.wpm)}</small></div></div>`
}
function summary() { const h = S.hist, l = h.slice(-10), a = k => l.length ? l.reduce((x, e) => x + e[k], 0) / l.length : 0; return { tests: h.length, best: Math.max(0, ...h.map(e => e.wpm)), avgW: a('wpm'), avgA: a('acc'), min: h.reduce((x, e) => x + (e.secs || 0), 0) / 60, keys: h.reduce((x, e) => x + (e.keys || 0), 0), errs: h.reduce((x, e) => x + (e.errors || 0), 0), bestA: Math.max(0, ...h.map(e => e.acc)) } }
function weak(n, last = 100) { const t = {}; S.hist.slice(-last).forEach(e => Object.entries(e.missed || {}).forEach(([k, v]) => t[k] = (t[k] || 0) + v)); return Object.entries(t).sort((a, b) => b[1] - a[1]).slice(0, n) }
const bar = (name, r, right, col = 'var(--acc)') => `<div class="brow"><span>${name}</span><span class="tr"><i style="width:${Math.max(0, Math.min(1, r)) * 100}%;background:${col}"></i></span><b class="gold">${right}</b></div>`;
const wordBars = n => { const w = weakWords().slice(0, n); return w.length ? w.map(([k, v]) => bar(esc(k), v / w[0][1], '×' + v, 'var(--bad)')).join('') : '<span class="dim">No missed words recorded yet. Keep typing!</span>' };
const ringSvg = (p, col) => { const C = 2 * Math.PI * 42, o = C * (1 - Math.max(0, Math.min(1, p))); return `<svg viewBox="0 0 100 100" class="ring"><circle cx="50" cy="50" r="42" class="rbg"/><circle cx="50" cy="50" r="42" class="rfg" style="stroke:${col};stroke-dasharray:${C};stroke-dashoffset:${o}"/></svg>` };
function heatmap(el, weeks) {
    const by = {}; S.hist.forEach(e => { const d = e.t.slice(0, 10); by[d] = (by[d] || 0) + (e.secs || 0) / 60 });
    const now = new Date(); now.setHours(0, 0, 0, 0); const dow = (now.getDay() + 6) % 7, start = new Date(now); start.setDate(now.getDate() - dow - (weeks - 1) * 7);
    let h = '';
    for (let c = 0; c < weeks; c++)for (let r = 0; r < 7; r++) {
        const d = new Date(start); d.setDate(start.getDate() + c * 7 + r);
        if (d > now) { h += '<i class="hm hide"></i>'; continue }
        const k = dayKey(d), m = by[k] || 0, lv = m === 0 ? 0 : m < 3 ? 1 : m < 8 ? 2 : m < 15 ? 3 : 4;
        h += `<i class="hm l${lv}" title="${k} · ${Math.round(m)} min"></i>`
    }
    el.innerHTML = h
}
// ---------- keyboard
const SH = { '!': '1', '@': '2', '#': '3', '$': '4', '%': '5', '^': '6', '&': '7', '*': '8', '(': '9', ')': '0', '_': '-', '+': '=', '{': '[', '}': ']', ':': ';', '"': "'", '<': ',', '>': '.', '?': '/', '~': '`', '|': '\\' };
const SHI = {}; Object.entries(SH).forEach(([a, b]) => SHI[b] = a);
const FING = ['`1qaz', '2wsx', '3edc', '4rfv5tgb', '6yhn7ujm', '8ik,', '9ol.', "0p;/-=[]'\\"];
const fingerOf = k => k === ' ' ? 8 : FING.findIndex(x => x.includes(k));
const keyOf = c => { if (c === ' ') return { k: ' ', sh: false }; if (SH[c]) return { k: SH[c], sh: true }; if (/[A-Z]/.test(c)) return { k: c.toLowerCase(), sh: true }; return { k: c, sh: false } };
const KROWS = ['`1234567890-='.split('').concat(['Backspace']), 'qwertyuiop[]\\'.split(''), "asdfghjkl;'".split(''), ['ShiftL', ...'zxcvbnm,./'.split(''), 'ShiftR'], [' ']];
let shift = false;
function buildKb(el, live) {
    el.innerHTML = ''; el.classList.add('kb');
    KROWS.forEach((r, ri) => {
        const d = document.createElement('div'); d.className = 'r r' + ri;
        r.forEach(k => {
            const b = document.createElement('button'); b.type = 'button'; b.dataset.k = k;
            if (k === 'Backspace') { b.textContent = '⌫'; b.className = 'k wide f7' }
            else if (k === 'ShiftL' || k === 'ShiftR') { b.textContent = '⇧ Shift'; b.className = 'k wide mod ' + (k === 'ShiftL' ? 'f0' : 'f7') }
            else if (k === ' ') { b.textContent = 'space'; b.className = 'k space f8' }
            else if (/[a-z]/.test(k)) { b.textContent = k.toUpperCase(); b.className = 'k f' + fingerOf(k) }
            else { b.className = 'k f' + fingerOf(k); b.innerHTML = `<span class="s">${esc(SHI[k] || '')}</span><span class="b">${esc(k)}</span>` }
            if (live) b.onclick = () => {
                if (k === 'Backspace') return press('Backspace');
                if (k === 'ShiftL' || k === 'ShiftR') { shift = !shift; $$('#osk .mod').forEach(x => x.classList.toggle('on', shift)); return }
                let out = k; if (shift) { out = /[a-z]/.test(k) ? k.toUpperCase() : (SHI[k] || k); shift = false; $$('#osk .mod').forEach(x => x.classList.remove('on')) }
                press(out)
            };
            d.appendChild(b)
        }); el.appendChild(d)
    })
}
function resetShift() { shift = false; $$('#osk .mod').forEach(x => x.classList.remove('on')) }
const kEl = k => $(`#osk [data-k="${CSS.escape(k)}"]`);
function osk() {
    if (!st.osk || !s) return;
    $$('#osk .next').forEach(b => b.classList.remove('next'));
    if (s.done()) return;
    const w = s.words[s.idx] || '', n = s.cur.length < w.length ? w[s.cur.length] : ' ', { k, sh } = keyOf(n), b = kEl(k);
    if (b) b.classList.add('next');
    if (sh) { const sb = kEl(fingerOf(k) <= 3 ? 'ShiftR' : 'ShiftL'); if (sb) sb.classList.add('next') }
}
function flash(c) {
    if (!st.osk) return; const { k, sh } = keyOf(c);
    [k, sh ? (fingerOf(k) <= 3 ? 'ShiftR' : 'ShiftL') : null].forEach(x => { if (!x) return; const b = kEl(x); if (b) { b.classList.add('hit'); setTimeout(() => b.classList.remove('hit'), 130) } })
}
function kbHeat() {
    const el = $('#kbHeat'); buildKb(el, false); const m = {}; weak(100).forEach(([k, v]) => { const key = k === 'space' ? ' ' : k.toLowerCase(); m[key] = (m[key] || 0) + v });
    const mx = Math.max(1, ...Object.values(m));
    $$('#kbHeat .k').forEach(b => { const v = m[b.dataset.k] || 0; if (v) { b.style.background = `rgba(255,90,100,${(.18 + .72 * v / mx).toFixed(2)})`; b.title = v + ' mistakes started here' } })
}
// ---------- pages
function refreshSide() {
    const L = levelInfo(); $('#lvlCard').innerHTML = `<div class="lv-top"><b>Level ${L.l}</b><span>${L.t}</span></div><div class="xbar"><i style="width:${(L.p * 100).toFixed(0)}%"></i></div><small>${L.need} XP to level ${L.l + 1}</small>`;
}
function refreshDash() {
    const m = MODE[st.mode], sm = summary(), h = new Date().getHours();
    $('#dashHello').innerHTML = (h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening') + (st.name ? `, ${esc(st.name)}` : '') + ' 👋' + (isBuilder(st.name) ? ' ' + builderTag : '');
    $('#quickBtn').textContent = `▶   Quick start  ·  ${m.i} ${m.t}`; $('#themeBtn').textContent = st.dark ? '🌙 Dark Theme' : '☀️ Light Theme';
    $('#dashSub').textContent = new Date().toLocaleDateString(undefined, { weekday: 'long', day: '2-digit', month: 'long', year: 'numeric' });
    const mins = todayMin(), L = levelInfo(), str = streak(S.hist), done = mins >= st.goal;
    $('#dashHero').innerHTML =
        `<div class="card hero row"><div class="ringbox">${ringSvg(mins / st.goal, 'var(--good)')}<div class="rtxt"><b>${Math.min(100, Math.round(mins / st.goal * 100))}%</b></div></div><div><small>DAILY GOAL</small><span class="big">${mins.toFixed(1)} / ${st.goal} min</span><span class="sub">${done ? 'Goal reached. Great work!' : 'Keep going, you are getting there.'}</span></div></div>` +
        `<div class="card hero row"><div class="flame">${str ? '🔥' : '🌱'}</div><div><small>STREAK</small><span class="big">${str} day${str === 1 ? '' : 's'}</span><span class="sub">${str ? (S.hist.some(e => e.t.startsWith(dayKey(new Date()))) ? 'Safe for today.' : 'Type today to keep it alive.') : 'Start a streak today.'}</span></div></div>` +
        `<div class="card hero row"><div class="ringbox">${ringSvg(L.p, 'var(--acc)')}<div class="rtxt"><b>${L.l}</b></div></div><div><small>LEVEL</small><span class="big">${L.t}</span><span class="sub">${L.need} XP to level ${L.l + 1}</span></div></div>`;
    const ww = weakWords();
    $('#dashTip').innerHTML = ww.length ? `<div><b>Your trouble words</b><span class="dim">${ww.slice(0, 5).map(x => esc(x[0])).join(' · ')}</span></div><button class="btn" id="tipBtn">🎯&nbsp; Drill them</button>` : `<div><b>Tip of the day</b><span class="dim">Try Signs mode to train symbols and brackets blended into real passages.</span></div><button class="btn" id="tipBtn">🔣&nbsp; Try Signs</button>`;
    $('#tipBtn').onclick = () => start(ww.length ? 'drill' : 'signs');
    $('#dashCards').innerHTML = card('Best WPM', '🏆', sm.best.toFixed(1)) + card('Avg WPM (last 10)', '⚡', sm.avgW.toFixed(1)) + card('Avg accuracy', '🎯', sm.avgA.toFixed(1) + '%') + card('Tests · time', '⏱', `${sm.tests} · ${Math.round(sm.min)} min`);
    page('dashboard'); graph($('#dashGraph'), S.hist.slice(-20).map(e => e.wpm));
    $('#dashWeak').innerHTML = wordBars(6);
    $('#dashRecent').innerHTML = S.hist.length ? S.hist.slice(-5).reverse().map(e => histCard(e, 1)).join('') : '<span class="dim">Nothing here yet - tap Quick start!</span>';
    dashRank()
}
function refreshPractice() {
    chips($('#durChips'), DURS.map(d => [d >= 60 ? d / 60 + 'm' : d + 's', d]), st.dur, d => { st.dur = d; save() }); const b = $('#punctBtn'); b.classList.toggle('on', st.punct); b.textContent = 'Punctuation:  ' + (st.punct ? 'ON' : 'OFF');
    $('#modeGrid').innerHTML = Object.entries(GROUPS).map(([g, label]) => `<h2>${label}</h2><div class="mgrid">${MODES.filter(m => m.g === g).map(m => `<button class="btn mode" data-m="${m.id}"><span class="ic">${m.i}</span><b>${m.t}</b><span class="d">${m.d}</span></button>`).join('')}</div>`).join('');
    $$('.mode').forEach(b => b.onclick = () => start(b.dataset.m))
}
function refreshAch() {
    const ids = achIds(S.hist); $('#achSub').textContent = `${ids.size} of ${ACH.length} unlocked`;
    $('#achGrid').innerHTML = ACH.map(a => `<div class="ach ${ids.has(a.id) ? 'on' : ''}"><span class="ai">${a.i}</span><b>${a.t}</b><small>${a.d}</small></div>`).join('')
}
function refreshStats() {
    const sm = summary(); $('#statCards').innerHTML = card('Best WPM', '🏆', sm.best.toFixed(1)) + card('Avg WPM (last 10)', '⚡', sm.avgW.toFixed(1)) + card('Avg accuracy', '🎯', sm.avgA.toFixed(1) + '%') + card('Tests', '🧪', sm.tests) + card('Total time', '⏱', sm.min.toFixed(1) + ' min') + card('Keystrokes', '⌨', sm.keys.toLocaleString()) + card('Word errors', '💥', sm.errs.toLocaleString()) + card('Best accuracy', '✨', sm.bestA.toFixed(1) + '%');
    page('stats'); graph($('#statGraph'), S.hist.slice(-50).map(e => e.wpm), 200);
    const av = S.hist.slice(-50).map(e => e.acc); graph($('#statAcc'), av, 200, av.length ? { min: Math.max(0, Math.floor(Math.min(...av) / 5) * 5 - 5), max: 100 } : {});
    heatmap($('#heat'), 20);
    const bm = {}; S.hist.forEach(e => { if (e.mid) bm[e.mid] = Math.max(bm[e.mid] || 0, e.wpm) }); const top = Math.max(1, ...Object.values(bm));
    $('#bestByMode').innerHTML = MODES.map(m => bm[m.id] ? bar(m.i + '  ' + m.t, bm[m.id] / top, bm[m.id].toFixed(1) + ' WPM') : bar(m.i + '  ' + m.t, 0, '-')).join('');
    $('#troubleWords').innerHTML = wordBars(10);
    const ps = Object.values(passStats()).sort((a, b) => b.c - a.c || (b.last > a.last ? 1 : -1)), pm = ps.length ? ps[0].c : 1;
    $('#passages').innerHTML = ps.length ? ps.map(r => `<div class="prow"><div class="pn"><b>${esc(passName(r.n, r.p))}</b><small class="dim">Best ${r.best.toFixed(1)} WPM · Avg acc ${(r.acc / r.c).toFixed(1)}% · Last ${prettyTime(r.last)}</small></div><span class="tr"><i style="width:${r.c / pm * 100}%"></i></span><b class="gold">${r.c}×</b></div>`).join('') : '<span class="dim">No passage runs yet. Finish a run on a text to see it here.</span>';
    kbHeat();
    chips($('#histChips'), [['All', 'all'], ['★ Bests', 'best'], ['Today', 'today']], hfilter, v => { hfilter = v; refreshStats() });
    const today = dayKey(new Date()), r = S.hist.filter(e => hfilter === 'all' || (hfilter === 'best' && e.pb) || (hfilter === 'today' && e.t.startsWith(today)));
    $('#histList').innerHTML = r.length ? r.slice(-50).reverse().map(e => histCard(e)).join('') : '<span class="dim">' + (S.hist.length ? 'No runs match this filter.' : 'No runs yet.') + '</span>'
}
function refreshSettings() {
    chips($('#fontChips'), Object.entries(FONTS), st.font, v => { st.font = v; save() });
    chips($('#goalChips'), [5, 10, 15, 30, 60].map(m => [m + ' min', m]), st.goal, v => { st.goal = v; save() });
    const b = $('#oskBtn'); b.classList.toggle('on', st.osk); b.textContent = 'On-screen keyboard:  ' + (st.osk ? 'ON' : 'OFF'); $('#textsLabel').textContent = TEXTS.length + ' text file(s) loaded' + (TEXTS.length ? '' : '  (using a built-in passage)')
}
// ---------- test
function applyFont() { const f = st.font + 'px'; $('#textbox').style.fontSize = f; $('#inputbox').style.fontSize = f; $('#wordView').style.fontSize = f }
function start(id) {
    clearInterval(timer);
    fillTexts(); if (id && MODE[id]) st.mode = id; spec = MODE[st.mode] || MODE.focus; let n, dur, timed = spec.timed !== 0;
    if (spec.fixed) { n = 100; dur = spec.fixed } else if (spec.words) { n = spec.words; dur = timed ? st.dur : 3600 } else { n = Math.max(100, st.dur * 4); dur = st.dur }
    tokenPos = 0; s = new Session(getWords(n, spec.cs), dur, { sudden: spec.sudden || 0, timed: timed ? 1 : 0, nb: spec.nb || 0 });
    const variant = spec.cs === 'numbers' ? 'digits' : spec.cs === 'caps' ? 'mixed case' : spec.cs === 'signs' ? 'symbols' : spec.cs === 'drill' ? 'your missed words' : st.punct ? 'punctuation on' : 'punctuation off';
    const tt = spec.fixed ? spec.fixed + 's' : timed ? (st.dur < 60 ? st.dur + 's' : st.dur / 60 + 'm') : spec.words + ' words';
    cfgText = tt + ' · ' + variant; modeKey = `${spec.id}|${timed ? dur : 'zen'}|${variant[0]}`; best = Math.max(0, ...S.hist.filter(e => e.key === modeKey).map(e => e.wpm));
    $('#modeTitle').textContent = `${spec.i}  ${spec.t}   ·   ${cfgText}`; save(); fillTexts();
    const noText = spec.cs === 'numbers' || spec.cs === 'drill', cf = curFile();
    $$('.textSel').forEach(e => e.disabled = noText); $$('.paraSel').forEach(e => e.disabled = noText || !cf); textUsed = !noText && cf ? st.text : '';
    $('#textTitle').innerHTML = spec.cs === 'numbers' ? '' : spec.cs === 'drill' ? '🎯 <b>Drill</b> · your most missed words' : cf ? `📖 <b>${esc(pretty(cf.name))}</b>${st.para ? ` · Paragraph ${st.para}` : ''}` : '🎲 Random text'; applyFont();
    $('#textbox').style.display = spec.v === 'word' ? 'none' : ''; $('#inputbox').style.display = (spec.v === 'box' || spec.v === 'guided') ? '' : 'none'; $('#wordView').style.display = spec.v === 'word' ? '' : 'none';
    $('#inputbox').classList.toggle('blind', !!spec.blind); $('#osk').classList.toggle('on', st.osk); $('#keysBtn').classList.toggle('on', st.osk);
    psgName = noText ? '' : cf ? st.text : (TEXTS.length ? lastRand : 'Default passage'); psgPara = !noText && cf ? st.para : 0;
    $('#hudDone').textContent = psgName ? passCount(psgName, psgPara) : '—';
    resetShift(); page('test'); render(); timer = setInterval(tick, 50)
}
function render() {
    if (!s) return; const v = spec.v, cur = Math.min(s.idx, s.words.length - 1);
    if (v === 'inline' || v === 'box' || v === 'guided') {
        const L = s.lines(), cl = L.findIndex(l => l.includes(cur)), n = v === 'inline' ? 3 : 4, first = Math.max(0, cl - 1); let rows = L.slice(first, first + n); while (rows.length < n) rows.push([]);
        const res = s.results();
        $('#textbox').innerHTML = rows.map(l => '<div>' + l.map((i, k) => {
            let h;
            if (v === 'inline') h = wordHTML(s, i); else if (v === 'guided') { const w = esc(s.words[i]); h = i < s.idx ? `<span style="color:${res[i] ? 'var(--good)' : 'var(--bad)'}">${w}</span>` : i === s.idx ? `<span class="l-next">${w}</span>` : w } else h = esc(s.words[i]);
            const wait = v === 'inline' && i === s.idx && s.cur.length >= s.words[i].length; return h + (k < l.length - 1 ? (wait ? '<span class="l-next">&nbsp;</span>' : nb()) : '')
        }).join('') + '</div>').join('');
        if (v !== 'inline') $('#inputbox').textContent = s.typed
    }
    else {
        const w = s.words[s.idx]; if (w === undefined) return; const res = s.results();
        $('#wordView').innerHTML = `<div class="wv-sm">${s.words.slice(Math.max(0, s.idx - 6), s.idx).map((x, j) => { const k = Math.max(0, s.idx - 6) + j; return `<span style="color:${res[k] ? 'var(--good)' : 'var(--bad)'}">${esc(x)}</span>` }).join(' &nbsp; ')}&nbsp;</div><div class="wv-big">${wordHTML(s, s.idx)}</div><div class="wv-mid">${s.cur ? `<span style="color:${w.startsWith(s.cur) ? 'var(--text)' : 'var(--bad)'}">${esc(s.cur)}</span>` : '<span class="dim">type the word above</span>'}</div><div class="wv-mid dim">${esc(s.words.slice(s.idx + 1, s.idx + 5).join('  '))}</div>`
    }
    header(); osk()
}
function header() {
    document.body.classList.toggle('typing', !!s.start && !s.done());
    if (s.timed) { const r = Math.ceil(s.rem()); $('#timeLabel').textContent = s.dur >= 60 ? `${Math.floor(r / 60)}:${String(r % 60).padStart(2, '0')}` : r; $('#barFill').style.width = 100 * s.rem() / s.dur + '%' }
    else { $('#timeLabel').textContent = Math.floor(s.el()) + 's'; $('#barFill').style.width = 100 * Math.min(s.idx, s.words.length) / s.words.length + '%' }
    $('#hudWpm').textContent = s.start ? Math.round(s.wpm()) : 0; $('#hudAcc').textContent = Math.round(s.acc()) + '%';
    const he = $('#hudErr'); he.textContent = s.err; he.classList.toggle('bad', s.err > 0);
    const L = $('#statsLabel');
    if (!s.start) return L.innerHTML = `<span class="gold">${s.timed ? 'Start typing to begin — the timer starts on your first key' : "Start typing whenever you're ready"}</span>`;
    if (spec.v === 'box') return L.innerHTML = `<span class="dim">${spec.blind ? 'your typing is hidden — trust yourself' : 'no hints — your score appears at the end'}</span>`;
    if (spec.id === 'zen') return L.innerHTML = `<span class="dim">Word <b>${Math.min(s.idx + 1, s.words.length)}/${s.words.length}</b></span>`;
    const ex = []; if (s.sudden) ex.push('<span style="color:var(--bad)">one misspelled word ends the run</span>'); if (s.nb) ex.push('<span style="color:var(--bad)">🚫 backspace disabled</span>'); if (!ex.length) ex.push(`<span class="dim">BEST ${best.toFixed(0)} WPM</span>`);
    L.innerHTML = ex.join(' &nbsp; ')
}
function extend() { if (!s || !s.timed || s.words.length - s.idx >= 50) return; const x = getWords(100, spec.cs); s.words.push(...x) }
function tick() { if (!s) return; s.sample(); extend(); render(); if (s.done()) finish() }
function oops() { const b = document.body; b.classList.remove('oops'); void b.offsetWidth; b.classList.add('oops'); setTimeout(() => b.classList.remove('oops'), 350) }
function press(k) {
    if (!s) return;
    if (k === 'Escape') { clearInterval(timer); return go('dashboard') } if (k === 'Tab') return start();
    if (s.done()) return;
    if (k === 'Backspace') { if (s.nb) return snd.error(); if (s.back()) snd.click(); return render() }
    if (k === 'CtrlBackspace') { if (!s.nb) { s.cur = '' } return render() }
    if (k.length !== 1) return;
    if (k === ' ' && !s.cur) return;
    const w = s.words[s.idx] || '', exp = s.cur.length < w.length ? w[s.cur.length] : ' ';
    s.type(k); flash(k); (k === exp) ? snd.click() : (snd.error(), oops()); render(); if (s.done()) finish()
}
document.addEventListener('keydown', ev => {
    if (!$('#test').classList.contains('on')) return; if (ev.ctrlKey && ev.key !== 'Backspace' || ev.metaKey || ev.altKey) return;
    const k = ev.key === 'Backspace' && ev.ctrlKey ? 'CtrlBackspace' : ev.key; if (k.length === 1 || ['Escape', 'Tab', 'Backspace', 'CtrlBackspace'].includes(k)) { ev.preventDefault(); press(k) }
});
// ---------- finish & results
function finish() {
    if (!s || s.end != null) return; clearInterval(timer); document.body.classList.remove('typing'); s.end = performance.now(); snd[s.failed ? 'fail' : 'finish']();
    const wpm = s.wpm(), cons = s.cons(), pb = wpm > best, cw = s.idx - s.err;
    const e = { t: new Date().toLocaleString('sv').slice(0, 16), key: modeKey, mid: spec.id, cfg: cfgText, wpm: +wpm.toFixed(1), acc: +s.acc().toFixed(1), pb, raw: +s.raw().toFixed(1), cons: cons == null ? null : +cons.toFixed(1), peak: +s.peak().toFixed(1), errors: s.err, cw, words: s.idx, keys: s.keys, backs: s.backs, secs: +s.el().toFixed(1), failed: s.failed, text: textUsed, psg: psgName, pp: psgPara, missed: missKeys(s.wrong), mw: missWords(s.wrong) };
    const idsBefore = achIds(S.hist), xp0 = xpTotal(S.hist), L0 = levelInfo(xp0).l;
    S.hist.push(e);
    if (S.hist.length > 500) { const cut = S.hist.slice(0, S.hist.length - 500); S.xpBase += cut.reduce((x, r) => x + xpOf(r), 0); S.hist = S.hist.slice(-500) }
    save(); if (pb) setTimeout(snd.win, 300);
    const idsAfter = achIds(S.hist), fresh = ACH.filter(a => idsAfter.has(a.id) && !idsBefore.has(a.id)), xp1 = xpTotal(S.hist), L = levelInfo(xp1);

    // Submit to the leaderboard (queued, retried automatically if the server is asleep or offline)
    const runXp = xp1 - xp0;
    if (st.name && runXp > 0) submitRun({ id: runId(), player: st.name, wpm: +wpm.toFixed(1), acc: +s.acc().toFixed(1), xp: runXp, mode: spec.id, secs: e.secs, ...(isBuilder(st.name) && st.bkey ? { key: st.bkey } : {}) });

    $('#resTitle').textContent = `${spec.i}  ${spec.t}   ·   ${cfgText}` + (textUsed ? `   ·   📖 ${pretty(textUsed)}` : ''); $('#resRating').textContent = stars(wpm) + '   ' + rating(wpm);
    $('#resCards').innerHTML = card('Word accuracy', '🎯', e.acc + '%') + card('Word errors', '💥', `${s.err} <small style="display:inline">of ${s.idx}</small>`) + card('Raw WPM', '⚡', e.raw) + card('Consistency', '🧘', cons == null ? '-' : Math.round(cons) + '%') + card('Peak WPM', '🚀', e.peak) + card('Time', '⏱', fmt(e.secs));
    $('#resBadges').innerHTML = (pb ? '<span class="pill gold">★ NEW PERSONAL BEST</span>' : '') + (s.failed ? '<span class="pill" style="color:var(--bad)">☠ ENDED ON MISTAKE</span>' : '') + (!s.err && s.idx >= 10 ? '<span class="pill" style="color:var(--good)">✨ FLAWLESS</span>' : '') + (psgName ? `<span class="pill" style="color:var(--acc)">📖 PASSAGE DONE ${passCount(psgName, psgPara)}×</span>` : '');
    $('#resXp').innerHTML = `<div class="xp"><b class="gold">+${runXp} XP</b> · Level ${L.l} ${L.t}${L.l > L0 ? ' · <b class="gold">LEVEL UP! 🎉</b>' : ''}<div class="xbar"><i style="width:${(L.p * 100).toFixed(0)}%"></i></div></div>` + (fresh.length ? '<div class="row wrap">' + fresh.map(a => `<span class="pill gold">${a.i} ${esc(a.t)}</span>`).join('') + '</div>' : '');
    const mist = Object.entries(s.wrong).sort((a, b) => a[0] - b[0]).map(x => x[1]);
    $('#resMist').innerHTML = mist.length ? mist.slice(0, 80).map(m => `<span><em>${m.t.toFixed(1)}s</em> &nbsp;<b class="c-ok">${esc(m.e)}</b> <span class="arrow dim">→</span> <b style="color:var(--bad)">${esc(m.g)}</b></span>`).join('') : '<span class="c-ok">No mistakes — clean run ✓</span>';
    $('#drillBtn').style.display = mist.length ? '' : 'none';
    page('results'); refreshSide(); graph($('#resGraph'), s.cum.length > 1 ? s.cum : []);
    const arc = $('#gArc'), C = 326.7; arc.style.strokeDashoffset = C; setTimeout(() => { arc.style.strokeDashoffset = C * (1 - Math.min(wpm, 120) / 120) }, 60);
    let cur = 0; const el = $('#resWpm'), a = setInterval(() => { cur += (wpm - cur) * .12; if (Math.abs(wpm - cur) < .05) { cur = wpm; clearInterval(a) } el.textContent = cur.toFixed(1) }, 16)
}
// ---------- wiring
function fxApply() {
    document.body.classList.toggle('noanim', !st.fx);
    $$('.fxTog').forEach(b => { b.textContent = '✨ Effects: ' + (st.fx ? 'ON' : 'OFF'); b.classList.toggle('on', st.fx) })
}
$$('.fxTog').forEach(b => b.onclick = () => { st.fx = !st.fx; fxApply(); save() });
function theme() { document.body.classList.toggle('dark', st.dark); document.body.classList.toggle('light', !st.dark) }
function sndBtn() { const b = $('#soundBtn'); b.textContent = '🔊 Sound: ' + (st.sound ? 'ON' : 'OFF'); b.classList.toggle('on', st.sound) }
$$('.nav').forEach(b => b.onclick = () => go(b.dataset.go));
$('#soundBtn').onclick = () => { st.sound = !st.sound; sndBtn(); save(); snd.click() };
$('#themeBtn').onclick = () => { st.dark = !st.dark; theme(); save(); refreshDash() };
$('#quickBtn').onclick = () => start(st.mode);
$('#punctBtn').onclick = () => { st.punct = !st.punct; save(); refreshPractice() };
$('#oskBtn').onclick = () => { st.osk = !st.osk; save(); refreshSettings() };
$('#keysBtn').onclick = () => { st.osk = !st.osk; $('#osk').classList.toggle('on', st.osk); $('#keysBtn').classList.toggle('on', st.osk); save(); osk() };
$('#exitBtn').onclick = () => press('Escape'); $('#restartBtn').onclick = () => press('Tab');
$('#stopBtn').onclick = () => { if (!s || s.end != null || !s.start) return; finish() };
const inTest = () => $('#test').classList.contains('on');
$$('.textSel').forEach(e => e.onchange = () => { st.text = e.value; st.para = 0; save(); fillTexts(); if (inTest()) start() });
$$('.paraSel').forEach(e => e.onchange = () => { st.para = +e.value; save(); fillTexts(); if (inTest()) start() });
$('#againBtn').onclick = () => start(); $('#homeBtn').onclick = () => go('dashboard'); $('#randBtn').onclick = () => start(MODES[Math.floor(Math.random() * MODES.length)].id);
$('#drillBtn').onclick = () => start('drill');
$('#resetBtn').onclick = () => { if (confirm('Delete all scores and history? This cannot be undone.')) { S.hist = []; S.xpBase = 0; save(); refreshStats() } };
const readTxt = async fl => { const o = []; for (const f of fl) if (/\.txt$/i.test(f.name)) o.push({ name: f.name, text: await f.text() }); return o };
$('#fileIn').onchange = async e => {
    const add = await readTxt(e.target.files), cur = lsGet('tm_texts').filter(t => !add.some(a => a.name === t.name));
    try { localStorage.setItem('tm_texts', JSON.stringify([...cur, ...add])) } catch (x) { alert('That file is too large to store in the browser.') } await loadData()
};
$('#dirIn').onchange = async e => {
    const d = await readTxt(e.target.files);
    try { localStorage.setItem('tm_data', JSON.stringify(d)) } catch (x) { alert('Data folder is too large to store in the browser.') } await loadData()
};

// ---------- onboarding (leaderboard name)
function checkName() { $('#nameModal').style.display = st.name ? 'none' : 'grid' }
$('#saveNameBtn').onclick = () => {
    const n = $('#startName').value.trim().slice(0, 20);
    if (!n) return;
    if (isBuilder(n)) {
        const k = prompt('This name is reserved for the builder.\nEnter the builder code, or press Cancel to choose another name.');
        if (!k || !k.trim()) return;
        st.bkey = k.trim();
    } else st.bkey = '';
    reservedShown = false;
    st.name = n; save(); checkName(); refreshDash();
    if ($('#board').classList.contains('on')) refreshBoard();
    flushPending();
};
$('#startName').onkeydown = e => { if (e.key === 'Enter') $('#saveNameBtn').click() };

// Init
theme(); fxApply(); sndBtn(); buildKb($('#osk'), true); fillTexts(); go('dashboard'); loadData(); checkName();
let polling = false;
setInterval(async () => {
    if (polling || document.hidden || !$('#board').classList.contains('on')) return;
    polling = true;
    try { await fetchBoard(true); if ($('#board').classList.contains('on')) renderBoard() } catch (e) { } finally { polling = false }
}, 30000);
flushPending(); // deliver any scores that could not be sent last time