import recipeCatalog from '../../data/akedatabase-factory-recipes.json' with { type: 'json' }

export const machineRecipes = recipeCatalog.machineRecipes ?? []
export const recipeById = Object.fromEntries(machineRecipes.map(recipe => [recipe.recipeId, recipe]))

export function recipesForMachine(machine) {
  if (!machine) return []
  const localMachineId = String(machine.id)
  const akedatabaseMachineId = String(machine.akedatabase?.buildingId ?? '')
  return machineRecipes.filter(recipe =>
    String(recipe.localMachineId ?? '') === localMachineId || String(recipe.machineId ?? '') === akedatabaseMachineId,
  )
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
