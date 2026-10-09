import { WAREHOUSE_PICKUP_MACHINE_ID, instanceById, worldPortsForInstance } from './model.js'
import { itemIdForRecipePort } from './recipes.js'

export function itemIdForPort(draft, instance, port) {
  if (port?.role === 'output') {
    if (Number(instance?.machineId) === WAREHOUSE_PICKUP_MACHINE_ID) return instance.config?.outputItemId ?? null
    return itemIdForRecipePort(instance, port)
  }
  if (port?.role !== 'input') return null

  const connection = (draft.connections ?? []).find(route =>
    route.to?.instanceId === instance.id && String(route.to?.portId) === String(port.id),
  )
  if (connection) {
    const source = instanceById(draft.instances, connection.from?.instanceId)
    if (source) {
      if (Number(source.machineId) === WAREHOUSE_PICKUP_MACHINE_ID) return source.config?.outputItemId ?? null
      const sourcePort = worldPortsForInstance(source).find(candidate => String(candidate.id) === String(connection.from?.portId))
      const sourceItemId = itemIdForRecipePort(source, sourcePort)
      if (sourceItemId) return sourceItemId
    }
  }
  return null
}
