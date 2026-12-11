import { Box, Tab, Tabs } from '@mui/material'
import { factoryActions, useFactoryStore } from '../../store/factoryStore'
import { useFactoryText } from '../../hooks/useFactoryText'
import EquipmentTab from './EquipmentTab'
import MonitorPanel from './MonitorPanel'
import RecipesTab from './RecipesTab'
import styles from './styles'

const TAB_CONTENT = {
  equipment: EquipmentTab,
  recipes: RecipesTab,
  monitor: MonitorPanel,
}

export default function FactoryCatalog() {
  const text = useFactoryText()
  const catalogView = useFactoryStore(state => state.catalogView)
  const Content = TAB_CONTENT[catalogView] ?? EquipmentTab

  return (
    <Box component="section" className="factory-panel factory-catalog" aria-labelledby="factory-catalog-title" sx={styles.catalog}>
      <div className="factory-catalog-tabs">
        <Tabs
          value={catalogView}
          onChange={(event, value) => factoryActions().setCatalogView(value)}
          variant="fullWidth"
          aria-label={text.catalogViews}
        >
          <Tab value="equipment" label={text.catalog} />
          <Tab value="recipes" label={text.recipes} />
          <Tab value="monitor" label={text.monitor} />
        </Tabs>
      </div>
      <Content />
    </Box>
  )
}
