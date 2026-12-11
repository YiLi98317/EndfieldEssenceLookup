import { Button } from '@mui/material'
import { factoryActions, useFactoryStore } from '../../store/factoryStore'
import { selectAreaSelection } from '../../store/selectors'
import { useFactoryText } from '../../hooks/useFactoryText'

export default function AreaSelectionDetails() {
  const text = useFactoryText()
  const { cells, instanceIds, conveyorCells, routeIds, count } = useFactoryStore(selectAreaSelection)
  const { removeSelected, deselect } = factoryActions()

  return (
    <>
      <p>
        {cells.length} {text.selectedCells}
        {' · '}{instanceIds.length} {text.selectedMachines}
        {' · '}{conveyorCells.length} {text.selectedConveyors}
        {routeIds.length ? ` · ${routeIds.length} ${text.selectedRoutes}` : ''}
      </p>
      <div className="factory-selection-actions">
        <Button size="small" color="error" disabled={!count} onClick={removeSelected}>{text.removeArea}</Button>
        <Button size="small" onClick={deselect}>{text.cancel}</Button>
      </div>
    </>
  )
}
