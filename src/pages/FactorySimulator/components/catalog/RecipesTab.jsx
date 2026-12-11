import { useMemo } from 'react'
import { Box, MenuItem, Tab, Tabs, TextField } from '@mui/material'
import { useShallow } from 'zustand/react/shallow'
import { hubRecipes, machineRecipes, manualRecipes, recipeSearchText, recipeSource, recipesByKind } from '../../domain/recipes'
import { factoryActions, useFactoryStore } from '../../store/factoryStore'
import { selectMachineRecipes, selectSelectedInstance, selectSelectedMachine } from '../../store/selectors'
import { useFactoryText } from '../../hooks/useFactoryText'
import RecipeCard from '../shared/RecipeCard'
import styles from './styles'

const NO_RECIPES = Object.freeze([])

const recipeMachines = [...new Map(machineRecipes.map(recipe => [
  recipe.machineId,
  { id: recipe.machineId, name: recipe.localMachineName || recipe.machineName },
])).values()]

function useAssignableRecipes() {
  const { instance, machine } = useFactoryStore(useShallow(state => ({
    instance: selectSelectedInstance(state),
    machine: selectSelectedMachine(state),
  })))
  const assignable = useMemo(
    () => new Set(instance ? selectMachineRecipes(machine).map(recipe => recipe.recipeId) : []),
    [instance, machine],
  )
  return { selectedRecipeId: instance?.recipeId ?? null, assignable }
}

export default function RecipesTab() {
  const text = useFactoryText()
  const { recipeKind, recipeSearch, recipeMachineFilter } = useFactoryStore(useShallow(state => ({
    recipeKind: state.recipeKind,
    recipeSearch: state.recipeSearch,
    recipeMachineFilter: state.recipeMachineFilter,
  })))
  const { setRecipeKind, setRecipeSearch, setRecipeMachineFilter, assignRecipe } = factoryActions()
  const { selectedRecipeId, assignable } = useAssignableRecipes()
  const browseRecipes = recipesByKind[recipeKind] ?? NO_RECIPES
  const visibleRecipes = useMemo(() => {
    const query = recipeSearch.trim().toLowerCase()
    return browseRecipes.filter(recipe =>
      (recipeKind !== 'machine' || recipeMachineFilter === 'all' || recipe.machineId === recipeMachineFilter) &&
      recipeSearchText(recipe).includes(query),
    )
  }, [browseRecipes, recipeKind, recipeMachineFilter, recipeSearch])
  const machineKind = recipeKind === 'machine'

  return (
    <>
      <div className="factory-catalog-heading">
        <Tabs value={recipeKind} onChange={(event, value) => setRecipeKind(value)} variant="fullWidth" aria-label={text.recipeKinds}>
          <Tab value="machine" label={`${text.machineRecipes} (${machineRecipes.length})`} />
          <Tab value="manual" label={`${text.manualRecipes} (${manualRecipes.length})`} />
          <Tab value="hub" label={`${text.hubRecipes} (${hubRecipes.length})`} />
        </Tabs>
        <div>
          <h3 id="factory-catalog-title">{text.recipes} <span>{visibleRecipes.length} / {browseRecipes.length}</span></h3>
          <p>{text.recipeSource} · {recipeSource.gameVersion ?? '—'}</p>
        </div>
        <div className="factory-catalog-filters">
          <TextField size="small" label={text.recipeSearch} value={recipeSearch} onChange={event => setRecipeSearch(event.target.value)} type="search" />
          {machineKind && (
            <TextField select size="small" label={text.recipeMachine} value={recipeMachineFilter} onChange={event => setRecipeMachineFilter(event.target.value)}>
              <MenuItem value="all">{text.allMachines}</MenuItem>
              {recipeMachines.map(machine => <MenuItem key={machine.id} value={machine.id}>{machine.name}</MenuItem>)}
            </TextField>
          )}
        </div>
      </div>
      <Box className="factory-recipe-tray" sx={styles.recipeTray}>
        {visibleRecipes.map(recipe => (
          <RecipeCard
            key={recipe.recipeId}
            recipe={recipe}
            selected={machineKind && selectedRecipeId === recipe.recipeId}
            canAssign={machineKind && assignable.has(recipe.recipeId)}
            onChoose={machineKind ? assignRecipe : undefined}
          />
        ))}
        {!visibleRecipes.length && <p className="factory-empty-results">{text.noResults}</p>}
      </Box>
    </>
  )
}
