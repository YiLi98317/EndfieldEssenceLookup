import { Box, Button } from '@mui/material'
import { useShallow } from 'zustand/react/shallow'
import { MAX_ZOOM, MIN_ZOOM } from '../../store/catalogSlice'
import { factoryActions, useFactoryStore } from '../../store/factoryStore'
import { selectAreaSelection } from '../../store/selectors'
import { useFactoryText } from '../../hooks/useFactoryText'
import styles from './styles'

function PortLegend() {
  const text = useFactoryText()
  return (
    <div className="factory-port-legend" aria-label={text.portLegend}>
      <span className="factory-port-key input belt">I</span>{text.inputPort}
      <span className="factory-port-key output belt">O</span>{text.outputPort}
      <span className="factory-port-key input pipe">I</span>{text.pipePort}
      <span className="factory-port-key output pipe">O</span>{text.pipeOutputPort}
    </div>
  )
}

function ZoomControls({ scrollRef }) {
  const text = useFactoryText()
  const zoom = useFactoryStore(state => state.zoom)
  const { zoomIn, zoomOut, resetZoom } = factoryActions()

  return (
    <div className="factory-zoom-controls" role="group" aria-label={text.zoom}>
      <Button size="small" aria-label={text.zoomOut} disabled={zoom <= MIN_ZOOM} onClick={zoomOut}>−</Button>
      <span aria-live="polite">{zoom}%</span>
      <Button size="small" aria-label={text.zoomIn} disabled={zoom >= MAX_ZOOM} onClick={zoomIn}>+</Button>
      <Button
        size="small"
        onClick={() => {
          resetZoom()
          scrollRef.current.scrollTo(0, 0)
        }}
      >
        {text.fitGrid}
      </Button>
    </div>
  )
}

export default function LandToolbar({ scrollRef }) {
  const text = useFactoryText()
  const { areaMode, count } = useFactoryStore(useShallow(state => ({
    areaMode: state.areaMode,
    count: selectAreaSelection(state).count,
  })))
  const { toggleAreaMode, removeSelected } = factoryActions()

  return (
    <Box className="factory-grid-toolbar" sx={styles.toolbar}>
      <Button size="small" variant={areaMode ? 'contained' : 'outlined'} aria-pressed={areaMode} onClick={toggleAreaMode}>
        {text.selectArea}
      </Button>
      <Button size="small" color="error" disabled={!count} onClick={removeSelected}>
        {text.removeArea}{count ? ` (${count})` : ''}
      </Button>
      <PortLegend />
      <ZoomControls scrollRef={scrollRef} />
    </Box>
  )
}
