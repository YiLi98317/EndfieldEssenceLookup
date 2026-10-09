import { Box } from '@mui/material'
import { useShallow } from 'zustand/react/shallow'
import { CONVEYOR_MACHINE_ID, SIZE, machinesById } from '../../domain/model'
import { useFactoryStore } from '../../store/factoryStore'
import { selectAreaSelection, selectCellIndex, selectPlacedMachines, selectPreviewCells } from '../../store/selectors'
import { useFactoryText } from '../../hooks/useFactoryText'
import GridCell from './GridCell'
import MachineOverlay from './MachineOverlay'
import styles from './styles'

const EMPTY_PATH = Object.freeze([])
const conveyorName = machinesById[CONVEYOR_MACHINE_ID]?.name

function arrowAngle(route) {
  return route?.vector ? Math.atan2(route.vector.z, route.vector.x) * 180 / Math.PI : null
}

// Each cell gets primitive props so the memoized GridCell only re-renders when its own state changes.
export default function FactoryGrid({ size }) {
  const text = useFactoryText()
  const { draft, selection, routePath, areaCells, previewCells } = useFactoryStore(useShallow(state => ({
    draft: state.draft,
    selection: state.selection,
    routePath: state.routeDraft?.path ?? EMPTY_PATH,
    areaCells: selectAreaSelection(state).cellSet,
    previewCells: selectPreviewCells(state),
  })))
  const { cells } = selectCellIndex(draft)
  const placedMachines = selectPlacedMachines(draft)

  return (
    <Box className="factory-grid" style={{ width: size, height: size }} role="group" aria-label={text.grid} sx={styles.grid}>
      {cells.map(({ placement, conveyor, route }, cell) => {
        const name = placement?.machine?.name ?? (conveyor ? conveyorName : null)
        const selected = areaCells.has(cell) ||
          (placement != null && placement.id === selection?.instanceId) ||
          selection?.conveyorCell === cell ||
          (route != null && route.connectionId === selection?.connectionId)
        const preview = previewCells.has(cell)
        const previewState = preview ? placement && placement.anchor !== selection?.source ? 'blocked' : 'preview' : null
        return (
          <GridCell
            key={cell}
            cell={cell}
            name={name}
            occupied={Boolean(placement || conveyor)}
            conveyor={conveyor}
            routed={route != null}
            selected={selected}
            previewState={previewState}
            arrowAngle={arrowAngle(route)}
            routeDraftCell={routePath.includes(cell)}
            position={`${text.row} ${Math.floor(cell / SIZE) + 1}, ${text.column} ${cell % SIZE + 1}`}
            emptyLabel={text.empty}
          />
        )
      })}
      {placedMachines.map(placed => (
        <MachineOverlay
          key={placed.id}
          placed={placed}
          selected={areaCells.has(placed.anchor) || selection?.instanceId === placed.id}
        />
      ))}
    </Box>
  )
}
