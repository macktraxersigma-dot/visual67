import { pickProfitable } from './priceMath.js';

const SIZE = 54;

export class Auction {
  constructor(bot, state, socket) {
    this.bot = bot;
    this.state = state;
    this.socket = socket;
    this.busy = false;
  }

  async open() {
    this.bot.chat('/ah');
    // ждём окно; Spooky открывает его за 1–2 тика
    for (let i = 0; i < 20; i++) {
      if (this.bot.currentWindow) return;
      await new Promise(r => setTimeout(r, 100));
    }
    throw new Error('auction window not opened');
  }

  close() {
    if (this.bot.currentWindow) this.bot.closeWindow(this.bot.currentWindow).catch(() => {});
  }

  // Парсим цену из лора: Spooky пишет "Цена: 1,234$" или "Цена: 1 234 $"
  extractPrice(slot) {
    const loreArr = slot.customLore || slot?.nbt?.value?.display?.value?.Lore?.value?.value || [];
    const lore = loreArr.join(' ').replace(/§./g, '');
    const m = lore.match(/Цена\s*[:\-]?\s*([\d\s.,]+)\s*\$?/i);
    if (!m) return null;
    const num = parseFloat(m[1].replace(/\s/g, '').replace(/,/g, ''));
    return Number.isFinite(num) && num > 0 ? num : null;
  }

  itemKey(slot) {
    const name = slot.name || slot.type || 'unknown';
    const ench = (slot.enchants || []).map(e => e.name).sort().join(',');
    const custom = slot.customName || '';
    return `${name}|${ench}|${custom}`;
  }

  // Spooky: кнопка "следующая" — стрелка вправо, часто называется "Стрелка вправо" или "→"
  isNext(slot) {
    const n = (slot.customName || slot.name || '').toLowerCase().replace(/§./g, '');
    return n.includes('следующ') || n.includes('next') || n.includes('вправо') || n === '→';
  }
  isPrev(slot) {
    const n = (slot.customName || slot.name || '').toLowerCase().replace(/§./g, '');
    return n.includes('предыдущ') || n.includes('prev') || n.includes('влево') || n === '←';
  }

  readPage(page) {
    const win = this.bot.currentWindow;
    if (!win) return [];
    const lots = [];
    for (let i = 0; i < Math.min(SIZE, win.slots.length); i++) {
      const slot = win.slots[i];
      if (!slot || !slot.name || slot.name === 'Air') continue;
      if (this.isNext(slot) || this.isPrev(slot)) continue;
      const price = this.extractPrice(slot);
      if (price == null) continue;
      lots.push({
        id: `${page}:${i}:${this.itemKey(slot)}`,
        itemKey: this.itemKey(slot),
        price,
        slotIndex: i,
        page,
        rawName: slot.name,
      });
    }
    return lots;
  }

  // Клик по слоту + подтверждение. Spooky показывает отдельное окно с кнопкой "Подтвердить".
  async clickSlotAndConfirm(index) {
    await this.bot.clickWindow(index, 0, 0);
    await new Promise(r => setTimeout(r, 250));
    const win = this.bot.currentWindow;
    if (!win) return;
    const confirmIdx = win.slots.findIndex(s => {
      const n = (s?.customName || s?.name || '').toLowerCase().replace(/§./g, '');
      return n.includes('подтверд') || n.includes('купить') || n.includes('confirm');
    });
    if (confirmIdx >= 0) {
      await this.bot.clickWindow(confirmIdx, 0, 0);
      await new Promise(r => setTimeout(r, 250));
    }
    this.close();
  }

  // Обход всех страниц
  async scanAll(maxPages = 30) {
    const all = [];
    await this.open();
    let page = 1;
    while (page <= maxPages) {
      all.push(...this.readPage(page));
      const win = this.bot.currentWindow;
      if (!win) break;
      const nextIdx = win.slots.findIndex(s => this.isNext(s));
      if (nextIdx < 0) break;
      await this.bot.clickWindow(nextIdx, 0, 0);
      await new Promise(r => setTimeout(r, 350));
      page++;
    }
    this.close();
    return all;
  }

  async scanAndBuy(settings) {
    if (this.busy || !settings?.enabled) return;
    this.busy = true;
    try {
      const lots = await this.scanAll();
      const byKey = {};
      for (const l of lots) (byKey[l.itemKey] ||= []).push(l.price);
      for (const [k, p] of Object.entries(byKey)) this.state.addPrices(k, p);

      this.socket.emit('price:report', { lots: lots.map(({ slotIndex, ...r }) => r) });

      const decisions = pickProfitable(lots, this.state.history, settings);
      if (!decisions.length) { console.log('[AH] нет выгодных лотов'); return; }
      console.log(`[AH] найдено ${decisions.length} выгодных лотов`);

      for (const d of decisions) {
        if (this.state.listed[d.id]) continue;
        try {
          await this.buySpecific(d);
          this.state.listed[d.id] = true;
          this.state.save();
          console.log(`[AH] куплен ${d.itemKey} за ${d.price} (median ${d.median.toFixed(2)})`);
        } catch (e) {
          console.warn('[AH] ошибка покупки', d.id, e.message);
        }
      }
    } catch (e) {
      console.error('[AH] scan error', e.message);
    } finally {
      this.busy = false;
      this.close();
    }
  }

  // Покупка конкретного лота: переоткрываем окно, листаем до его страницы, кликаем
  async buySpecific(lot) {
    await this.open();
    let page = 1;
    while (page < lot.page) {
      const win = this.bot.currentWindow;
      if (!win) throw new Error('window closed');
      const nextIdx = win.slots.findIndex(s => this.isNext(s));
      if (nextIdx < 0) throw new Error('next page not found');
      await this.bot.clickWindow(nextIdx, 0, 0);
      await new Promise(r => setTimeout(r, 350));
      page++;
    }
    await this.clickSlotAndConfirm(lot.slotIndex);
  }
}