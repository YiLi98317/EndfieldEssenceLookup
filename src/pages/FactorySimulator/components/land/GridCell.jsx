import { memo } from 'react'
import { CONVEYOR_MACHINE_ID, SIZE, machinesById } from '../../domain/model'
import { factoryActions } from '../../store/factoryStore'
import { useDragPlacement } from '../../hooks/useDragPlacement'
import MachineImage from '../shared/MachineImage'

const conveyorMachine = machinesById[CONVEYOR_MACHINE_ID]
const ARROW_KEYS = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -SIZE, ArrowDown: SIZE }

function handleKeyDown(event, cell, dragging) {
  const actions = factoryActions()
  const delta = ARROW_KEYS[event.key]
  if (delta !== undefined) {
    event.preventDefault()
    const next = Math.max(0, Math.min(SIZE * SIZE - 1, cell + delta))
    event.currentTarget.parentElement.children[next].focus()
  }
  if (event.key === 'Escape') {
    dragging.cancel()
    actions.escape()
  }
  if (event.key.toLowerCase() === 'r') {
    event.preventDefault()
    actions.rotateSelected()
  }
  if (event.key === 'Delete' || event.key === 'Backspace') {
    event.preventDefault()
    actions.removeSelected()
  }
}

function GridCell({ cell, name, occupied, conveyor, routed, selected, previewState, arrowAngle, routeDraftCell, position, emptyLabel }) {
  const dragging = useDragPlacement()
  const className = [
    'factory-cell',
    occupied && 'occupied',
    conveyor && 'conveyor',
    routed && 'routed',
    selected && 'selected',
    previewState,
  ].filter(Boolean).join(' ')

  return (
    <button
      type="button"
      className={className}
      aria-label={`${position}: ${name ?? emptyLabel}`}
      aria-pressed={selected}
      title={name ? `${position} · ${name}` : position}
      data-factory-cell={cell}
      draggable={false}
      onPointerDown={event => dragging.begin(event, factoryActions().dragItemForCell(cell))}
      onPointerMove={dragging.move}
      onPointerUp={dragging.end}
      onPointerCancel={dragging.cancel}
      onClick={() => {
        if (!dragging.consumeClick()) factoryActions().clickCell(cell)
      }}
      onKeyDown={event => handleKeyDown(event, cell, dragging)}
    >
      {conveyor && <MachineImage machine={conveyorMachine} />}
      {arrowAngle !== null && (
        <span className="factory-route-arrow" style={{ transform: `rotate(${arrowAngle}deg)` }} aria-hidden="true">➜</span>
      )}
      {routeDraftCell && <span className="factory-route-draft-marker" aria-hidden="true">•</span>}
    </button>
  )
}

export default memo(GridCell)
