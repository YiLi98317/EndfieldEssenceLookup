import { memo } from 'react'
import { Box } from '@mui/material'
import { factoryActions } from '../../store/factoryStore'
import { useDragPlacement } from '../../hooks/useDragPlacement'
import { useFactoryText } from '../../hooks/useFactoryText'
import { formatFootprint } from '../../utils/display'
import MachineImage from '../shared/MachineImage'
import styles from './styles'

function MachineCard({ machine, selected }) {
  const text = useFactoryText()
  const dragging = useDragPlacement()
  const item = { kind: 'machine', machineId: machine.id, source: null, instanceId: null, rotation: 0 }

  return (
    <Box
      component="button"
      type="button"
      draggable={false}
      className={`factory-machine-card${selected ? ' selected' : ''}`}
      aria-pressed={selected}
      title={`${machine.name}\n${machine.description}`}
      sx={styles.machineCard}
      onClick={() => {
        if (!dragging.consumeClick()) factoryActions().selectMachine({ machineId: machine.id, source: null })
      }}
      onPointerDown={event => dragging.begin(event, item)}
      onPointerMove={dragging.move}
      onPointerUp={dragging.end}
      onPointerCancel={dragging.cancel}
    >
      <MachineImage machine={machine} />
      <span lang="zh-Hans">{machine.name}</span>
      <small>{formatFootprint(machine, text)}</small>
    </Box>
  )
}

export default memo(MachineCard)
