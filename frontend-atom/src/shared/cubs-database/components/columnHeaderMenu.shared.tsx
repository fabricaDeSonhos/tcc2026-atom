import type { ReactNode } from 'react'
import { NestedMenu, type MenuNode } from 'cubs-components'

import { COLUMN_TYPE_SECTIONS, type ColumnTypeSectionKey } from '../columnTypeSections'
import type {
  ColumnConfigPatch,
  ColumnDataType,
  ColumnMask,
  ColumnOption,
  HeaderCol,
} from '../types'
import { ColumnOptionsEditor, type ColumnOptionsEditorLabels } from './ColumnOptionsEditor'
import { TYPE_ICON } from './columnTypeIcons'

const TEXT_MASKS: ColumnMask[] = ['cpf', 'cep', 'phone-br', 'date', 'email']

export interface ColumnHeaderMenuLabels extends ColumnOptionsEditorLabels {
  /** Rótulo do trigger que também funciona como drag handle. */
  columnActions?: string
  /** Rótulo do campo de renomear (aria-label; sem label visível). */
  renameColumn?: string
  /** Rótulos exibíveis por tipo de coluna; ausente = o token cru. */
  columnTypes?: Partial<Record<ColumnDataType, string>>
  /** Títulos das seções compartilhadas pelos seletores de tipo/criação. */
  columnTypeSections?: Partial<Record<ColumnTypeSectionKey, string>>
  /** Submenus. */
  changeType?: string
  optionsMenu?: string
  formatMenu?: string
  maskMenu?: string
  flowConfig?: string
  /** Numeric. */
  formatPercentage?: string
  formatCurrency?: string
  currencyBRL?: string
  /** "nenhum" (limpar format/máscara). */
  none?: string
  /** Máscaras exibíveis; ausente = o token cru. */
  masks?: Partial<Record<ColumnMask, string>>
  moveToTrash?: string
  confirmMoveToTrash?: string
  lockColumn?: string
}

export interface ColumnHeaderMenuContext {
  column: HeaderCol
  columnType: ColumnDataType
  onClose: () => void
  onRename?: (name: string) => void
  renderRenameContent: (onRename: (name: string) => void) => ReactNode
  onColumnTypeChange?: (type: ColumnDataType) => void
  onColumnOptionsChange?: (options: ColumnOption[]) => void
  onColumnConfigChange?: (patch: ColumnConfigPatch) => void
  onFlowConfigure?: () => void
  onColumnDelete?: () => void
  onLockRequest?: () => void
  labels?: ColumnHeaderMenuLabels
}

/**
 * Elo da cadeia que constrói o menu. Cada tratador pode contribuir com um nó
 * e sempre entrega o contexto ao próximo, mantendo ordem e regras de inclusão
 * fora do componente React.
 */
abstract class ColumnMenuNodeHandler {
  private next?: ColumnMenuNodeHandler

  setNext(next: ColumnMenuNodeHandler): ColumnMenuNodeHandler {
    this.next = next
    return next
  }

  handle(context: ColumnHeaderMenuContext): MenuNode[] {
    const node = this.createNode(context)
    const remainingNodes = this.next?.handle(context) ?? []
    return node ? [node, ...remainingNodes] : remainingNodes
  }

  protected abstract createNode(context: ColumnHeaderMenuContext): MenuNode | undefined
}

class RenameNodeHandler extends ColumnMenuNodeHandler {
  protected createNode(context: ColumnHeaderMenuContext): MenuNode | undefined {
    if (!context.onRename) return undefined

    return {
      id: 'rename',
      name: context.labels?.renameColumn ?? 'Renomear',
      content: context.renderRenameContent(context.onRename),
    }
  }
}

class ChangeTypeNodeHandler extends ColumnMenuNodeHandler {
  protected createNode(context: ColumnHeaderMenuContext): MenuNode | undefined {
    if (!context.onColumnTypeChange) return undefined
    return {
      id: 'change-type',
      name: context.labels?.changeType ?? 'Tipo',
      icon: TYPE_ICON[context.columnType],
      children: buildColumnTypeMenuNodes(context.columnType, (type) => {
        context.onColumnTypeChange?.(type)
        context.onClose()
      }, context.labels),
    }
  }
}

