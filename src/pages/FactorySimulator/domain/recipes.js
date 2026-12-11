import recipeCatalog from '../../../data/akedatabase-factory-recipes.json' with { type: 'json' }

export const machineRecipes = recipeCatalog.machineRecipes ?? []
export const manualRecipes = recipeCatalog.manualRecipes ?? []
export const hubRecipes = recipeCatalog.hubRecipes ?? []
export const recipesByKind = { machine: machineRecipes, manual: manualRecipes, hub: hubRecipes }
export const recipeSource = recipeCatalog.source ?? {}
export const recipeById = Object.fromEntries(machineRecipes.map(recipe => [recipe.recipeId, recipe]))
export const factoryItems = recipeCatalog.items ?? []
export const factoryItemById = Object.fromEntries(factoryItems.map(item => [item.itemId, item]))

export function recipesForMachine(machine) {
  if (!machine) return []
  const localMachineId = String(machine.id)
  const akedatabaseMachineId = String(machine.akedatabase?.buildingId ?? '')
  return machineRecipes.filter(recipe =>
    String(recipe.localMachineId ?? '') === localMachineId || String(recipe.machineId ?? '') === akedatabaseMachineId,
  )
}

export function itemIdForRecipePort(instance, port) {
  const recipe = recipeById[instance?.recipeId]
  const items = port?.role === 'input' ? recipe?.inputs : recipe?.outputs
  if (!items?.length) return null
  if (port?.role === 'output' && items.length === 1) return items[0].itemId
  return items[Number(port?.index)]?.itemId ?? null
}

export function recipeRate(quantity, durationMs) {
  const amount = Number(quantity)
  const duration = Number(durationMs)
  if (!Number.isFinite(amount) || !Number.isFinite(duration) || amount < 0 || duration <= 0) return 0
  return amount * 60000 / duration
}

export function recipeWithRates(recipe) {
  if (!recipe) return null
  return {
    ...recipe,
    inputs: (recipe.inputs ?? []).map(item => ({ ...item, ratePerMinute: recipeRate(item.quantity, recipe.durationMs) })),
    outputs: (recipe.outputs ?? []).map(item => ({ ...item, ratePerMinute: recipeRate(item.quantity, recipe.durationMs) })),
    cycleSeconds: Number(recipe.durationMs) / 1000,
  }
}

export function recipeSearchText(recipe) {
  return [
    recipe?.recipeId,
    recipe?.name,
    recipe?.machineName,
    recipe?.localMachineName,
    ...(recipe?.inputs ?? []).flatMap(item => [item.itemId, item.name]),
    ...(recipe?.outputs ?? []).flatMap(item => [item.itemId, item.name]),
  ].filter(Boolean).join(' ').toLowerCase()
}
