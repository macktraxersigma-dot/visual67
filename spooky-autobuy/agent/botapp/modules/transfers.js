export async function doTransfer(bot, from, to, amount) {
  if (bot.username !== from) return;
  if (!Number.isFinite(amount) || amount <= 0) return;
  bot.chat(`/pay ${to} ${Math.floor(amount)}`);
}