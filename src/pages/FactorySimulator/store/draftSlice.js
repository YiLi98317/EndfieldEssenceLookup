import { emptyDraft, instanceById, isConveyor, placeConveyor, placeInstance, removeConnection, removeInstances, removeLooseConveyors, rotateInstance } from '../domain/model.js'
import { factoryItemById, recipeById } from '../domain/recipes.js'
import { selectAreaSelection, selectMachineRecipes, selectSelectedMachine } from './selectors.js'

function updateInstance(draft, instanceId, update) {
  return {
    ...draft,
    instances: draft.instances.map(instance => instance.id === instanceId ? update(instance) : instance),
  }
}

export const createDraftSlice = (set, get) => ({
  draft: emptyDraft(),

  setMaterialLimit: (itemId, value) => set(state => ({
    draft: { ...state.draft, materialLimits: { ...state.draft.materialLimits, [itemId]: value } },
  })),

  place: (cell, item = get().selection) => {
    if (!item) return
    const { draft } = get()
    const next = isConveyor(item.machineId)
      ? placeConveyor(draft, cell, item.source ?? null)
      : placeInstance(draft, item.machineId, cell, { instanceId: item.instanceId ?? null, rotation: item.rotation ?? 0 })
    if (!next) {
      set({ message: 'blocked' })
      return
    }
    const message = item.source == null && item.instanceId == null ? 'placed' : 'moved'
    const selection = isConveyor(item.machineId)
      ? { machineId: item.machineId, source: cell, conveyorCell: cell }
      : {
        machineId: item.machineId,
        instanceId: item.instanceId ?? next.instances.find(instance => instance.machineId === Number(item.machineId) && instance.anchor === Number(cell))?.id,
        source: cell,
        rotation: item.rotation ?? 0,
      }
    set({ draft: next, message, selection, area: null, areaMode: false })
  },

  rotateSelected: () => {
    const { selection, draft } = get()
    if (!selection || isConveyor(selection.machineId)) return
    if (!selection.instanceId) {
      set({ selection: { ...selection, rotation: ((selection.rotation ?? 0) + 90) % 360 } })
      return
    }
    const next = rotateInstance(draft, selection.instanceId)
    if (!next) {
      set({ message: 'blocked' })
      return
    }
    const { rotation } = instanceById(next.instances, selection.instanceId)
    set({ draft: next, selection: { ...selection, rotation }, message: 'rotated' })
  },

  removeSelected: () => {
    const state = get()
    const { area, selection } = state
    if (!area && selection?.source == null && selection?.instanceId == null) return
    let next = state.draft
    if (area) {
      const { routeIds, instanceIds, cells } = selectAreaSelection(state)
      routeIds.forEach(connectionId => { next = removeConnection(next, connectionId) })
      next = removeInstances(next, instanceIds)
      next = removeLooseConveyors(next, cells)
    } else if (selection.connectionId) {
      next = removeConnection(next, selection.connectionId)
    } else if (selection.instanceId) {
      next = removeInstances(next, [selection.instanceId])
    } else if (selection.conveyorCell != null) {
      next = removeLooseConveyors(next, [selection.conveyorCell])
    }
    const message = area
      ? 'areaRemoved'
      : selection.connectionId ? 'routeRemoved' : isConveyor(selection.machineId) ? 'conveyorRemoved' : 'removed'
    set({ draft: next, selection: null, area: null, message })
  },

  assignRecipe: recipeId => {
    const state = get()
    const instanceId = state.selection?.instanceId
    const compatible = selectMachineRecipes(selectSelectedMachine(state)).some(recipe => recipe.recipeId === recipeId)
    if (!instanceId || !recipeById[recipeId] || !compatible) {
      set({ message: 'selectMachineForRecipe' })
      return
    }
    set({ draft: updateInstance(state.draft, instanceId, instance => ({ ...instance, recipeId })), message: 'recipeAssigned' })
  },

  configureWarehouse: (instanceId, itemId, rateValue) => {
    const rate = Number(rateValue)
    if (!instanceId || !factoryItemById[itemId] || !Number.isFinite(rate) || rate < 0) {
      set({ message: 'invalidWarehouseConfig' })
      return false
    }
    set(state => ({
      draft: updateInstance(state.draft, instanceId, instance => ({
        ...instance,
        config: { ...instance.config, outputItemId: itemId, outputRatePerMinute: rate },
      })),
      warehousePicker: { ...state.warehousePicker, open: false },
      message: 'warehouseConfigured',
    }))
    return true
  },

  clearLayout: () => set(state => ({
    draft: { ...emptyDraft(), limits: state.draft.limits },
    selection: null,
    area: null,
    confirmClear: false,
    message: 'cleared',
  })),
})
