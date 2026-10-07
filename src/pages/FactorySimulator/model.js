import catalog from '../../data/factory.json' with { type: 'json' }

export const SIZE = 20
export const SCHEMA_VERSION = 2
export const STORAGE_KEY = 'factory-simulator-v2'
export const CONVEYOR_MACHINE_ID = 161
export const machinesById = Object.fromEntries(catalog.machines.map(machine => [machine.id, machine]))
export const resourceIds = ['ore', 'water', 'gas']

export const emptyDraft = () => ({
  schemaVersion: SCHEMA_VERSION,
  instances: [],
  looseConveyorCells: [],
  connections: [],
  limits: { ore: 0, water: 0, gas: 0 },
})

export const validCell = cell => Number.isInteger(Number(cell)) && String(Number(cell)) === String(cell) && Number(cell) >= 0 && Number(cell) < SIZE * SIZE
export const normalizeRotation = rotation => ((Number(rotation) || 0) % 360 + 360) % 360
export const isConveyor = machineId => Number(machineId) === CONVEYOR_MACHINE_ID

// Catalog footprints are stored in their unrotated orientation. A placed
// instance owns its rotation, so the occupied rectangle is derived from it.
export function footprintFor(machineId) {
  const footprint = machinesById[machineId]?.footprint
  return footprint?.width > 0 && footprint?.height > 0
    ? footprint
    : { width: 1, height: 1 }
}

export function orientedFootprintFor(machineId, rotation = 0) {
  const footprint = footprintFor(machineId)
  return [90, 270].includes(normalizeRotation(rotation))
    ? { width: footprint.height, height: footprint.width }
    : footprint
}

export function footprintCells(machineId, anchor, rotation = 0) {
  if (!validCell(anchor) || !Object.hasOwn(machinesById, machineId)) return []
  const { width, height } = orientedFootprintFor(machineId, rotation)
  const row = Math.floor(Number(anchor) / SIZE)
  const column = Number(anchor) % SIZE
  if (column + width > SIZE || row + height > SIZE) return []
  const cells = []
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) cells.push((row + y) * SIZE + column + x)
  }
  return cells
}

export function rotatePortPosition(port, footprint, rotation = 0) {
  const x = Number(port?.position?.x)
  const z = Number(port?.position?.z)
  const width = Number(footprint?.width)
  const depth = Number(footprint?.depth ?? footprint?.height)
  if (![x, z, width, depth].every(Number.isFinite)) return null
  switch (normalizeRotation(rotation)) {
    case 90: return { x: depth - 1 - z, z: x }
    case 180: return { x: width - 1 - x, z: depth - 1 - z }
    case 270: return { x: z, z: width - 1 - x }
    default: return { x, z }
  }
}

export function instanceById(instances, instanceId) {
  return (instances ?? []).find(instance => instance.id === instanceId) ?? null
}

export function machineAt(instances, cell) {
  if (!validCell(cell)) return null
  for (const instance of instances ?? []) {
    if (footprintCells(instance.machineId, instance.anchor, instance.rotation).includes(Number(cell))) {
      return { ...instance, machine: machinesById[instance.machineId] }
    }
  }
  return null
}

export function machineOccupiedCells(instances) {
  return new Set((instances ?? []).flatMap(instance => footprintCells(instance.machineId, instance.anchor, instance.rotation)))
}

export function routeCells(connections) {
  return new Set((connections ?? []).flatMap(connection => connection.path ?? []).filter(validCell).map(Number))
}

export function conveyorCells(draft) {
  return new Set([...(draft?.looseConveyorCells ?? []), ...routeCells(draft?.connections)])
}

export function occupiedCells(draft) {
  return new Set([...machineOccupiedCells(draft?.instances), ...conveyorCells(draft)])
}

export function instanceIdsInArea(instances, areaCells) {
  const wanted = new Set(areaCells)
  return (instances ?? [])
    .filter(instance => footprintCells(instance.machineId, instance.anchor, instance.rotation).some(cell => wanted.has(cell)))
    .map(instance => instance.id)
}

