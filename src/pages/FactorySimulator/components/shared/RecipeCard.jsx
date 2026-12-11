import { memo } from 'react'
import { Box, Button, Chip } from '@mui/material'
import { recipeWithRates } from '../../domain/recipes'
import { useFactoryText } from '../../hooks/useFactoryText'
import { formatRate } from '../../utils/display'
import ItemImage from './ItemImage'
import styles from './styles'

function RecipeItems({ label, items, prefix, timed }) {
  return (
    <div>
      <span className="factory-recipe-label">{label}</span>
      {items.map(item => (
        <span className="factory-recipe-item" key={`${prefix}-${item.itemId}`}>
          <ItemImage item={item} />
          <span>{item.name}</span>
          <small>{item.quantity}{timed ? ` · ${formatRate(item.ratePerMinute)}/min` : ''}</small>
        </span>
      ))}
    </div>
  )
}

function RecipeCard({ recipe, selected = false, compact = false, canAssign = false, onChoose }) {
  const text = useFactoryText()
  const detailed = recipeWithRates(recipe)
  const timed = Number.isFinite(detailed.cycleSeconds) && detailed.cycleSeconds > 0
  const className = ['factory-recipe-card', selected && 'selected', compact && 'compact'].filter(Boolean).join(' ')

  return (
    <Box component="article" className={className} sx={styles.recipeCard}>
      <div className="factory-recipe-heading">
        <div>
          <strong>{recipe.name}</strong>
          <small>{recipe.localMachineName || recipe.machineName || recipe.kind}</small>
        </div>
        {selected && <Chip label={text.selectedRecipe} size="small" color="success" variant="outlined" />}
      </div>
      <div className="factory-recipe-io">
        <RecipeItems label={text.inputs} items={detailed.inputs} prefix="in" timed={timed} />
        <RecipeItems label={text.outputs} items={detailed.outputs} prefix="out" timed={timed} />
      </div>
      <div className="factory-recipe-footer">
        <span>{timed ? `${text.cycle}: ${formatRate(detailed.cycleSeconds)}s` : text.notTimed}</span>
        {canAssign && (
          <Button size="small" variant={selected ? 'outlined' : 'contained'} onClick={() => onChoose(recipe.recipeId)}>
            {selected ? text.selectedRecipe : text.useRecipe}
          </Button>
        )}
        {!canAssign && onChoose && <Button size="small" disabled>{text.selectMachineForRecipe}</Button>}
      </div>
    </Box>
  )
}

export default memo(RecipeCard)
