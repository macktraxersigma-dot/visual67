import fs from 'fs';
import { PRICE_STORE_FILE } from './config.js';

const MAX_HISTORY = 300;

export class PriceStore {
  constructor() {
    this.items = {}; // itemKey -> { prices: number[], lots: [{id,price}] }
    this.load();
  }

  load() {
    if (fs.existsSync(PRICE_STORE_FILE)) {
      try {
        const raw = JSON.parse(fs.readFileSync(PRICE_STORE_FILE, 'utf8'));
        this.items = raw.items || {};
      } catch (e) {
        console.warn('[PRICE] load error:', e.message);
      }
    }
  }

  save() {
    try {
      fs.writeFileSync(PRICE_STORE_FILE, JSON.stringify({ items: this.items }, null, 2));
    } catch (e) {
      console.warn('[PRICE] save error:', e.message);
    }
  }

  ingest(lots) {
    const seen = new Set();
    for (const lot of lots) {
      if (!lot.itemKey || !Number.isFinite(lot.price) || lot.price <= 0) continue;
      seen.add(lot.itemKey);
      const entry = this.items[lot.itemKey] || { prices: [], lots: [] };
      entry.prices.push(lot.price);
      if (entry.prices.length > MAX_HISTORY) entry.prices = entry.prices.slice(-MAX_HISTORY);
      entry.lots = entry.lots.filter(l => l.id !== lot.id);
      entry.lots.push({ id: lot.id, price: lot.price });
      this.items[lot.itemKey] = entry;
    }
    // очищаем лоты, которых больше нет в снапшоте
    for (const key of Object.keys(this.items)) {
      if (!seen.has(key)) this.items[key].lots = [];
    }
    this.save();
  }

  snapshot() {
    return { items: this.items, updatedAt: Date.now() };
  }
}