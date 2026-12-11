import { useMemo } from 'react'
import { Box, MenuItem, TextField } from '@mui/material'
import { useShallow } from 'zustand/react/shallow'
import catalog from '../../../../data/factory.json' with { type: 'json' }
import { factoryActions, useFactoryStore } from '../../store/factoryStore'
import { useFactoryText } from '../../hooks/useFactoryText'
import MachineCard from './MachineCard'
import styles from './styles'

export default function EquipmentTab() {
  const text = useFactoryText()
  const { search, category, selectedMachineId } = useFactoryStore(useShallow(state => ({
    search: state.search,
    category: state.category,
    selectedMachineId: state.selection?.source === null ? state.selection.machineId : null,
  })))
  const { setSearch, setCategory } = factoryActions()
  const visibleMachines = useMemo(() => {
    const query = search.trim().toLowerCase()
    return catalog.machines.filter(machine =>
      (category === 'all' || machine.categoryId === category) &&
      `${machine.name} ${machine.description}`.toLowerCase().includes(query),
    )
  }, [search, category])

  return (
    <>
      <div className="factory-catalog-heading">
        <div>
          <h3 id="factory-catalog-title">{text.catalog} <span>{visibleMachines.length} / {catalog.machines.length}</span></h3>
          <p>{text.source}</p>
        </div>
        <div className="factory-catalog-filters">
          <TextField size="small" label={text.search} value={search} onChange={event => setSearch(event.target.value)} type="search" />
          <TextField select size="small" label={text.category} value={category} onChange={event => setCategory(event.target.value)}>
            <MenuItem value="all">{text.all}</MenuItem>
            {catalog.categories.map(item => <MenuItem key={item.id} value={item.id}>{text.categories[item.id] ?? item.name}</MenuItem>)}
          </TextField>
        </div>
      </div>
      <Box className="factory-machine-tray" sx={styles.machineTray}>
        {visibleMachines.map(machine => (
          <MachineCard key={machine.id} machine={machine} selected={String(selectedMachineId) === machine.id} />
        ))}
        {!visibleMachines.length && <p className="factory-empty-results">{text.noResults}</p>}
      </Box>
    </>
  )
}
