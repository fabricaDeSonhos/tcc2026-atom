import type { Node as ProseMirrorNode } from '@tiptap/pm/model'
import type { Transaction } from '@tiptap/pm/state'

export const isFormBlockKind = (kind: unknown) => kind === 'form' || kind === 'formSubmit'

export function isFormPair(body: ProseMirrorNode, submit: ProseMirrorNode): boolean {
  return body.attrs.kind === 'form' && submit.attrs.kind === 'formSubmit'
    && body.attrs.id === submit.attrs.formPartnerId && body.attrs.formPartnerId === submit.attrs.id
}

function migratedId(bodyId: string, suffix: string, document: ProseMirrorNode): string {
  const base = bodyId.slice(0, 100) + suffix
  const existing = new Set<string>()
  document.descendants((node) => {
    if (typeof node.attrs.id === 'string') existing.add(node.attrs.id)
  })
  let id = base
  for (let index = 2; existing.has(id); index++) id = `${base}-${index}`
  return id
}

/** Converts older form notes into regular sibling blocks and removes unpaired linked blocks. */
export function reconcileFormBlocks(transaction: Transaction): Transaction {
  transaction.doc.descendants((column, position) => {
    if (column.type.name !== 'blockColumn') return
    const blocks: Array<{ node: ProseMirrorNode; position: number }> = []
    column.forEach((node, offset) => blocks.push({ node, position: position + 1 + offset }))
    const partners = new Map(blocks.flatMap(({ node }, index) =>
      node.type.name === 'editableBlock' && isFormBlockKind(node.attrs.kind) ? [[node.attrs.id, index] as const] : []))
    for (const [index, { node, position: start }] of blocks.entries()) {
      if (node.type.name !== 'editableBlock' || !isFormBlockKind(node.attrs.kind)) continue
      const from = transaction.mapping.map(start, 1)
      const to = from + node.nodeSize
      const partnerIndex = partners.get(node.attrs.formPartnerId)
      if (partnerIndex !== undefined && (node.attrs.kind === 'form'
        ? index < partnerIndex && isFormPair(node, blocks[partnerIndex].node)
        : partnerIndex < index && isFormPair(blocks[partnerIndex].node, node))) continue

      const { schema } = node.type
      if (node.attrs.kind === 'form' && !node.attrs.formPartnerId && typeof node.attrs.id === 'string') {
        const id = node.attrs.id
        const submitId = migratedId(id, '-form-submit', transaction.doc)
        const paragraph = schema.nodes.paragraph.create()
        const body = node.type.create({ ...node.attrs, formPartnerId: submitId }, paragraph)
        const submit = node.type.create({ id: submitId, kind: 'formSubmit', formPartnerId: id, formAlignment: 'right' }, paragraph)
        const note = node.childCount === 1 && node.firstChild?.eq(paragraph) ? [] : [node.type.create({
          id: migratedId(id, '-form-text', transaction.doc), kind: 'richText', indent: node.attrs.indent,
        }, node.content)]
        transaction.replaceWith(from, to, [body, ...note, submit])
      } else {
        const $from = transaction.doc.resolve(from)
        if ($from.parent.childCount > 1) transaction.delete(from, to)
        else transaction.replaceWith(from, to, node.type.create({ id: node.attrs.id }, schema.nodes.paragraph.create()))
      }
    }
    return true
  })
  return transaction
}
