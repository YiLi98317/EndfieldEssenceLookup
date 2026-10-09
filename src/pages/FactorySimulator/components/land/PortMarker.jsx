import { portIdFor } from '../../domain/model'
import { itemIdForPort } from '../../domain/portItems'
import { factoryItemById } from '../../domain/recipes'
import { factoryActions, useFactoryStore } from '../../store/factoryStore'
import { useFactoryText } from '../../hooks/useFactoryText'
import ItemImage from '../shared/ItemImage'

function isPortConnected(connections, instanceId, portId) {
  return connections.some(connection =>
    (connection.from?.instanceId === instanceId && String(connection.from?.portId) === portId) ||
    (connection.to?.instanceId === instanceId && String(connection.to?.portId) === portId),
  )
}

export default function PortMarker({ placed, port, left, top }) {
  const text = useFactoryText()
  const { id, machineId, anchor, rotation, recipeId, config } = placed
  const portId = portIdFor(port)
  const draft = useFactoryStore(state => state.draft)
  const routeSource = useFactoryStore(state => state.routeDraft?.from?.instanceId === id && state.routeDraft.from.portId === portId)
  const connected = isPortConnected(draft.connections, id, portId)
  const itemId = port.medium === 'belt'
    ? itemIdForPort(draft, { id, machineId, recipeId, config }, { ...port, id: portId })
    : null
  const item = itemId ? factoryItemById[itemId] : null
  const className = [
    'factory-port-marker',
    port.role,
    port.medium,
    item && 'item-port',
    connected ? 'connected' : 'disconnected',
    routeSource && 'route-source',
  ].filter(Boolean).join(' ')
  const title = [
    port.role,
    port.medium,
    connected ? text.connected : text.disconnected,
    item?.name,
    port.edges?.length ? port.edges.join('/') : null,
  ].filter(Boolean).join(' · ')

  return (
    <button
      type="button"
      className={className}
      style={{ left: `${left}%`, top: `${top}%` }}
      title={title}
      onPointerDown={event => event.stopPropagation()}
      onClick={event => {
        event.stopPropagation()
        factoryActions().clickPort({ id, machineId, anchor, rotation }, port)
      }}
    >
      {item ? <ItemImage item={item} /> : port.role === 'input' ? 'I' : 'O'}
    </button>
  )
}
