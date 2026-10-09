import { useLayoutEffect } from 'react'
import { Box } from '@mui/material'
import FactoryCatalog from './components/catalog/FactoryCatalog'
import ClearLayoutDialog from './components/dialogs/ClearLayoutDialog'
import WarehousePickerDialog from './components/dialogs/WarehousePickerDialog'
import FactoryLand from './components/land/FactoryLand'
import FactorySidebar from './components/sidebar/FactorySidebar'
import { factoryActions, factoryStore } from './store/factoryStore'
import { attachPersistence } from './store/persistence'
import styles from './styles'

function browserStorage() {
  try {
    return window.localStorage
  } catch {
    return null
  }
}

export default function FactorySimulatorPage() {
  useLayoutEffect(() => {
    factoryActions().resetSession()
    return attachPersistence(factoryStore, browserStorage())
  }, [])

  return (
    <Box sx={styles.page}>
      <div className="factory-workspace">
        <FactorySidebar />
        <FactoryLand />
        <FactoryCatalog />
      </div>
      <WarehousePickerDialog />
      <ClearLayoutDialog />
    </Box>
  )
}
