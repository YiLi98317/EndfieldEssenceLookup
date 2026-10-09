import { Button } from '@mui/material'
import { factoryActions, useFactoryStore } from '../../store/factoryStore'
import { useFactoryText } from '../../hooks/useFactoryText'

export default function RouteDraftDetails() {
  const text = useFactoryText()
  const cellCount = useFactoryStore(state => state.routeDraft?.path.length ?? 0)

  return (
    <>
      <p>{text.routeEditing} {cellCount} {text.routeCells}</p>
      <div className="factory-route-draft-note">{text.routeEditingHint}</div>
      <div className="factory-selection-actions">
        <Button size="small" onClick={() => factoryActions().cancelRoute()}>{text.cancelRoute}</Button>
      </div>
    </>
  )
}
