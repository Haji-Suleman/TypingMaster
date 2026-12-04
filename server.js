const express = require('express');
const fs = require('fs');
const path = require('path');
const cors = require('cors');

const app = express();
const DB = path.join(__dirname, 'scores.json');
const PORT = process.env.PORT || 3000;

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
    const player = String(b.player || '').trim().slice(0, 20);
    if (!player) return res.status(400).json({ error: 'Name required' });

    const run = {
        id: Date.now() + '-' + Math.random().toString(36).slice(2, 8),
        player: player,
        wpm: +(+b.wpm || 0).toFixed(1),
        acc: +(+b.acc || 0).toFixed(1),
        xp: +(+b.xp || 0),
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

    // Aggregate stats per player
    db.runs.forEach(r => {
        if (!players[r.player]) {
            players[r.player] = { name: r.player, xp: 0, wpm: 0, accSum: 0, runs: 0 };
        }
        players[r.player].xp += r.xp;
        players[r.player].wpm = Math.max(players[r.player].wpm, r.wpm);
        players[r.player].accSum += r.acc;
        players[r.player].runs++;
    });

    // Convert to array, calculate avg acc, sort by XP
    const list = Object.values(players).map(p => ({
        name: p.name,
        xp: p.xp,
        bestWpm: p.wpm,
        avgAcc: (p.accSum / p.runs).toFixed(1),
        runs: p.runs
    })).sort((a, b) => b.xp - a.xp);

    res.json(list);
});

app.listen(PORT, () => console.log(`Server running at http://localhost:${PORT}`));