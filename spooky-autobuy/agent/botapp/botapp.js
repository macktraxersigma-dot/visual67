import mineflayer from 'mineflayer';
import { io } from 'socket.io-client';
import readline from 'readline';
import { BotState } from './state.js';
import { Auction } from './modules/auction.js';
import { doTransfer } from './modules/transfers.js';

const CTRL_URL = process.env.CTRL_URL || 'ws://localhost:4000';
const VPS_ID = process.env.VPS_ID || 'vps-local';
const HOST = process.env.MC_HOST || 'spooky.su';
const PORT = Number(process.env.MC_PORT || 25565);
const VERSION = process.env.MC_VERSION || '1.21.11';
const NICK = process.env.BOT_NICK || `SpookyBuyer${Math.floor(Math.random() * 9999)}`;
const PASSWORD = process.env.BOT_PASSWORD || 'changeme123';

const socket = io(CTRL_URL, { transports: ['websocket'] });
const state = new BotState(`state_${NICK}.json`);

let settings = { enabled: false, maxPrice: 1000, discountPercent: 20, minSamples: 3, scanIntervalMs: 10000 };
let timer = null;
let auction = null;

const bot = mineflayer.createBot({ host: HOST, port: PORT, username: NICK, version: VERSION, auth: 'offline' });

bot.on('spawn', () => {
  console.log(`[BOT] spawned as ${NICK} on ${HOST}`);
  socket.emit('register', { vpsId: VPS_ID });
  socket.emit('bots:update', { vpsId: VPS_ID, bots: [{ nick: NICK, status: 'online' }] });

  auction = new Auction(bot, state, socket);

  // Spooky: сначала /reg, потом /login. Если аккаунт уже есть — /reg вернёт ошибку, /login пройдёт.
  setTimeout(() => bot.chat(`/reg ${PASSWORD} ${PASSWORD}`), 2000);
  setTimeout(() => bot.chat(`/login ${PASSWORD}`), 3500);

  // цикл
  const tick = () => auction?.scanAndBuy(settings);
  if (timer) clearInterval(timer);
  timer = setInterval(tick, settings.scanIntervalMs);
  setTimeout(tick, 6000); // первый скан после авторизации
});

bot.on('error', e => console.error('[BOT] error', e.message));
bot.on('kicked', r => console.log('[BOT] kicked', r));
bot.on('end', () => {
  console.log('[BOT] disconnected');
  socket.emit('bots:update', { vpsId: VPS_ID, bots: [] });
  if (timer) clearInterval(timer);
  process.exit(0);
});

const rl = readline.createInterface({ input: process.stdin });
rl.on('line', async (line) => {
  try {
    const msg = JSON.parse(line);
    if (msg.type === 'settings') {
      settings = msg.settings;
      if (timer) clearInterval(timer);
      timer = setInterval(() => auction?.scanAndBuy(settings), settings.scanIntervalMs);
      console.log('[BOT] settings updated', settings);
    }
    if (msg.type === 'transfer') await doTransfer(bot, msg.from, msg.to, msg.amount);
  } catch (e) { console.warn('[BOT] stdin parse error', e.message); }
});

socket.on('settings:update', (s) => {
  settings = s;
  if (timer) clearInterval(timer);
  timer = setInterval(() => auction?.scanAndBuy(settings), settings.scanIntervalMs);
});