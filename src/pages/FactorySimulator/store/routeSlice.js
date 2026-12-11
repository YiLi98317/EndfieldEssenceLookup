import { SIZE, addConnection, instanceById, isTransportDevice, portFacingCell, portIdFor, validateConnection, worldPortsForInstance, connectionErrorCode } from '../domain/model.js'
import { selectCellIndex } from './selectors.js'

const routeError = code => `routeErrors.${code}`

function finishRoute(set, get, instance, port) {
  const { routeDraft, draft } = get()
  const endpoint = { instanceId: instance.id, portId: portIdFor(port) }
  const validation = validateConnection(draft, routeDraft.from, endpoint, routeDraft.path)
  if (!validation.valid) {
    set({ message: routeError(connectionErrorCode(validation)) })
    return
  }
  set({ draft: addConnection(draft, routeDraft.from, endpoint, routeDraft.path), routeDraft: null, message: 'routeConnected' })
}

export const createRouteSlice = (set, get) => ({
  routeDraft: null,

  cancelRoute: () => set({ routeDraft: null, message: null }),

  clickPort: (instance, port) => {
    const { routeDraft } = get()
    const endpoint = { instanceId: instance.id, portId: portIdFor(port) }
    if (!routeDraft) {
      if (port.role !== 'output') {
        set({ message: routeError('backwardSource') })
        return
      }
      set({
        routeDraft: { from: endpoint, path: [] },
        selection: { machineId: instance.machineId, instanceId: instance.id, source: instance.anchor, rotation: instance.rotation },
        area: null,
        areaMode: false,
        message: 'routeStart',
      })
      return
    }
    if (port.role !== 'input') {
      set({ message: routeError('backwardTarget') })
      return
    }
    const lastCell = routeDraft.path.at(-1)
    const facingPort = isTransportDevice(instance.machineId) && lastCell !== undefined
      ? portFacingCell(instance, 'input', lastCell)
      : null
    finishRoute(set, get, instance, facingPort ?? port)
  },

  extendRoute: cell => {
    const { routeDraft, draft } = get()
    if (!routeDraft || !Number.isInteger(cell)) return
    const source = instanceById(draft.instances, routeDraft.from.instanceId)
    const sourcePort = worldPortsForInstance(source).find(port => port.id === routeDraft.from.portId)
    if (!sourcePort) {
      set({ message: routeError('invalidSource') })
      return
    }
    const { placement, route } = selectCellIndex(draft).cells[cell]
    const previous = routeDraft.path.at(-1)
    if (placement && previous !== undefined && isTransportDevice(placement.machineId)) {
      const target = instanceById(draft.instances, placement.id)
      const port = portFacingCell(target, 'input', previous)
      if (port) {
        finishRoute(set, get, target, port)
        return
      }
    }
    if (placement || route) {
      set({ message: routeError('blocked') })
      return
    }
    if (previous === undefined) {
      if (!sourcePort.outwardCells.includes(cell)) {
        set({ message: routeError('sourceFacing') })
        return
      }
    } else {
      const rowDelta = Math.abs(Math.floor(previous / SIZE) - Math.floor(cell / SIZE))
      const columnDelta = Math.abs((previous % SIZE) - (cell % SIZE))
      if (rowDelta + columnDelta !== 1) {
        set({ message: routeError('adjacent') })
        return
      }
    }
    set({ routeDraft: { ...routeDraft, path: [...routeDraft.path, cell] }, message: 'routeCellAdded' })
  },
})
