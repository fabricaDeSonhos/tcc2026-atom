export const BRANDING_PRESETS = [
  'p-purple', 'p-red', 'p-green', 'p-blue', 'p-pink', 'p-orange', 'p-yellow', 'p-grey', 'p-monochrome',
] as const;

export type BrandingPreset = typeof BRANDING_PRESETS[number];

/** Aparência da organização: só a cor da paleta. Não há logo nem upload de imagem. */
export interface BrandingTemplate {
  version: 1;
  preset: BrandingPreset;
}

export function isBrandingPreset(value: unknown): value is BrandingPreset {
  return typeof value === 'string' && BRANDING_PRESETS.some(preset => preset === value);
}

export function readBrandingTemplate(value: unknown): BrandingTemplate | null {
  let decoded = value;
  if (typeof value === 'string') {
    try { decoded = JSON.parse(value) as unknown; }
    catch { return null; }
  }
  if (!decoded || typeof decoded !== 'object') return null;
  const { version, preset } = decoded as Partial<BrandingTemplate>;
  if (version !== 1 || !isBrandingPreset(preset)) return null;
  return { version, preset };
}
