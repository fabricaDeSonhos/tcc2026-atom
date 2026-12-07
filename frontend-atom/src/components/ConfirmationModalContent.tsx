import { useState } from 'react'
import { Button } from 'cubs-components'

import { Typography } from '@components/Typography'

export interface ConfirmationModalContentProps {
  question: string
  confirmLabel: string
  cancelLabel: string
  onConfirm: () => unknown
  onCancel: () => void
}

/**
 * Conteúdo padrão de uma confirmação destrutiva em `openModal`: pergunta e,
 * alinhados à direita, "Sim" (vermelho, filled) seguido de "Não" (text). O
 * "Não" é o padrão: fica na ponta direita e recebe o foco, então Enter ou
 * Escape nunca confirmam por engano.
 */
export function ConfirmationModalContent({ question, confirmLabel, cancelLabel, onConfirm, onCancel }: ConfirmationModalContentProps) {
  const [pending, setPending] = useState(false)
  const confirm = async () => {
    if (pending) return
    setPending(true)
    try {
      await onConfirm()
    } finally {
      setPending(false)
    }
  }

  return (
    <>
      <Typography variant="body" as="p" className="text-base">{question}</Typography>
      <div className="mt-5 flex justify-end gap-2">
        <Button variant="filled" color="red" disabled={pending} onClick={() => void confirm()}>
          {confirmLabel}
        </Button>
        <Button variant="text" color="from-theme" disabled={pending} autoFocus onClick={onCancel}>
          {cancelLabel}
        </Button>
      </div>
    </>
  )
}
