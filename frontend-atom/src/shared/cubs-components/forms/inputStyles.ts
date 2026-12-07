export const INPUT_HEIGHTS = {
  sm: 'h-8',
  md: 'h-9',
} as const

export type InputSize = keyof typeof INPUT_HEIGHTS

export const INPUT_CLASSES =
  'w-full rounded border px-2.5 text-sm font-normal ' +
  'focus-visible:border-divider-contrast focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-foreground/20'
