const colors = ['#1D4ED8', '#7E22CE', '#BE185D', '#B45309', '#047857', '#0E7490', '#B91C1C', '#4338CA'];

export function participantColor(userId: string): string {
  let hash = 0;
  for (const character of userId) hash = (Math.imul(hash, 31) + character.charCodeAt(0)) >>> 0;
  return colors[hash % colors.length]!;
}
