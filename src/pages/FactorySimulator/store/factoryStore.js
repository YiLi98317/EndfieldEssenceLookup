import { createStore } from 'zustand/vanilla'
import { useStore } from 'zustand'
import { createCatalogSlice } from './catalogSlice.js'
import { createDraftSlice } from './draftSlice.js'
import { createRouteSlice } from './routeSlice.js'
import { createSelectionSlice } from './selectionSlice.js'
import { createStatusSlice } from './statusSlice.js'

export function createFactoryStore(initialState = {}) {
  return createStore((set, get) => ({
    ...createDraftSlice(set, get),
    ...createSelectionSlice(set, get),
    ...createRouteSlice(set, get),
    ...createCatalogSlice(set, get),
    ...createStatusSlice(set, get),
    ...initialState,
  }))
}

export const factoryStore = createFactoryStore()

export function useFactoryStore(selector) {
  return useStore(factoryStore, selector)
}

export const factoryActions = () => factoryStore.getState()
