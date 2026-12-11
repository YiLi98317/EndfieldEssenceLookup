import test from 'node:test'
import assert from 'node:assert/strict'
import {
  machineRecipes,
  manualRecipes,
  hubRecipes,
  itemIdForRecipePort,
  recipeById,
  recipeRate,
  recipeSearchText,
  recipeWithRates,
  recipesForMachine,
} from '../src/pages/FactorySimulator/domain/recipes.js'

test('groups AKEDB recipes by the local machine mapping', () => {
  const recipes = recipesForMachine({ id: 171, akedatabase: { buildingId: 'component_mc_1' } })

  assert.equal(recipes.length, 10)
  assert.ok(recipes.every(recipe => recipe.localMachineId === '171' || recipe.machineId === 'component_mc_1'))
})

test('calculates per-minute recipe rates from cycle duration', () => {
  const recipe = recipeById.component_iron_cmpt_1
  const detailed = recipeWithRates(recipe)

  assert.equal(recipeRate(1, 12000), 5)
  assert.equal(detailed.cycleSeconds, 12)
  assert.equal(detailed.inputs[0].ratePerMinute, 5)
  assert.equal(detailed.outputs[0].ratePerMinute, 5)
})

test('keeps input lookup connection-safe and resolves all belt outputs for a single-output recipe', () => {
  const singleInputRecipe = { recipeId: 'shaper_iron_bottle_1' }
  const multiPortMachine = { recipeId: 'component_iron_cmpt_1' }

  assert.equal(itemIdForRecipePort(singleInputRecipe, { role: 'input', index: 0 }), 'item_iron_nugget')
  assert.equal(itemIdForRecipePort(singleInputRecipe, { role: 'input', index: 1 }), null)
  assert.equal(itemIdForRecipePort(multiPortMachine, { role: 'output', index: 1 }), 'item_iron_cmpt')
  assert.equal(itemIdForRecipePort(multiPortMachine, { role: 'output', index: 2 }), 'item_iron_cmpt')
})

test('preserves separate rates for multi-input and multi-output recipes', () => {
  const recipe = machineRecipes.find(item => item.inputs.length > 1 && item.outputs.length > 1) ?? {
    durationMs: 10000,
    inputs: [{ itemId: 'a', name: 'A', quantity: 2 }, { itemId: 'b', name: 'B', quantity: 1 }],
    outputs: [{ itemId: 'c', name: 'C', quantity: 3 }, { itemId: 'd', name: 'D', quantity: 1 }],
  }
  const detailed = recipeWithRates(recipe)

  assert.equal(detailed.inputs.length, recipe.inputs.length)
  assert.equal(detailed.outputs.length, recipe.outputs.length)
  assert.equal(detailed.inputs[0].ratePerMinute, recipeRate(recipe.inputs[0].quantity, recipe.durationMs))
  assert.equal(detailed.outputs.at(-1).ratePerMinute, recipeRate(recipe.outputs.at(-1).quantity, recipe.durationMs))
})

test('recipe search text includes machine and item names', () => {
  const recipe = recipeById.component_iron_cmpt_1
  const text = recipeSearchText(recipe)

  assert.match(text, /铁制零件生产/)
  assert.match(text, /配件机/)
  assert.match(text, /蓝铁块/)
})

test('keeps manual and hub recipes browseable without treating them as machine recipes', () => {
  assert.equal(manualRecipes.length, 102)
  assert.equal(hubRecipes.length, 67)
  assert.ok(manualRecipes.every(recipe => recipe.kind === 'manual'))
  assert.ok(hubRecipes.every(recipe => recipe.kind === 'hub'))
})
