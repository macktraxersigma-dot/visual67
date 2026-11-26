import express from 'express';
import { createServer } from 'http';
import { Server } from 'socket.io';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { PORT, SETTINGS_FILE } from './config.js';
import { PriceStore } from './priceStore.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const httpServer = createServer(app);
const io = new Server(httpServer, { cors: { origin: '*' } });

const priceStore = new PriceStore();
const agents = new Map(); // socket.id -> { vpsId, bots, lastSeen }

const DEFAULT_SETTINGS = {
  enabled: false,
  maxPrice: 1000,
  discountPercent: 20,
  minSamples: 3,
  scanIntervalMs: 10000,
};

function loadSettings() {
  if (fs.existsSync(SETTINGS_FILE)) {
    try { return { ...DEFAULT_SETTINGS, ...JSON.parse(fs.readFileSync(SETTINGS_FILE, 'utf8')) }; } catch {}
  }
  return { ...DEFAULT_SETTINGS };
}
function saveSettings(s) { fs.writeFileSync(SETTINGS_FILE, JSON.stringify(s, null, 2)); }

let settings = loadSettings();

app.use(express.json());
app.use(express.static(path.join(__dirname, 'webui')));

app.get('/api/agents', (_req, res) => res.json([...agents.values()]));
app.get('/api/price', (_req, res) => res.json(priceStore.snapshot()));
app.get('/api/settings', (_req, res) => res.json(settings));

app.post('/api/settings', (req, res) => {
  const b = req.body || {};
  settings = {
    enabled: !!b.enabled,
    maxPrice: Math.max(0, Number(b.maxPrice) || 0),
    discountPercent: Math.min(100, Math.max(0, Number(b.discountPercent) || 0)),
    minSamples: Math.max(1, Number(b.minSamples) || 1),
    scanIntervalMs: Math.max(2000, Number(b.scanIntervalMs) || 10000),
  };
  saveSettings(settings);
  io.emit('settings:update', settings);
  res.json({ ok: true, settings });
});

app.post('/api/start', (req, res) => {
  const { vpsId, nick } = req.body || {};
  if (!vpsId) return res.status(400).json({ error: 'vpsId required' });
  io.emit('start', { vpsId, nick });
  res.json({ ok: true });
});

app.post('/api/stop', (req, res) => {
  const { vpsId } = req.body || {};
  io.emit('stop', { vpsId });
  res.json({ ok: true });
});

app.post('/api/transfer', (req, res) => {
  const { from, to, amount } = req.body || {};
  if (!from || !to || !amount) return res.status(400).json({ error: 'from/to/amount required' });
  io.emit('transfer', { from, to, amount: Number(amount) });
  res.json({ ok: true });
});

io.on('connection', (socket) => {
  console.log('[IO] connected', socket.id);

  socket.on('register', ({ vpsId }) => {
    agents.set(socket.id, { vpsId, bots: [], lastSeen: Date.now() });
    socket.emit('settings:update', settings);
    socket.emit('price:broadcast', priceStore.snapshot());
    io.emit('agents:update', [...agents.values()]);
    console.log('[IO] registered', vpsId);
  });

  socket.on('bots:update', ({ vpsId, bots }) => {
    const a = agents.get(socket.id);
    if (a) { a.bots = bots; a.lastSeen = Date.now(); a.vpsId = vpsId || a.vpsId; }
    io.emit('agents:update', [...agents.values()]);
  });

  socket.on('price:report', ({ lots }) => {
    if (!Array.isArray(lots)) return;
    priceStore.ingest(lots);
    io.emit('price:broadcast', priceStore.snapshot());
  });

  socket.on('disconnect', () => {
    agents.delete(socket.id);
    io.emit('agents:update', [...agents.values()]);
  });
});

httpServer.listen(PORT, () => console.log(`[CTRL] http://localhost:${PORT}`));