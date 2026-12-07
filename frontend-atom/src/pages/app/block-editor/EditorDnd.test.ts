import type { CollisionDetection } from '@dnd-kit/core'
import { describe, expect, it } from 'vitest'

import { editorCollisionDetection } from './EditorDnd'

type CollisionArgs = Parameters<CollisionDetection>[0]

const targets = [
  { id: 'row:before', type: 'row', rect: new DOMRect(0, 92, 640, 16) },
  { id: 'row:after', type: 'row', rect: new DOMRect(0, 292, 640, 16) },
  { id: 'item:before', type: 'item', rect: new DOMRect(0, 100, 304, 24) },
  { id: 'item:after', type: 'item', rect: new DOMRect(0, 276, 304, 24) },
  { id: 'column:left', type: 'column', rect: new DOMRect(-8, 100, 16, 200) },
  { id: 'column:between', type: 'column', rect: new DOMRect(312, 100, 16, 200) },
  { id: 'column:right', type: 'column', rect: new DOMRect(632, 100, 16, 200) },
]

function collisionsAt(
  x: number,
  y: number,
  indicators: Array<{ id: string; type: string; rect: DOMRect; disabled?: boolean }> = targets,
): CollisionArgs {
  return {
    active: { id: 'source', data: { current: {} }, rect: { current: { initial: null, translated: null } } },
    pointerCoordinates: { x, y },
    collisionRect: new DOMRect(x, y, 300, 60),
    droppableContainers: indicators.map(({ id, type, rect, disabled = false }) => ({
      id, key: id, disabled, data: { current: { type } },
      node: { current: null }, rect: { current: rect },
    })),
    droppableRects: new Map(indicators.map(({ id, rect }) => [id, rect])),
  }
}

describe('editor drop targets', () => {
  it.each([3, 160, 320, 637])('allows a full row above/below all columns at x=%s', (x) => {
    expect(editorCollisionDetection(collisionsAt(x, 103))[0]?.id).toBe('row:before')
    expect(editorCollisionDetection(collisionsAt(x, 297))[0]?.id).toBe('row:after')
  })

  it('keeps stacking targets inside the block and lateral targets on the separators', () => {
    expect(editorCollisionDetection(collisionsAt(160, 120))[0]?.id).toBe('item:before')
    expect(editorCollisionDetection(collisionsAt(160, 280))[0]?.id).toBe('item:after')
    expect(editorCollisionDetection(collisionsAt(3, 120))[0]?.id).toBe('column:left')
    expect(editorCollisionDetection(collisionsAt(320, 200))[0]?.id).toBe('column:between')
    expect(editorCollisionDetection(collisionsAt(637, 200))[0]?.id).toBe('column:right')
    expect(editorCollisionDetection(collisionsAt(20, 200))).toEqual([])
    expect(editorCollisionDetection(collisionsAt(280, 200))).toEqual([])
  })

  it('selects one of the overlapping indicators by the pointer position', () => {
    const nestedIndicators = [...targets, {
      id: 'column:nested',
      type: 'column',
      rect: new DOMRect(320, 100, 16, 200),
    }]
    const activeIds = (x: number) => editorCollisionDetection(collisionsAt(x, 200, nestedIndicators)).map(({ id }) => id)
    expect(activeIds(321)).toEqual(['column:between'])
    expect(activeIds(327)).toEqual(['column:nested'])
  })

  it('ignores unavailable and hidden mobile separators', () => {
    const indicators = [
      { id: 'column:full', type: 'column', rect: new DOMRect(312, 100, 16, 200), disabled: true },
      { id: 'column:hidden', type: 'column', rect: new DOMRect(0, 0, 0, 0) },
    ]
    expect(editorCollisionDetection(collisionsAt(320, 200, indicators))).toEqual([])
    expect(editorCollisionDetection(collisionsAt(0, 0, indicators))).toEqual([])
  })

  it('does not activate a distant target outside the editor', () => {
    expect(editorCollisionDetection(collisionsAt(900, 500))).toEqual([])
  })
})