export function buildColumnTypeMenuNodes(
  currentType: ColumnDataType,
  onSelect: (type: ColumnDataType) => void,
  labels?: ColumnHeaderMenuLabels,
  allowedTypes?: readonly ColumnDataType[],
): MenuNode[] {
  const sections = Object.entries(COLUMN_TYPE_SECTIONS) as Array<[ColumnTypeSectionKey, readonly ColumnDataType[]]>
  return sections.flatMap(([section, types]) => {
    const options = types.filter((type) => !allowedTypes || allowedTypes.includes(type))
    return options.length ? [{
      id: `change-type-section-${section}`,
      name: labels?.columnTypeSections?.[section] ?? section,
      content: <NestedMenu nodes={options.map((type) => ({
        id: `change-type-${type}`,
        name: labels?.columnTypes?.[type] ?? type,
        icon: type === currentType ? 'lucide:check' : TYPE_ICON[type],
        onSelect: () => onSelect(type),
      }))} />,
    }] : []
  }).map((node, index) => ({ ...node, separatorBefore: index > 0 }))
}

class SelectOptionsNodeHandler extends ColumnMenuNodeHandler {
  protected createNode(context: ColumnHeaderMenuContext): MenuNode | undefined {
    if ((context.columnType !== 'select' && context.columnType !== 'multi-select') || !context.onColumnOptionsChange) return undefined

    return {
      id: 'select-options',
      name: context.labels?.optionsMenu ?? 'Opções',
      icon: 'lucide:list',
      children: [
        {
          id: 'select-options-editor',
          name: '',
          content: (
            <ColumnOptionsEditor
              options={context.column.options ?? []}
              onChange={context.onColumnOptionsChange}
              labels={context.labels}
            />
          ),
        },
      ],
    }
  }
}

class NumericFormatNodeHandler extends ColumnMenuNodeHandler {
  protected createNode(context: ColumnHeaderMenuContext): MenuNode | undefined {
    if (context.columnType !== 'numeric' || !context.onColumnConfigChange) return undefined

    const check = (active: boolean) => (active ? 'lucide:check' : undefined)

    return {
      id: 'numeric-format',
      name: context.labels?.formatMenu ?? 'Formato',
      icon: 'lucide:percent',
      children: [
        {
          id: 'numeric-format-percentage',
          name: context.labels?.formatPercentage ?? 'Percentual',
          icon: check(context.column.format === 'percentage'),
          onSelect: () =>
            context.onColumnConfigChange?.({ format: 'percentage', currency: null }),
        },
        {
          id: 'numeric-format-currency',
          name: context.labels?.formatCurrency ?? 'Moeda',
          icon: check(context.column.format === 'currency'),
          children: [
            {
              id: 'numeric-format-currency-brl',
              name: context.labels?.currencyBRL ?? 'Real (BRL)',
              icon: check(context.column.currency === 'BRL'),
              onSelect: () =>
                context.onColumnConfigChange?.({ format: 'currency', currency: 'BRL' }),
            },
          ],
        },
        {
          id: 'numeric-format-none',
          name: context.labels?.none ?? 'Nenhum',
          onSelect: () => context.onColumnConfigChange?.({ format: null, currency: null }),
        },
      ],
    }
  }
}

class TextMaskNodeHandler extends ColumnMenuNodeHandler {
  protected createNode(context: ColumnHeaderMenuContext): MenuNode | undefined {
    if (context.columnType !== 'text' || !context.onColumnConfigChange) return undefined

    const check = (active: boolean) => (active ? 'lucide:check' : undefined)

    return {
      id: 'text-mask',
      name: context.labels?.maskMenu ?? 'Máscara',
      icon: 'lucide:asterisk',
      children: [
        {
          id: 'text-mask-none',
          name: context.labels?.none ?? 'Nenhuma',
          icon: check(!context.column.mask),
          onSelect: () => context.onColumnConfigChange?.({ mask: null }),
        },
        ...TEXT_MASKS.map((mask) => ({
          id: `text-mask-${mask}`,
          name: context.labels?.masks?.[mask] ?? mask,
          icon: check(context.column.mask === mask),
          onSelect: () => context.onColumnConfigChange?.({ mask }),
        })),
      ],
    }
  }
}

