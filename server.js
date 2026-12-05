const express = require('express');
const fs = require('fs');
const path = require('path');
const cors = require('cors');

const app = express();
const DB = path.join(__dirname, 'scores.json');
const PORT = process.env.PORT || 3000;

const BUILDER = 'haji suleman';
const BUILDER_DISPLAY = 'Haji Suleman';
// "Haji Suleman", "haji  SULEMAN", " HAJI suleman " all count as the same person
const norm = s => String(s || '').toLowerCase().replace(/\s+/g, ' ').trim();
const clean = s => String(s || '').replace(/[\u0000-\u001f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 20);

app.use(cors());
app.use(express.json({ limit: '64kb' }));
app.use(express.static(__dirname));

function load() {
    try { return JSON.parse(fs.readFileSync(DB, 'utf8')); }
    catch { return { runs: [] }; }
}
function save(db) {
    try { fs.writeFileSync(DB, JSON.stringify(db)); } catch (e) { }
}

app.post('/api/submit', (req, res) => {
    const b = req.body || {};
    let player = clean(b.player);
    if (!player) return res.status(400).json({ error: 'Name required' });
    if (norm(player) === BUILDER) player = BUILDER_DISPLAY;

    const num = (v, max) => Math.min(max, Math.max(0, +v || 0));
    const run = {
        id: Date.now() + '-' + Math.random().toString(36).slice(2, 8),
        player,
        wpm: +num(b.wpm, 400).toFixed(1),
        acc: +num(b.acc, 100).toFixed(1),
        xp: Math.round(num(b.xp, 20000)),
        mode: String(b.mode || 'run').slice(0, 24),
        ts: new Date().toISOString()
    };

    const db = load();
    db.runs.push(run);
    if (db.runs.length > 10000) db.runs = db.runs.slice(-10000);
    save(db);
    res.json({ ok: true });
});

app.get('/api/leaderboard', (req, res) => {
    const db = load();
    const players = {};

    // Aggregate per player (case-insensitive); runs are chronological so the latest spelling wins
    db.runs.forEach(r => {
        const k = norm(r.player);
        const p = players[k] || (players[k] = { name: r.player, xp: 0, best: 0, accSum: 0, wpmSum: 0, runs: 0, modes: {}, last: '' });
        p.name = r.player;
        p.xp += r.xp;
        p.best = Math.max(p.best, r.wpm);
        p.accSum += r.acc;
        p.wpmSum += r.wpm;
        p.runs++;
        p.modes[r.mode] = (p.modes[r.mode] || 0) + 1;
        if (r.ts > p.last) p.last = r.ts;
    });

    const list = Object.entries(players).map(([k, p]) => ({
        name: k === BUILDER ? BUILDER_DISPLAY : p.name,
        builder: k === BUILDER,
        xp: p.xp,
        bestWpm: p.best,
        avgWpm: +(p.wpmSum / p.runs).toFixed(1),
        avgAcc: (p.accSum / p.runs).toFixed(1),
        runs: p.runs,
        favMode: Object.entries(p.modes).sort((a, b) => b[1] - a[1])[0][0],
        last: p.last
    })).sort((a, b) => b.xp - a.xp);

    res.set('Cache-Control', 'no-store');
    res.json(list);
});

app.listen(PORT, () => console.log(`Server running at http://localhost:${PORT}`));