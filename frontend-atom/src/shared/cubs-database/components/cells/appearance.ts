import { cn } from 'cubs-components'

/**
 * Classes da prop `appearance` dos editores de célula (`CellEditorProps`):
 *
 * - `cell` (padrão): preenche a célula da tabela, com o padding da célula.
 * - `text`: ocupa exatamente o box do valor em leitura (uma linha de 24px, sem
 *   moldura nem padding). Usado onde leitura e edição se alternam no mesmo
 *   lugar, como os cards do Kanban, para que entrar em edição não mude o
 *   tamanho nem a posição de nada.
 */
/** Linha comum a leitura e edição na aparência `text`. */
export const TEXT_APPEARANCE_LINE = 'min-h-6 leading-5'

/** Campos digitáveis (input/textarea) na aparência `text`. */
export const TEXT_APPEARANCE_FIELD = cn(TEXT_APPEARANCE_LINE, 'h-6 rounded-none border-0 px-0 py-0.5')

/** Gatilhos de popover (data, select, relação) na aparência `text`. */
export const TEXT_APPEARANCE_TRIGGER = cn(TEXT_APPEARANCE_LINE, 'h-auto w-full min-w-0 items-center gap-1 rounded-none border-0 px-0 py-0 text-left')