export function cellsInArea(start, end) {
  if (!validCell(start) || !validCell(end)) return []
  const top = Math.min(Math.floor(start / SIZE), Math.floor(end / SIZE))
  const bottom = Math.max(Math.floor(start / SIZE), Math.floor(end / SIZE))
  const left = Math.min(start % SIZE, end % SIZE)
  const right = Math.max(start % SIZE, end % SIZE)
  const cells = []
  for (let row = top; row <= bottom; row++) {
    for (let column = left; column <= right; column++) cells.push(row * SIZE + column)
  }
  return cells
}

function nextInstanceId(instances) {
  const used = new Set((instances ?? []).map(instance => instance.id))
  let index = 1
  while (used.has(`machine-${index}`)) index += 1
  return `machine-${index}`
}

function validInstance(instance) {
  return instance && typeof instance === 'object' &&
    typeof instance.id === 'string' && instance.id.length > 0 &&
    Object.hasOwn(machinesById, instance.machineId) &&
    !isConveyor(instance.machineId) && validCell(instance.anchor) &&
    footprintCells(instance.machineId, instance.anchor, instance.rotation).length > 0
}

function cleanConnections(connections, instances, occupied) {
  const instanceIds = new Set(instances.map(instance => instance.id))
  const usedRouteCells = new Set()
  return (connections ?? []).reduce((result, connection, index) => {
    if (!connection || typeof connection !== 'object') return result
    const from = connection.from
    const to = connection.to
    const path = Array.isArray(connection.path)
      ? [...new Set(connection.path.filter(validCell).map(Number))]
      : []
    if (!from?.instanceId || !to?.instanceId || !instanceIds.has(from.instanceId) || !instanceIds.has(to.instanceId) || !path.length) return result
    if (path.some(cell => occupied.has(cell) || usedRouteCells.has(cell))) return result
    const id = typeof connection.id === 'string' && connection.id ? connection.id : `route-${index + 1}`
    path.forEach(cell => usedRouteCells.add(cell))
    result.push({
      id,
      from: { instanceId: from.instanceId, portId: String(from.portId ?? '') },
      to: { instanceId: to.instanceId, portId: String(to.portId ?? '') },
      path,
    })
    return result
  }, [])
}

export function sanitizeDraft(value) {
  const draft = emptyDraft()
  if (!value || typeof value !== 'object') return draft

  const sourceInstances = Array.isArray(value.instances) ? value.instances : []
  const occupied = new Set()
  for (const [index, raw] of sourceInstances.entries()) {
    const instance = {
      id: String(raw?.id ?? `machine-${index + 1}`),
      machineId: Number(raw?.machineId),
      anchor: Number(raw?.anchor),
      rotation: normalizeRotation(raw?.rotation),
      recipeId: raw?.recipeId ?? null,
      config: raw?.config && typeof raw.config === 'object' ? raw.config : {},
    }
    const cells = footprintCells(instance.machineId, instance.anchor, instance.rotation)
    if (!validInstance(instance) || cells.some(cell => occupied.has(cell))) continue
    draft.instances.push(instance)
    cells.forEach(cell => occupied.add(cell))
  }

  const routes = cleanConnections(Array.isArray(value.connections) ? value.connections : [], draft.instances, occupied)
  const routed = routeCells(routes)
  const loose = Array.isArray(value.looseConveyorCells) ? value.looseConveyorCells : []
  draft.looseConveyorCells = [...new Set(loose.filter(validCell).map(Number))]
    .filter(cell => !occupied.has(cell) && !routed.has(cell))
  draft.connections = routes

  for (const id of resourceIds) {
    const limit = value.limits?.[id]
    if (Number.isSafeInteger(limit) && limit >= 0) draft.limits[id] = limit
  }
  return draft
}

