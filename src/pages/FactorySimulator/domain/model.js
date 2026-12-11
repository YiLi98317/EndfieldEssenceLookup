import catalog from '../../../data/factory.json' with { type: 'json' }
import { recipesForMachine } from './recipes.js'

export const SIZE = 20
export const SCHEMA_VERSION = 2
export const STORAGE_KEY = 'factory-simulator-v2'
export const CONVEYOR_MACHINE_ID = 161
export const WAREHOUSE_PICKUP_MACHINE_ID = 170
export const machinesById = Object.fromEntries(catalog.machines.map(machine => [machine.id, machine]))
export const resourceIds = ['ore', 'water', 'gas']
export const directionVectors = {
  north: { x: 0, z: -1 },
  east: { x: 1, z: 0 },
  south: { x: 0, z: 1 },
  west: { x: -1, z: 0 },
}

export const emptyDraft = () => ({
  schemaVersion: SCHEMA_VERSION,
  instances: [],
  looseConveyorCells: [],
  connections: [],
  limits: { ore: 0, water: 0, gas: 0 },
  materialLimits: {},
})

export function serializeDraft(value) {
  return JSON.stringify(sanitizeDraft(value))
}

export function deserializeDraft(value) {
  try {
    return sanitizeDraft(typeof value === 'string' ? JSON.parse(value) : value)
  } catch {
    return emptyDraft()
  }
}

export const validCell = cell => Number.isInteger(Number(cell)) && String(Number(cell)) === String(cell) && Number(cell) >= 0 && Number(cell) < SIZE * SIZE
export const normalizeRotation = rotation => ((Number(rotation) || 0) % 360 + 360) % 360
export const isConveyor = machineId => Number(machineId) === CONVEYOR_MACHINE_ID

const TRANSPORT_BEHAVIORS = new Set(['splitter', 'merger', 'bridge'])

export function transportBehavior(machineId) {
  const behavior = machinesById[machineId]?.akedatabase?.behavior
  return TRANSPORT_BEHAVIORS.has(behavior) ? behavior : null
}

export const isTransportDevice = machineId => transportBehavior(machineId) !== null

// Splitters and mergers join every input to every output. A bridge keeps one
// straight channel per flow direction so crossing belts never mix.
function transportPortsLinked(behavior, input, output) {
  return behavior === 'bridge' ? Number(input.facing) === Number(output.facing) : true
}

export function transportOutputPortIds(machineId, inputPortId) {
  const behavior = transportBehavior(machineId)
  const ports = machinesById[machineId]?.akedatabase?.ports ?? []
  const input = ports.find(port => port.role === 'input' && portIdFor(port) === String(inputPortId))
  if (!behavior || !input) return []
  return ports.filter(port => port.role === 'output' && transportPortsLinked(behavior, input, port)).map(portIdFor)
}

export function transportInputPortIds(machineId, outputPortId) {
  const behavior = transportBehavior(machineId)
  const ports = machinesById[machineId]?.akedatabase?.ports ?? []
  const output = ports.find(port => port.role === 'output' && portIdFor(port) === String(outputPortId))
  if (!behavior || !output) return []
  return ports.filter(port => port.role === 'input' && transportPortsLinked(behavior, port, output)).map(portIdFor)
}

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

function directionForEdge(edge) {
  return {
    x0: 'west',
    xmax: 'east',
    z0: 'north',
    zmax: 'south',
  }[edge] ?? null
}

function rotateDirection(direction, rotation = 0) {
  const order = ['north', 'east', 'south', 'west']
  const index = order.indexOf(direction)
  return index < 0 ? null : order[(index + normalizeRotation(rotation) / 90) % order.length]
}

function adjacentCell(cell, direction) {
  const vector = directionVectors[direction]
  if (!vector || !validCell(cell)) return null
  const row = Math.floor(Number(cell) / SIZE) + vector.z
  const column = Number(cell) % SIZE + vector.x
  return row >= 0 && row < SIZE && column >= 0 && column < SIZE ? row * SIZE + column : null
}

export function portIdFor(port) {
  return `${port?.role ?? 'port'}-${port?.index ?? 0}`
}

function sourcePortFootprint(instance) {
  const machine = machinesById[instance?.machineId]
  return machine?.akedatabase?.footprint ?? {
    width: footprintFor(instance?.machineId).width,
    depth: footprintFor(instance?.machineId).height,
  }
}

