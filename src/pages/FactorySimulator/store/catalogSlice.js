export const MIN_ZOOM = 50
export const MAX_ZOOM = 300
const ZOOM_STEP = 25

export const createCatalogSlice = set => ({
  catalogView: 'equipment',
  search: '',
  category: 'all',
  recipeKind: 'machine',
  recipeMachineFilter: 'all',
  recipeSearch: '',
  zoom: 100,

  setCatalogView: catalogView => set({ catalogView }),
  setSearch: search => set({ search }),
  setCategory: category => set({ category }),
  setRecipeKind: recipeKind => set({ recipeKind, recipeMachineFilter: 'all' }),
  setRecipeMachineFilter: recipeMachineFilter => set({ recipeMachineFilter }),
  setRecipeSearch: recipeSearch => set({ recipeSearch }),
  zoomIn: () => set(state => ({ zoom: Math.min(MAX_ZOOM, state.zoom + ZOOM_STEP) })),
  zoomOut: () => set(state => ({ zoom: Math.max(MIN_ZOOM, state.zoom - ZOOM_STEP) })),
  resetZoom: () => set({ zoom: 100 }),
})
