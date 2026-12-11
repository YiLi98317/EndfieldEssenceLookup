import { useMemo, useState } from 'react'
import { Box, Button, Dialog, DialogActions, DialogContent, DialogContentText, DialogTitle, TextField } from '@mui/material'
import { instanceById } from '../../domain/model'
import { factoryItems } from '../../domain/recipes'
import { factoryActions, useFactoryStore } from '../../store/factoryStore'
import { useFactoryText } from '../../hooks/useFactoryText'
import ItemImage from '../shared/ItemImage'
import styles from './styles'

const sortedFactoryItems = [...factoryItems].sort((left, right) => left.name.localeCompare(right.name, 'zh-Hans'))

// Mounted once per picker session, so its local fields start from the instance's saved config.
function WarehousePickerForm({ instanceId }) {
  const text = useFactoryText()
  const config = useFactoryStore(state => instanceById(state.draft.instances, instanceId)?.config)
  const [search, setSearch] = useState('')
  const [itemId, setItemId] = useState(config?.outputItemId ?? '')
  const [rate, setRate] = useState(String(config?.outputRatePerMinute ?? 60))
  const { closeWarehousePicker, configureWarehouse } = factoryActions()
  const visibleItems = useMemo(() => {
    const query = search.trim().toLowerCase()
    return sortedFactoryItems.filter(item => `${item.name} ${item.itemId}`.toLowerCase().includes(query))
  }, [search])

  return (
    <>
      <DialogContent sx={styles.warehouseContent}>
        <DialogContentText>{text.warehousePickerHint}</DialogContentText>
        <TextField
          autoFocus
          fullWidth
          size="small"
          type="search"
          label={text.itemSearch}
          value={search}
          onChange={event => setSearch(event.target.value)}
          sx={{ mt: 1.5, mb: 1.5 }}
        />
        <Box className="factory-warehouse-items" role="listbox" aria-label={text.chooseOutputItem} sx={styles.warehouseItems}>
          {visibleItems.map(item => (
            <button
              type="button"
              key={item.itemId}
              className={`factory-warehouse-item${itemId === item.itemId ? ' selected' : ''}`}
              aria-selected={itemId === item.itemId}
              onClick={() => setItemId(item.itemId)}
            >
              <ItemImage item={item} />
              <span>{item.name}</span>
            </button>
          ))}
          {!visibleItems.length && <p className="factory-empty-results">{text.noItemResults}</p>}
        </Box>
        <TextField
          fullWidth
          size="small"
          type="number"
          label={text.outputRate}
          value={rate}
          onChange={event => setRate(event.target.value)}
          slotProps={{ htmlInput: { min: 0, step: 'any' } }}
          sx={{ mt: 1.5 }}
          helperText={text.units}
        />
      </DialogContent>
      <DialogActions>
        <Button onClick={closeWarehousePicker}>{text.cancel}</Button>
        <Button variant="contained" onClick={() => configureWarehouse(instanceId, itemId, rate)}>{text.apply}</Button>
      </DialogActions>
    </>
  )
}

export default function WarehousePickerDialog() {
  const text = useFactoryText()
  const { open, instanceId, session } = useFactoryStore(state => state.warehousePicker)

  return (
    <Dialog
      open={open}
      onClose={() => factoryActions().closeWarehousePicker()}
      maxWidth="md"
      fullWidth
      aria-labelledby="factory-warehouse-title"
    >
      <DialogTitle id="factory-warehouse-title">{text.chooseOutputItem}</DialogTitle>
      <WarehousePickerForm key={session} instanceId={instanceId} />
    </Dialog>
  )
}