// Return ports in world space. `cell` is the occupied machine cell containing
// the port; `outwardCells` are the belt cells immediately outside its boundary.
// A corner port can legally face either of its two listed boundary edges.
export function worldPortsForInstance(instance) {
  if (!instance || !machinesById[instance.machineId]) return []
  const machine = machinesById[instance.machineId]
  const sourceFootprint = sourcePortFootprint(instance)
  const oriented = orientedFootprintFor(instance.machineId, instance.rotation)
  const anchor = Number(instance.anchor)
  const anchorRow = Math.floor(anchor / SIZE)
  const anchorColumn = anchor % SIZE
  return (machine.akedatabase?.ports ?? []).map(port => {
    const position = rotatePortPosition(port, sourceFootprint, instance.rotation)
    if (!position || position.x < 0 || position.z < 0 || position.x >= oriented.width || position.z >= oriented.height) return null
    const cell = (anchorRow + position.z) * SIZE + anchorColumn + position.x
    const outwardCells = [...new Set((port.edges ?? [])
      .map(directionForEdge)
      .filter(Boolean)
      .map(direction => rotateDirection(direction, instance.rotation))
      .map(direction => ({ direction, cell: adjacentCell(cell, direction) }))
      .filter(item => item.cell !== null)
      .map(item => item.cell))]
    return {
      ...port,
      id: portIdFor(port),
      cell,
      position,
      outwardCells,
      outwardDirections: [...new Set((port.edges ?? []).map(directionForEdge).filter(Boolean).map(direction => rotateDirection(direction, instance.rotation)))],
    }
  }).filter(Boolean)
}

// A 1x1 transport device has one port per side and role, so the belt cell a
// route arrives from or leaves into identifies the port.
export function portFacingCell(instance, role, cell) {
  return worldPortsForInstance(instance).find(port => port.role === role && port.outwardCells.includes(Number(cell))) ?? null
}

function endpointPort(draft, endpoint, expectedRole) {
  const instance = instanceById(draft?.instances, endpoint?.instanceId)
  if (!instance) return null
  const ports = worldPortsForInstance(instance)
  const exact = ports.find(port => port.id === String(endpoint?.portId))
  const rolePorts = ports.filter(port => !expectedRole || port.role === expectedRole || port.role === 'bidirectional')
  return exact ?? rolePorts.find(port => String(port.index) === String(endpoint?.portId))
    ?? null
}

function routeError(code, detail = null) {
  return { code, detail }
}

function endpointMatches(connectionEndpoint, endpoint) {
  return connectionEndpoint?.instanceId === endpoint?.instanceId && String(connectionEndpoint?.portId) === String(endpoint?.portId)
}

export function validateConnection(draft, from, to, path, { ignoreConnectionId = null } = {}) {
  const errors = []
  const normalizedPath = Array.isArray(path) ? path.map(Number) : []
  const fromPort = endpointPort(draft, from, 'output')
  const toPort = endpointPort(draft, to, 'input')

  if (!fromPort) errors.push(routeError('invalid-source-port'))
  if (!toPort) errors.push(routeError('invalid-target-port'))
  if (from?.instanceId && from?.instanceId === to?.instanceId) errors.push(routeError('same-machine'))
  if (fromPort && toPort && fromPort.medium !== toPort.medium) errors.push(routeError('incompatible-medium', `${fromPort.medium}:${toPort.medium}`))
  if ((fromPort?.medium ?? toPort?.medium) !== 'belt') errors.push(routeError('unsupported-medium', fromPort?.medium ?? toPort?.medium))
  if (fromPort && fromPort.role !== 'output' && fromPort.role !== 'bidirectional') errors.push(routeError('backward-source'))
  if (toPort && toPort.role !== 'input' && toPort.role !== 'bidirectional') errors.push(routeError('backward-target'))

  if (!normalizedPath.length) errors.push(routeError('missing-path'))
  if (normalizedPath.some(cell => !validCell(cell))) errors.push(routeError('invalid-path-cell'))
  if (new Set(normalizedPath).size !== normalizedPath.length) errors.push(routeError('path-repeats-cell'))

  for (let index = 1; index < normalizedPath.length; index++) {
    const previous = normalizedPath[index - 1]
    const current = normalizedPath[index]
    const rowDelta = Math.abs(Math.floor(previous / SIZE) - Math.floor(current / SIZE))
    const columnDelta = Math.abs((previous % SIZE) - (current % SIZE))
    if (rowDelta + columnDelta !== 1) {
      errors.push(routeError('path-not-adjacent', { index: index - 1, nextIndex: index }))
      break
    }
  }
  if (fromPort && normalizedPath.length && !fromPort.outwardCells.includes(normalizedPath[0])) errors.push(routeError('source-facing'))
  if (toPort && normalizedPath.length && !toPort.outwardCells.includes(normalizedPath.at(-1))) errors.push(routeError('target-facing'))

  const machineCells = machineOccupiedCells(draft?.instances)
  if (normalizedPath.some(cell => machineCells.has(cell))) errors.push(routeError('path-crosses-machine'))
  const otherConnections = (draft?.connections ?? []).filter(connection => connection.id !== ignoreConnectionId)
  const usedRouteCells = routeCells(otherConnections)
  if (normalizedPath.some(cell => usedRouteCells.has(cell))) errors.push(routeError('path-overlaps-route'))
  if (from && otherConnections.some(connection => endpointMatches(connection.from, from))) errors.push(routeError('source-in-use'))
  if (to && otherConnections.some(connection => endpointMatches(connection.to, to))) errors.push(routeError('target-in-use'))

  return { valid: errors.length === 0, errors, path: normalizedPath, fromPort, toPort }
}

