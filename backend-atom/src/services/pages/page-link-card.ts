export function readLinkCard(attrs: Record<string, unknown>): { href: string; title: string; host: string } | null {
  if (typeof attrs.href !== 'string' || !/^https?:\/\//i.test(attrs.href)) return null;
  try {
    const url = new URL(attrs.href);
    if (!url.hostname) return null;
    return { href: url.href, title: typeof attrs.title === 'string' ? attrs.title : '', host: url.host };
  } catch {
    return null;
  }
}