class FormulaConfigurationNodeHandler extends ColumnMenuNodeHandler {
  protected createNode(context: ColumnHeaderMenuContext): MenuNode | undefined {
    if (context.columnType !== 'formula' || !context.onColumnTypeChange) return undefined
    return {id:'formula-configure',name:'Editar fórmula',icon:'lucide:function-square',onSelect:()=>{context.onClose();context.onColumnTypeChange?.('formula')}}
  }
}

class RelationConfigurationNodeHandler extends ColumnMenuNodeHandler {
  protected createNode(context: ColumnHeaderMenuContext): MenuNode | undefined {
    const type = context.columnType
    if ((type !== 'relation' && type !== 'extract_as') || !context.onColumnTypeChange) return undefined
    return {id: 'relation-configure', name: type === 'relation' ? 'Configurar relação' : 'Configurar resumo',
      icon: 'lucide:settings-2', onSelect: () => {context.onClose(); context.onColumnTypeChange?.(type)}}
  }
}

class FlowConfigurationNodeHandler extends ColumnMenuNodeHandler {
  protected createNode(context: ColumnHeaderMenuContext): MenuNode | undefined {
    if (context.columnType !== 'flow' || !context.onFlowConfigure) return undefined

    return {
      id: 'flow-configure',
      name: context.labels?.flowConfig ?? 'Configurar flow',
      icon: 'lucide:workflow',
      onSelect: context.onFlowConfigure,
    }
  }
}

class LockColumnNodeHandler extends ColumnMenuNodeHandler {
  protected createNode(context: ColumnHeaderMenuContext): MenuNode | undefined {
    if (!context.onLockRequest) return undefined

    return {
      id: 'lock-column',
      name: context.labels?.lockColumn ?? 'Bloquear edição',
      icon: 'lucide:lock-keyhole',
      separatorBefore: true,
      onSelect: () => {
        context.onClose()
        context.onLockRequest?.()
      },
    }
  }
}

class DeleteColumnNodeHandler extends ColumnMenuNodeHandler {
  protected createNode(context: ColumnHeaderMenuContext): MenuNode | undefined {
    if (!context.onColumnDelete) return undefined

    return {
      id: 'move-to-trash',
      name: context.labels?.moveToTrash ?? 'Mover para lixeira',
      icon: 'lucide:trash-2',
      separatorBefore: true,
      danger: true,
      confirm: {
        icon: 'lucide:triangle-alert',
        label: context.labels?.confirmMoveToTrash ?? 'Confirmar mover para lixeira',
      },
      onSelect: () => {
        context.onColumnDelete?.()
        context.onClose()
      },
    }
  }
}

function createColumnMenuChain(): ColumnMenuNodeHandler {
  const first = new RenameNodeHandler()
  first
    .setNext(new ChangeTypeNodeHandler())
    .setNext(new SelectOptionsNodeHandler())
    .setNext(new NumericFormatNodeHandler())
    .setNext(new TextMaskNodeHandler())
    .setNext(new FlowConfigurationNodeHandler())
    .setNext(new FormulaConfigurationNodeHandler())
    .setNext(new RelationConfigurationNodeHandler())
    .setNext(new LockColumnNodeHandler())
    .setNext(new DeleteColumnNodeHandler())
  return first
}

const COLUMN_MENU_CHAIN = createColumnMenuChain()

export function buildColumnHeaderMenuNodes(context: ColumnHeaderMenuContext): MenuNode[] {
  return COLUMN_MENU_CHAIN.handle(context)
}
