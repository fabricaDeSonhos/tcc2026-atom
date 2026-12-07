/** Formats a duration in decimal days using whole minutes. */
export function formatDurationDays(value: number): string {
  // Round back to milliseconds before dropping seconds to avoid losing a minute
  // when division into decimal days introduced a floating-point error.
  const milliseconds = Math.round(Math.abs(value) * 86_400_000);
  const totalMinutes = Math.floor(milliseconds / 60_000);
  if (!Number.isSafeInteger(totalMinutes)) return String(value);
  if (totalMinutes === 0) return '0m';

  const days = Math.floor(totalMinutes / 1_440);
  const hours = Math.floor(totalMinutes / 60) % 24;
  const minutes = totalMinutes % 60;
  const parts: string[] = [];
  if (days) parts.push(`${days}d`);
  if (hours) parts.push(`${hours}h`);
  if (minutes) parts.push(`${minutes}m`);
  return `${value < 0 ? '-' : ''}${parts.join(' ')}`;
}