export function connectionErrorCode(validation) {
  return validation?.errors?.[0]?.code ?? null
}

export function addConnection(draft, from, to, path, { id = null } = {}) {
  const validation = validateConnection(draft, from, to, path)
  if (!validation.valid) return null
  const usedIds = new Set((draft.connections ?? []).map(connection => connection.id))
  let connectionId = id || 'route-1'
  let index = 1
  while (usedIds.has(connectionId)) connectionId = `route-${++index}`
  return {
    ...draft,
    looseConveyorCells: (draft.looseConveyorCells ?? []).filter(cell => !validation.path.includes(Number(cell))),
    connections: [...(draft.connections ?? []), {
      id: connectionId,
      from: { instanceId: from.instanceId, portId: String(from.portId) },
      to: { instanceId: to.instanceId, portId: String(to.portId) },
      path: validation.path,
    }],
  }
}

export function removeConnection(draft, connectionId) {
  const removed = (draft.connections ?? []).find(connection => connection.id === connectionId)
  if (!removed) return draft
  const occupied = machineOccupiedCells(draft.instances)
  return {
    ...draft,
    connections: draft.connections.filter(connection => connection.id !== connectionId),
    looseConveyorCells: [...new Set([...(draft.looseConveyorCells ?? []), ...(removed.path ?? [])])].filter(cell => !occupied.has(cell)),
  }
}

export function connectionAtCell(connections, cell) {
  return (connections ?? []).find(connection => (connection.path ?? []).includes(Number(cell))) ?? null
}

export function connectionIdsInArea(connections, cells) {
  const wanted = new Set(cells)
  return (connections ?? []).filter(connection => (connection.path ?? []).some(cell => wanted.has(Number(cell)))).map(connection => connection.id)
}

export function routeDirectionAt(connections, cell) {
  const connection = connectionAtCell(connections, cell)
  if (!connection) return null
  const index = connection.path.indexOf(Number(cell))
  const previous = connection.path[index - 1]
  const next = connection.path[index + 1]
  const from = next === undefined ? previous : Number(cell)
  const to = next === undefined ? Number(cell) : next
  const vector = typeof from === 'number' && typeof to === 'number'
    ? { x: (to % SIZE) - (from % SIZE), z: Math.floor(to / SIZE) - Math.floor(from / SIZE) }
    : null
  return { connectionId: connection.id, index, from, to, vector }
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

function validRecipeForMachine(machineId, recipeId) {
  if (recipeId === null || recipeId === undefined || recipeId === '') return null
  return recipesForMachine(machinesById[machineId]).some(recipe => recipe.recipeId === recipeId) ? recipeId : null
}

function cleanConnections(connections, instances, occupied) {
  return (connections ?? []).reduce((result, connection, index) => {
    if (!connection || typeof connection !== 'object') return result
    const from = connection.from
    const to = connection.to
    const path = Array.isArray(connection.path)
      ? connection.path.filter(validCell).map(Number)
      : []
    if (!from?.instanceId || !to?.instanceId || !path.length) return result
    if (path.some(cell => occupied.has(cell))) return result
    let id = typeof connection.id === 'string' && connection.id ? connection.id : `route-${index + 1}`
    while (result.some(existing => existing.id === id)) id = `route-${index + result.length + 1}`
    const validation = validateConnection({ instances, connections: result }, from, to, path)
    if (!validation.valid) return result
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
      recipeId: validRecipeForMachine(Number(raw?.machineId), raw?.recipeId),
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
  if (value.materialLimits && typeof value.materialLimits === 'object') {
    for (const [itemId, rawLimit] of Object.entries(value.materialLimits)) {
      if (!itemId || (rawLimit !== null && (!Number.isFinite(Number(rawLimit)) || Number(rawLimit) < 0))) continue
      draft.materialLimits[itemId] = rawLimit === null ? null : Number(rawLimit)
    }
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
