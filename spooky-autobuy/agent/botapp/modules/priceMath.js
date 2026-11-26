export function median(prices) {
  if (!prices.length) return null;
  const p = [...prices].sort((a, b) => a - b);
  const n = p.length;
  return n % 2 === 1 ? p[(n - 1) / 2] : (p[n / 2 - 1] + p[n / 2]) / 2;
}

export function pickProfitable(lots, history, settings) {
  const { maxPrice, discountPercent, minSamples } = settings;
  const result = [];
  for (const lot of lots) {
    if (!Number.isFinite(lot.price) || lot.price <= 0) continue;
    if (lot.price > maxPrice) continue;
    const hist = history[lot.itemKey]?.prices || [];
    if (hist.length < minSamples) continue;
    const m = median(hist);
    if (m == null) continue;
    const threshold = m * (1 - discountPercent / 100);
    if (lot.price <= threshold) result.push({ ...lot, median: m, threshold });
  }
  result.sort((a, b) => a.price - b.price);
  return result;
}