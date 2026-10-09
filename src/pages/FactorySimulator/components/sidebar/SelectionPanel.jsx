import { Box } from '@mui/material'
import { useShallow } from 'zustand/react/shallow'
import { useFactoryStore } from '../../store/factoryStore'
import { selectSelectedMachine } from '../../store/selectors'
import { useFactoryText } from '../../hooks/useFactoryText'
import AreaSelectionDetails from './AreaSelectionDetails'
import MachineSelectionDetails from './MachineSelectionDetails'
import RouteDraftDetails from './RouteDraftDetails'
import RouteSelectionDetails from './RouteSelectionDetails'
import styles from './styles'

function SelectionDetails() {
  const text = useFactoryText()
  const { routeDrafting, hasArea, routeSelected, machine } = useFactoryStore(useShallow(state => ({
    routeDrafting: Boolean(state.routeDraft),
    hasArea: Boolean(state.area),
    routeSelected: Boolean(state.selection?.connectionId),
    machine: selectSelectedMachine(state),
  })))

  if (routeDrafting) return <RouteDraftDetails />
  if (hasArea) return <AreaSelectionDetails />
  if (routeSelected) return <RouteSelectionDetails />
  if (machine) return <MachineSelectionDetails machine={machine} />
  return <p>{text.selectHint}</p>
}

export default function SelectionPanel() {
  const text = useFactoryText()
  return (
    <Box
      component="section"
      className="factory-panel factory-selection"
      aria-labelledby="factory-selected-title"
      sx={styles.selectionPanel}
    >
      <h3 id="factory-selected-title">{text.selected}</h3>
      <SelectionDetails />
    </Box>
  )
}
