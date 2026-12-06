try { require('dotenv').config(); } catch (e) { /* dotenv is optional: Render uses its Environment tab */ }
const express = require('express');
const fs = require('fs');
const crypto = require('crypto');
const path = require('path');
const cors = require('cors');

let Pool = null;
try { ({ Pool } = require('pg')); } catch (e) { /* pg not installed */ }
let MongoClient = null;
try { ({ MongoClient } = require('mongodb')); } catch (e) { /* mongodb driver not installed */ }

const app = express();
app.set('trust proxy', 1); // Render sits behind a proxy, so req.ip is the real visitor
const PORT = process.env.PORT || 3000;
const DATABASE_URL = process.env.DATABASE_URL || '';   // Postgres (Neon)
const MONGODB_URI = process.env.MONGODB_URI || '';     // MongoDB (Atlas)

const BUILDER = 'haji suleman';
const BUILDER_DISPLAY = 'Haji Suleman';
// Set BUILDER_KEY in Render's Environment tab. While it is set, only runs that carry this code may use the builder name.
const BUILDER_KEY = process.env.BUILDER_KEY || '';
const sameKey = (a, b) => crypto.timingSafeEqual(crypto.createHash('sha256').update(String(a || '')).digest(), crypto.createHash('sha256').update(String(b)).digest());
const norm = s => String(s || '').toLowerCase().replace(/\s+/g, ' ').trim();
const clean = s => String(s || '').replace(/[\u0000-\u001f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 20);

/* ------------------------------------------------------------------ *
 *  STORAGE
 *  - MONGODB_URI set   -> MongoDB (Atlas). Survives sleeps and redeploys.
 *  - DATABASE_URL set  -> Postgres (Neon). Survives sleeps and redeploys.
 *  - not set           -> scores.json next to this file (local testing only;
 *                         Render's free tier wipes it on every spin-down).
 * ------------------------------------------------------------------ */
let store;

if (MONGODB_URI) {
    if (!MongoClient) {
        console.error('MONGODB_URI is set but the "mongodb" package is not installed. Run "npm install mongodb", commit package.json, then redeploy.');
        process.exit(1);
    }
    let col;
    store = {
        kind: 'mongodb',
        async init() {
            const client = new MongoClient(MONGODB_URI, { serverSelectionTimeoutMS: 10000 });
            await client.connect();
            col = client.db(process.env.MONGODB_DB || 'typingtq').collection('runs');
            await col.createIndex({ id: 1 }, { unique: true });   // same run id twice = ignored
            await col.createIndex({ pkey: 1 });
            await col.createIndex({ ts: 1 });
        },
        async add(r) {
            try { await col.insertOne({ ...r, pkey: norm(r.player), ts: new Date(r.ts) }); }
            catch (e) { if (e && e.code === 11000) return; throw e; }
        },
        async board() {
            const rows = await col.aggregate([
                { $sort: { ts: 1 } },
                {
                    $group: {
                        _id: '$pkey', name: { $last: '$player' }, xp: { $sum: '$xp' }, best: { $max: '$wpm' },
                        avgWpm: { $avg: '$wpm' }, avgAcc: { $avg: '$acc' }, runs: { $sum: 1 }, last: { $max: '$ts' },
                        modes: { $push: '$mode' }
                    }
                },
                { $sort: { xp: -1 } },
                { $limit: 500 }
            ]).toArray();
            return rows.map(r => {
                const count = {}; (r.modes || []).forEach(m => count[m] = (count[m] || 0) + 1);
                return {
                    name: r._id === BUILDER ? BUILDER_DISPLAY : r.name,
                    builder: r._id === BUILDER,
                    xp: r.xp,
                    bestWpm: +(+r.best).toFixed(1),
                    avgWpm: +(+r.avgWpm).toFixed(1),
                    avgAcc: (+r.avgAcc).toFixed(1),
                    runs: r.runs,
                    favMode: (Object.entries(count).sort((a, b) => b[1] - a[1])[0] || ['run'])[0],
                    last: new Date(r.last).toISOString()
                };
            });
        }
    };
} else if (DATABASE_URL && Pool) {
    const pool = new Pool({ connectionString: DATABASE_URL, ssl: { rejectUnauthorized: false }, max: 5, idleTimeoutMillis: 30000 });
    pool.on('error', e => console.error('pg pool error:', e.message));
    store = {
        kind: 'postgres',
        async init() {
            await pool.query(`CREATE TABLE IF NOT EXISTS runs (
                id      TEXT PRIMARY KEY,
                pkey    TEXT NOT NULL,
                player  TEXT NOT NULL,
                wpm     REAL NOT NULL,
                acc     REAL NOT NULL,
                xp      INT  NOT NULL,
                mode_id TEXT NOT NULL,
                secs    REAL,
                ts      TIMESTAMPTZ NOT NULL DEFAULT now())`);
            await pool.query('CREATE INDEX IF NOT EXISTS runs_pkey_idx ON runs (pkey)');
        },
        async add(r) {
            await pool.query(
                `INSERT INTO runs (id, pkey, player, wpm, acc, xp, mode_id, secs, ts)
                 VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT (id) DO NOTHING`,
                [r.id, norm(r.player), r.player, r.wpm, r.acc, r.xp, r.mode, r.secs, r.ts]);
        },
        async board() {
            const { rows } = await pool.query(`
                SELECT (array_agg(player ORDER BY ts DESC))[1] AS name,
                       pkey,
                       SUM(xp)::int                    AS xp,
                       MAX(wpm)                        AS best,
                       AVG(wpm)                        AS avg_wpm,
                       AVG(acc)                        AS avg_acc,
                       COUNT(*)::int                   AS runs,
                       MAX(ts)                         AS last,
                       mode() WITHIN GROUP (ORDER BY mode_id) AS fav
                FROM runs GROUP BY pkey ORDER BY xp DESC LIMIT 500`);
            return rows.map(r => ({
                name: r.pkey === BUILDER ? BUILDER_DISPLAY : r.name,
                builder: r.pkey === BUILDER,
                xp: r.xp,
                bestWpm: +(+r.best).toFixed(1),
                avgWpm: +(+r.avg_wpm).toFixed(1),
                avgAcc: (+r.avg_acc).toFixed(1),
                runs: r.runs,
                favMode: r.fav,
                last: new Date(r.last).toISOString()
            }));
        }
    };
} else {
    if (DATABASE_URL && !Pool) {
        // fail loudly instead of silently falling back to a file that Render wipes
        console.error('DATABASE_URL is set but the "pg" package is not installed. Run "npm install pg", commit package.json, then redeploy.');
        process.exit(1);
    }
    if (process.env.RENDER) console.warn('WARNING: no MONGODB_URI or DATABASE_URL, so scores are kept in a temporary file and will be lost when this service sleeps or restarts.');
    const FILE = path.join(__dirname, 'scores.json');
    const load = () => { try { return JSON.parse(fs.readFileSync(FILE, 'utf8')); } catch { return { runs: [] }; } };
    store = {
        kind: 'json-file',
        async init() { },
        async add(r) {
            const db = load();
            if (db.runs.some(x => x.id === r.id)) return;
            db.runs.push(r);
            if (db.runs.length > 20000) db.runs = db.runs.slice(-20000);
            try { fs.writeFileSync(FILE, JSON.stringify(db)); } catch (e) { console.error('write failed:', e.message); }
        },
        async board() {
            const players = {};
            load().runs.forEach(r => {
                const k = norm(r.player);
                const p = players[k] || (players[k] = { name: r.player, xp: 0, best: 0, accSum: 0, wpmSum: 0, runs: 0, modes: {}, last: '' });
                p.name = r.player; p.xp += r.xp; p.best = Math.max(p.best, r.wpm);
                p.accSum += r.acc; p.wpmSum += r.wpm; p.runs++;
                p.modes[r.mode] = (p.modes[r.mode] || 0) + 1;
                if (r.ts > p.last) p.last = r.ts;
            });
            return Object.entries(players).map(([k, p]) => ({
                name: k === BUILDER ? BUILDER_DISPLAY : p.name,
                builder: k === BUILDER,
                xp: p.xp,
                bestWpm: p.best,
                avgWpm: +(p.wpmSum / p.runs).toFixed(1),
                avgAcc: (p.accSum / p.runs).toFixed(1),
                runs: p.runs,
                favMode: Object.entries(p.modes).sort((a, b) => b[1] - a[1])[0][0],
                last: p.last
            })).sort((a, b) => b.xp - a.xp).slice(0, 500);
        }
    };
}

/* ------------------------------------------------------------------ *
 *  HELPERS
 * ------------------------------------------------------------------ */
// small in-memory rate limiter: max N requests per IP per window
const hits = new Map();
function limited(ip, max, windowMs) {
    const now = Date.now();
    const a = (hits.get(ip) || []).filter(t => now - t < windowMs);
    a.push(now); hits.set(ip, a);
    return a.length > max;
}
setInterval(() => { const now = Date.now(); for (const [ip, a] of hits) if (!a.some(t => now - t < 60000)) hits.delete(ip); }, 300000).unref();

// soft sanity check so absurd numbers can't be posted (it is not full anti-cheat)
function validate(b) {
    const wpm = +b.wpm, acc = +b.acc, xp = +b.xp, secs = +b.secs;
    if (![wpm, acc, xp, secs].every(Number.isFinite)) return 'bad numbers';
    if (wpm < 0 || wpm > 300 || acc < 0 || acc > 100 || xp < 0 || xp > 20000 || secs < 3 || secs > 3700) return 'out of range';
    if (xp > wpm * (secs / 60) * 5 * 4 + 25) return 'xp too high for this speed';
    return null;
}

/* ------------------------------------------------------------------ *
 *  APP
 * ------------------------------------------------------------------ */
app.use(cors());
app.use(express.json({ limit: '16kb' }));

// never serve the server's own source, data or config as static files
const HIDDEN = /^\/(server\.js|scores\.json|package(-lock)?\.json|node_modules|\.env|\.git|render\.yaml)(\/|$)/i;
app.use((req, res, next) => HIDDEN.test(req.path) ? res.status(404).end() : next());
app.use(express.static(__dirname));

app.get('/health', (req, res) => res.json({ ok: true, storage: store.kind, builderLock: !!BUILDER_KEY }));

app.post('/api/submit', async (req, res) => {
    try {
        if (limited(req.ip, 30, 60000)) return res.status(429).json({ error: 'Slow down' });
        const b = req.body || {};
        let player = clean(b.player);
        if (!player) return res.status(400).json({ error: 'Name required' });
        if (norm(player) === BUILDER) {
            if (BUILDER_KEY && !sameKey(b.key, BUILDER_KEY)) return res.status(403).json({ error: 'Name reserved' });
            player = BUILDER_DISPLAY;
        }
        const bad = validate(b);
        if (bad) return res.status(400).json({ error: bad });

        const run = {
            id: String(b.id || '').replace(/[^\w-]/g, '').slice(0, 64) || Date.now() + '-' + Math.random().toString(36).slice(2, 8),
            player,
            wpm: +(+b.wpm).toFixed(1),
            acc: +(+b.acc).toFixed(1),
            xp: Math.round(+b.xp),
            mode: String(b.mode || 'run').replace(/[^\w-]/g, '').slice(0, 24) || 'run',
            secs: +(+b.secs).toFixed(1),
            ts: new Date().toISOString()
        };
        await store.add(run);          // same id twice = ignored, so client retries never double-count
        res.json({ ok: true });
    } catch (e) {
        console.error('submit failed:', e.message);
        res.status(500).json({ error: 'Server error' });   // client keeps the run queued and retries
    }
});

app.get('/api/leaderboard', async (req, res) => {
    try {
        if (limited('lb:' + req.ip, 120, 60000)) return res.status(429).json({ error: 'Slow down' });
        res.set('Cache-Control', 'no-store');
        res.set('X-Storage', store.kind);
        res.json(await store.board());
    } catch (e) {
        console.error('leaderboard failed:', e.message);
        res.status(500).json({ error: 'Server error' });
    }
});

store.init()
    .then(() => app.listen(PORT, () => console.log(`Server running on port ${PORT} (storage: ${store.kind})`)))
    .catch(e => { console.error('Could not start storage:', e.message); process.exit(1); });