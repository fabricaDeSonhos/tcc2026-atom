const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;

/** Matches the date picker's presentation of stored date properties. */
export function formatDatePropertyMention(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const parts = value.split('@');
  if (parts.length > 2) return null;
  const formatted: string[] = [];
  for (const part of parts) {
    if (!ISO.test(part) || !Number.isFinite(Date.parse(part)) || new Date(part).toISOString() !== part) return null;
    const date = `${part.slice(8, 10)}/${part.slice(5, 7)}/${part.slice(0, 4)}`;
    formatted.push(part.endsWith('T00:00:00.000Z') ? date : `${date} ${part.slice(11, 16)}`);
  }
  return formatted.join(' → ');
}
