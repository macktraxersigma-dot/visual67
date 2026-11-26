import { io } from 'socket.io-client';
import { spawn } from 'child_process';
import path from 'path';
import { fileURLToPath } from 'url';
import { CTRL_URL, VPS_ID } from './config.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const socket = io(CTRL_URL, { transports: ['websocket'] });

let child = null;
let settings = null;

function startBot(nick) {
  if (child) return;
  child = spawn('node', ['botapp/botapp.js'], {
    cwd: __dirname,
    stdio: ['pipe', 'pipe', 'pipe'],
    env: { ...process.env, BOT_NICK: nick || '' },
  });
  child.stdout.on('data', d => process.stdout.write('[BOT] ' + d));
  child.stderr.on('data', d => process.stderr.write('[BOT-ERR] ' + d));
  child.on('exit', code => {
    console.log('[AGENT] bot exit', code);
    child = null;
    socket.emit('bots:update', { vpsId: VPS_ID, bots: [] });
  });
  if (settings) child.stdin.write(JSON.stringify({ type: 'settings', settings }) + '\n');
}

function stopBot() {
  if (child) { child.kill('SIGTERM'); child = null; }
  socket.emit('bots:update', { vpsId: VPS_ID, bots: [] });
}

socket.on('connect', () => {
  console.log('[AGENT] connected to', CTRL_URL);
  socket.emit('register', { vpsId: VPS_ID });
});

socket.on('settings:update', (s) => {
  settings = s;
  if (child) child.stdin.write(JSON.stringify({ type: 'settings', settings }) + '\n');
});

socket.on('start', ({ vpsId, nick }) => { if (vpsId === VPS_ID) startBot(nick); });
socket.on('stop', ({ vpsId }) => { if (vpsId === VPS_ID) stopBot(); });
socket.on('transfer', ({ from, to, amount }) => {
  if (child) child.stdin.write(JSON.stringify({ type: 'transfer', from, to, amount }) + '\n');
});