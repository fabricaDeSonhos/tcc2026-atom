import { useCellParticipant, type DatabaseCellAddress, type CellParticipant } from '../cellPresence'

export function CellPresenceIndicator({ rowId, columnId }: DatabaseCellAddress) {
  const editor = useCellParticipant(rowId, columnId)
  return editor ? <CellParticipantLabel editor={editor} /> : null
}

export function CellParticipantLabel({ editor }: { editor: CellParticipant }) {
  return (
    <span className="pointer-events-none absolute inset-y-0 right-0 z-10 flex max-w-[50%] items-center gap-1 bg-background px-1.5 text-[10px] leading-none" title={editor.name}>
      <span aria-hidden="true" className="h-3 w-0.5 shrink-0 rounded-full" style={{ backgroundColor: editor.color }} />
      <span className="truncate">{editor.name}</span>
    </span>
  )
}
