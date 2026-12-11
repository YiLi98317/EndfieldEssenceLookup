import { Button } from '@mui/material'
import { factoryActions } from '../../store/factoryStore'
import { useFactoryText } from '../../hooks/useFactoryText'

export default function RouteSelectionDetails() {
  const text = useFactoryText()
  const { removeSelected, deselect } = factoryActions()

  return (
    <>
      <p>{text.routeSelected}</p>
      <div className="factory-selection-actions">
        <Button size="small" color="error" onClick={removeSelected}>{text.removeRoute}</Button>
        <Button size="small" onClick={deselect}>{text.cancel}</Button>
      </div>
    </>
  )
}