function canOccupy(draft, cells, ignoredInstanceId = null, ignoredConveyorCell = null) {
  const machineCells = machineOccupiedCells((draft.instances ?? []).filter(instance => instance.id !== ignoredInstanceId))
  const belts = conveyorCells(draft)
  if (ignoredConveyorCell !== null) belts.delete(Number(ignoredConveyorCell))
  return cells.every(cell => !machineCells.has(cell) && !belts.has(cell))
}

function detachConnections(draft, instanceId) {
  const affected = (draft.connections ?? []).filter(connection => connection.from?.instanceId === instanceId || connection.to?.instanceId === instanceId)
  if (!affected.length) return draft
  return {
    ...draft,
    connections: draft.connections.filter(connection => connection.from?.instanceId !== instanceId && connection.to?.instanceId !== instanceId),
    looseConveyorCells: [...new Set([...(draft.looseConveyorCells ?? []), ...affected.flatMap(connection => connection.path ?? [])])],
  }
}

export function placeInstance(draft, machineId, destination, { instanceId = null, rotation = 0 } = {}) {
  const normalizedRotation = normalizeRotation(rotation)
  const cells = footprintCells(machineId, destination, normalizedRotation)
  const detachedDraft = instanceId ? detachConnections(draft, instanceId) : draft
  if (isConveyor(machineId) || !cells.length || !canOccupy(detachedDraft, cells, instanceId)) return null
  const existing = instanceIdByDraft(detachedDraft, instanceId)
  const id = instanceId ?? nextInstanceId(detachedDraft.instances)
  const instance = { id, machineId: Number(machineId), anchor: Number(destination), rotation: normalizedRotation, recipeId: existing?.recipeId ?? null, config: existing?.config ?? {} }
  const instances = [...detachedDraft.instances.filter(item => item.id !== instanceId), instance]
  return { ...detachedDraft, instances }
}

function instanceIdByDraft(draft, instanceId) {
  return instanceId ? instanceById(draft.instances, instanceId) : null
}

export function rotateInstance(draft, instanceId) {
  const instance = instanceById(draft.instances, instanceId)
  if (!instance) return null
  const rotation = normalizeRotation(instance.rotation + 90)
  const cells = footprintCells(instance.machineId, instance.anchor, rotation)
  const detachedDraft = detachConnections(draft, instanceId)
  if (!cells.length || !canOccupy(detachedDraft, cells, instanceId)) return null
  return {
    ...detachedDraft,
    instances: detachedDraft.instances.map(item => item.id === instanceId ? { ...item, rotation } : item),
  }
}

export function placeConveyor(draft, destination, source = null) {
  if (!validCell(destination)) return null
  const occupied = occupiedCells(draft)
  if (source !== null) occupied.delete(Number(source))
  if (occupied.has(Number(destination))) return null
  const looseConveyorCells = [...new Set([...(draft.looseConveyorCells ?? []).filter(cell => cell !== Number(source)), Number(destination)])]
  return { ...draft, looseConveyorCells }
}

export function removeInstances(draft, instanceIds) {
  const ids = new Set(instanceIds)
  const removedConnections = (draft.connections ?? []).filter(connection => ids.has(connection.from?.instanceId) || ids.has(connection.to?.instanceId))
  const recoveredBelts = removedConnections.flatMap(connection => connection.path ?? [])
  const instances = draft.instances.filter(instance => !ids.has(instance.id))
  const occupied = machineOccupiedCells(instances)
  const looseConveyorCells = [...new Set([...(draft.looseConveyorCells ?? []), ...recoveredBelts])]
    .filter(cell => !occupied.has(cell) && validCell(cell))
  return {
    ...draft,
    instances,
    looseConveyorCells,
    connections: (draft.connections ?? []).filter(connection => !ids.has(connection.from?.instanceId) && !ids.has(connection.to?.instanceId)),
  }
}

export function removeLooseConveyors(draft, cells) {
  const removed = new Set(cells)
  return { ...draft, looseConveyorCells: (draft.looseConveyorCells ?? []).filter(cell => !removed.has(cell)) }
}
