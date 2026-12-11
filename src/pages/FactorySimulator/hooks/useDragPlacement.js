import { useMemo, useRef } from 'react'
import { factoryActions } from '../store/factoryStore'

const DRAG_THRESHOLD = 5

function cellAtPointer(event) {
  const target = document.elementFromPoint(event.clientX, event.clientY)?.closest('[data-factory-cell]')
  return target ? Number(target.dataset.factoryCell) : null
}

// Pointer capture keeps a drag's events on the element where it started, so each
// draggable element owns its drag session; only the outcome goes to the store.
export function useDragPlacement() {
  const drag = useRef(null)
  const suppressClick = useRef(false)

  return useMemo(() => {
    const cancel = () => {
      drag.current = null
      factoryActions().cancelDrag()
    }

    return {
      begin(event, item) {
        if (event.button !== 0 || !item) return
        suppressClick.current = false
        drag.current = { item, x: event.clientX, y: event.clientY, moved: false }
        factoryActions().beginDrag(item)
        event.currentTarget.setPointerCapture(event.pointerId)
      },
      move(event) {
        const session = drag.current
        if (!session) return
        if (!session.moved && Math.hypot(event.clientX - session.x, event.clientY - session.y) < DRAG_THRESHOLD) return
        session.moved = true
        factoryActions().dragTo(session.item, cellAtPointer(event))
      },
      end(event) {
        const session = drag.current
        if (session?.moved) {
          suppressClick.current = true
          factoryActions().endDrag(session.item, cellAtPointer(event))
        }
        cancel()
      },
      cancel,
      consumeClick() {
        if (!suppressClick.current) return false
        suppressClick.current = false
        return true
      },
    }
  }, [])
}
