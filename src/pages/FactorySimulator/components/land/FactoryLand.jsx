import { useRef } from 'react'
import { Box, Button } from '@mui/material'
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline'
import { useShallow } from 'zustand/react/shallow'
import { factoryActions, useFactoryStore } from '../../store/factoryStore'
import { selectCellIndex } from '../../store/selectors'
import { useFactoryText } from '../../hooks/useFactoryText'
import { useGridFit } from '../../hooks/useGridFit'
import { messageText } from '../../utils/display'
import FactoryGrid from './FactoryGrid'
import LandToolbar from './LandToolbar'
import styles from './styles'

function LandHeading() {
  const text = useFactoryText()
  const { occupiedCount, empty } = useFactoryStore(useShallow(state => ({
    occupiedCount: selectCellIndex(state.draft).occupiedCount,
    empty: !state.draft.instances.length && !state.draft.looseConveyorCells.length && !state.draft.connections.length,
  })))

  return (
    <div className="factory-land-heading">
      <div>
        <h3 id="factory-land-title">{text.land} <span>20 × 20</span></h3>
        <p>{occupiedCount} / 400 {text.occupied} · {text.footprint}</p>
      </div>
      <Button
        size="small"
        startIcon={<DeleteOutlineIcon />}
        disabled={empty}
        onClick={() => factoryActions().setConfirmClear(true)}
      >
        {text.clear}
      </Button>
    </div>
  )
}

function LandStatus() {
  const text = useFactoryText()
  const { message, saveStatus } = useFactoryStore(useShallow(state => ({
    message: state.message,
    saveStatus: state.saveStatus,
  })))
  const saveText = { saved: text.saved, error: text.saveError }[saveStatus] ?? ''

  return (
    <div className="factory-status">
      <span role="status">{messageText(text, message) || text.footprint}</span>
      <span>{saveText}</span>
    </div>
  )
}

export default function FactoryLand() {
  const text = useFactoryText()
  const scrollRef = useRef(null)
  const fitSize = useGridFit(scrollRef)
  const zoom = useFactoryStore(state => state.zoom)
  const gridSize = fitSize * zoom / 100

  return (
    <Box component="section" className="factory-land factory-panel" aria-labelledby="factory-land-title" sx={styles.land}>
      <LandHeading />
      <p className="factory-instructions">{text.instructions}</p>
      <LandToolbar scrollRef={scrollRef} />
      <Box className="factory-grid-scroll" ref={scrollRef} sx={styles.gridScroll}>
        <div className="factory-grid-stage" style={{ minWidth: gridSize, minHeight: gridSize }}>
          <FactoryGrid size={gridSize} />
        </div>
      </Box>
      <LandStatus />
    </Box>
  )
}
