import { useState } from 'react'
import { Icon } from '@iconify/react'

export interface BatchTrashButtonLabels {
  moveSelectedToTrash?: (count: number) => string
  /** Pergunta do `window.confirm` usado quando o host não injeta `onConfirmTrash`. */
  confirmSelectedToTrash?: (count: number) => string
}

/**
 * Confirma o envio de N itens para a lixeira. O host (app) abre a modal; a
 * biblioteca só espera a resposta. `true` = confirmado.
 */
export type ConfirmRowsTrash = (count: number) => Promise<boolean> | boolean

const defaultQuestion = (count: number) => `Deseja mover para lixeira os ${count} itens selecionados?`

/**
 * Botão de lixeira da seleção (header da tabela, barra da grade). Um clique
 * pede confirmação ao host via `onConfirmTrash` (no app, uma modal
 * Sim/Não) e só então dispara a exclusão.
 */
export function BatchTrashButton({
  rowIds,
  pending = false,
  onDelete,
  onConfirmTrash,
  labels,
  buttonLabel,
  all,
}: {
  rowIds: string[]
  pending?: boolean
  onDelete?: (rowIds: string[]) => void
  onConfirmTrash?: ConfirmRowsTrash
  labels?: BatchTrashButtonLabels
  buttonLabel?: string
  all?: { count: number; excludedRowIds: string[]; onDelete: () => void }
}) {
  const [confirming, setConfirming] = useState(false)
  const count = all?.count ?? rowIds.length
  const label = buttonLabel ?? labels?.moveSelectedToTrash?.(count) ?? `Mover selecionadas para lixeira (${count})`
  const disabled = pending || confirming || count === 0 || (!all && !onDelete)

  const trash = async () => {
    if (disabled) return
    // Captura a seleção do clique: o que for confirmado é exatamente o que foi perguntado.
    const selected = [...rowIds]
    const deleteAll = all?.onDelete
    setConfirming(true)
    try {
      const confirmed = onConfirmTrash
        ? await onConfirmTrash(count)
        : window.confirm((labels?.confirmSelectedToTrash ?? defaultQuestion)(count))
      if (!confirmed) return
      if (deleteAll) deleteAll()
      else onDelete?.(selected)
    } finally {
      setConfirming(false)
    }
  }

  return (
    <button
      type="button"
      disabled={disabled}
      aria-label={label}
      aria-busy={pending}
      title={label}
      onClick={() => void trash()}
      className="flex items-center gap-1 rounded px-1.5 py-1 text-p-red transition-colors hover:bg-p-red/10 focus-visible:bg-p-red/10 focus-visible:outline-none disabled:cursor-wait disabled:opacity-50"
    >
      <Icon icon={pending ? 'lucide:loader-circle' : 'lucide:trash-2'} fontSize={15} className={pending ? 'animate-spin' : undefined} />
      <span className="text-xs tabular-nums">{buttonLabel ?? count}</span>
    </button>
  )
}
