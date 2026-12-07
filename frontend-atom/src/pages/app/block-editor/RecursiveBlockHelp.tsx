import { HelperText } from '@components/HelperText'
import { i18n } from '@/lib/i18n'

export function RecursiveBlockHelp({ kind, className }: { kind: 'table' | 'calendar'; className?: string }) {
  return (
    <HelperText
      content={i18n(`recursive.${kind}-description`)}
      label={i18n('recursive.help', { block: i18n(`recursive.${kind}`) })}
      className={className}
    />
  )
}
