import { SIZE, machinesById, footprintCells, orientedFootprintFor, cellsInArea, instanceIdsInArea, connectionIdsInArea, instanceById, isConveyor } from '../domain/model.js'
import { recipesForMachine } from '../domain/recipes.js'
import { analyzeThroughput } from '../domain/throughput.js'

const EMPTY = Object.freeze([])

function memoizeByDraft(compute) {
  const cache = new WeakMap()
  return draft => {
    if (!cache.has(draft)) cache.set(draft, compute(draft))
    return cache.get(draft)
  }
}

function routeVector(path, index) {
  const cell = Number(path[index])
  const previous = path[index - 1]
  const next = path[index + 1]
  const from = next === undefined ? previous : cell
  const to = next === undefined ? cell : next
  if (typeof from !== 'number' || typeof to !== 'number') return null
  return { x: (to % SIZE) - (from % SIZE), z: Math.floor(to / SIZE) - Math.floor(from / SIZE) }
}

// One pass over the draft so the grid can look up each cell in O(1).
export const selectCellIndex = memoizeByDraft(draft => {
  const cells = Array.from({ length: SIZE * SIZE }, () => ({ placement: null, conveyor: false, route: null }))
  let occupiedCount = 0
  const occupy = cell => {
    if (!cells[cell].placement && !cells[cell].conveyor) occupiedCount += 1
  }
  for (const instance of draft.instances) {
    const placement = { ...instance, machine: machinesById[instance.machineId] }
    for (const cell of footprintCells(instance.machineId, instance.anchor, instance.rotation)) {
      occupy(cell)
      cells[cell].placement = placement
    }
  }
  for (const cell of draft.looseConveyorCells) {
    occupy(cell)
    cells[cell].conveyor = true
  }
  for (const connection of draft.connections) {
    connection.path.forEach((cell, index) => {
      if (!cells[cell]) return
      occupy(cell)
      cells[cell].conveyor = true
      cells[cell].route = { connectionId: connection.id, vector: routeVector(connection.path, index) }
    })
  }
  return { cells, occupiedCount }
})

export const selectThroughput = memoizeByDraft(draft => analyzeThroughput(draft))

export const selectPlacedMachines = memoizeByDraft(draft => draft.instances.map(instance => ({
  ...instance,
  machine: machinesById[instance.machineId],
  footprint: orientedFootprintFor(instance.machineId, instance.rotation),
})))

const recipesByMachineId = new Map()

export function selectMachineRecipes(machine) {
  if (!machine) return EMPTY
  if (!recipesByMachineId.has(machine.id)) recipesByMachineId.set(machine.id, recipesForMachine(machine))
  return recipesByMachineId.get(machine.id)
}

let lastArea
let lastAreaDraft
let lastAreaSelection

export function selectAreaSelection(state) {
  if (state.area === lastArea && state.draft === lastAreaDraft) return lastAreaSelection
  const cells = cellsInArea(state.area?.start, state.area?.end)
  const instanceIds = instanceIdsInArea(state.draft.instances, cells)
  const conveyorCells = cells.filter(cell => state.draft.looseConveyorCells.includes(cell))
  const routeIds = connectionIdsInArea(state.draft.connections, cells)
  lastArea = state.area
  lastAreaDraft = state.draft
  lastAreaSelection = {
    cells,
    cellSet: new Set(cells),
    instanceIds,
    conveyorCells,
    routeIds,
    count: instanceIds.length + conveyorCells.length + routeIds.length,
  }
  return lastAreaSelection
}

let lastPreviewSelection
let lastPreviewHovered
let lastPreviewCells = new Set()

export function selectPreviewCells(state) {
  if (state.selection === lastPreviewSelection && state.hovered === lastPreviewHovered) return lastPreviewCells
  const { selection, hovered } = state
  lastPreviewSelection = selection
  lastPreviewHovered = hovered
  lastPreviewCells = hovered === null || !selection || isConveyor(selection.machineId)
    ? new Set()
    : new Set(footprintCells(selection.machineId, hovered, selection.rotation))
  return lastPreviewCells
}

export const selectSelectedMachine = state => machinesById[state.selection?.machineId] ?? null

export const selectSelectedInstance = state => (state.selection?.instanceId
  ? instanceById(state.draft.instances, state.selection.instanceId)
  : null)
