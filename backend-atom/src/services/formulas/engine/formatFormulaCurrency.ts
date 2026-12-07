const currencies = new Set(Intl.supportedValuesOf('currency'));
const formatters = new Map<string, { formatter: Intl.NumberFormat; scale: number }>();

/** Formula values use the minor unit of the ISO currency they are displayed in. */
export function formatFormulaCurrency(value: number, currency = 'BRL'): string {
  if (!Number.isFinite(value)) return '';
  const code = currencies.has(currency) ? currency : 'BRL';
  let entry = formatters.get(code);
  if (!entry) {
    const formatter = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: code });
    entry = { formatter, scale: 10 ** formatter.resolvedOptions().maximumFractionDigits! };
    formatters.set(code, entry);
  }
  const amount = Math.round(Math.abs(value)) / entry.scale;
  return entry.formatter.format(value < 0 && amount !== 0 ? -amount : amount);
}
