import { useLayoutEffect } from 'react'

export const BRANDING_PRESETS = [
  'p-purple', 'p-red', 'p-green', 'p-blue', 'p-pink', 'p-orange', 'p-yellow', 'p-grey', 'p-monochrome',
] as const

export type BrandingPreset = typeof BRANDING_PRESETS[number]

export interface BrandingTemplate {
  version: 1
  preset: BrandingPreset
}

export const DEFAULT_BRANDING_PRESET: BrandingPreset = 'p-purple'

export function useOrganizationBranding(preset: BrandingPreset | null | undefined): void {
  useLayoutEffect(() => {
    const root = document.documentElement
    if (preset) root.dataset.brandPreset = preset
    else delete root.dataset.brandPreset
    return () => { delete root.dataset.brandPreset }
  }, [preset])
}
