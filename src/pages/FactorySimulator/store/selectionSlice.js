import { CONVEYOR_MACHINE_ID, WAREHOUSE_PICKUP_MACHINE_ID } from '../domain/model.js'
import { selectCellIndex } from './selectors.js'

export const createSelectionSlice = (set, get) => ({
  selection: null,
  area: null,
  areaMode: false,
  hovered: null,

  selectMachine: selection => set({ selection, area: null, areaMode: false }),
  deselect: () => set({ selection: null, area: null }),
  toggleAreaMode: () => set(state => ({ areaMode: !state.areaMode, selection: null, area: null })),
  selectArea: (start, end = start) => set({ selection: null, area: { start, end } }),

  clickCell: cell => {
    const state = get()
    if (state.routeDraft) {
      state.extendRoute(cell)
      return
    }
    if (state.areaMode) {
      state.selectArea(cell)
      return
    }
    const { placement, conveyor, route } = selectCellIndex(state.draft).cells[cell]
    if (placement) {
      state.selectMachine({ machineId: placement.machineId, instanceId: placement.id, source: placement.anchor, rotation: placement.rotation })
      if (placement.machineId === WAREHOUSE_PICKUP_MACHINE_ID) state.openWarehousePicker(placement.id)
    } else if (conveyor) {
      state.selectMachine(route
        ? { kind: 'route', connectionId: route.connectionId, source: cell }
        : { machineId: CONVEYOR_MACHINE_ID, source: cell, conveyorCell: cell })
    } else if (state.selection) {
      state.place(cell)
    } else {
      state.selectArea(cell)
    }
  },

  // What a pointer press on a grid cell starts dragging, if anything.
  dragItemForCell: cell => {
    const state = get()
    if (state.routeDraft) return null
    const { placement, conveyor, route } = selectCellIndex(state.draft).cells[cell]
    if (state.areaMode || (!placement && !conveyor)) return { kind: 'area', start: cell }
    if (placement) return { kind: 'machine', machineId: placement.machineId, source: placement.anchor, instanceId: placement.id, rotation: placement.rotation }
    if (!route) return { kind: 'machine', machineId: CONVEYOR_MACHINE_ID, source: cell, instanceId: null, rotation: 0 }
    return null
  },

  beginDrag: item => {
    if (item.kind !== 'area') {
      set({ area: null, areaMode: false })
    } else if (get().areaMode) {
      set({ selection: null, area: { start: item.start, end: item.start } })
    }
  },

  dragTo: (item, cell) => {
    if (item.kind === 'area') {
      set(cell === null ? { selection: null } : { selection: null, area: { start: item.start, end: cell } })
      return
    }
    set({
      selection: { machineId: item.machineId, source: item.source, instanceId: item.instanceId, rotation: item.rotation },
      hovered: cell,
    })
  },

  endDrag: (item, cell) => {
    if (cell !== null) {
      if (item.kind === 'area') set({ area: { start: item.start, end: cell } })
      else get().place(cell, item)
    }
    set({ hovered: null })
  },

  cancelDrag: () => set({ hovered: null }),

  escape: () => set({ hovered: null, routeDraft: null, message: null, selection: null, area: null }),

  resetSession: () => set({
    selection: null,
    area: null,
    areaMode: false,
    hovered: null,
    routeDraft: null,
    message: null,
    warehousePicker: { instanceId: null, open: false, session: 0 },
    confirmClear: false,
  }),
})
