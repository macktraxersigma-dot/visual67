import fs from 'fs';

export class BotState {
  constructor(file = 'state.json') {
    this.file = file;
    this.history = {};
    this.listed = {};
    this.load();
  }
  load() {
    if (fs.existsSync(this.file)) {
      try {
        const raw = JSON.parse(fs.readFileSync(this.file, 'utf8'));
        this.history = raw.history || {};
        this.listed = raw.listed || {};
      } catch {}
    }
  }
  save() { try { fs.writeFileSync(this.file, JSON.stringify({ history: this.history, listed: this.listed })); } catch {} }
  addPrices(itemKey, prices) {
    if (!prices.length) return;
    const e = this.history[itemKey] || { prices: [] };
    e.prices.push(...prices);
    if (e.prices.length > 300) e.prices = e.prices.slice(-300);
    this.history[itemKey] = e;
    this.save();
  }
}