import { Box, Checkbox, FormControlLabel, TextField } from '@mui/material'
import { factoryActions } from '../../store/factoryStore'
import { useFactoryText } from '../../hooks/useFactoryText'
import { formatLimit, formatRate } from '../../utils/display'
import ItemImage from '../shared/ItemImage'
import styles from './styles'

export default function MaterialLimitRow({ material }) {
  const text = useFactoryText()
  const unlimited = material.supplyLimitPerMinute === null
  const setLimit = value => factoryActions().setMaterialLimit(material.itemId, value)

  return (
    <Box className="factory-material-limit" sx={styles.materialLimit}>
      <ItemImage item={material} />
      <div className="factory-material-limit-name">
        <strong>{material.name}</strong>
        <small>{text.materialKinds[material.kind] ?? material.kind}</small>
      </div>
      <TextField
        label={text.limit}
        type="number"
        size="small"
        value={unlimited ? '' : material.supplyLimitPerMinute}
        disabled={unlimited}
        slotProps={{ htmlInput: { min: 0, step: 'any' } }}
        onChange={event => {
          const value = Number(event.target.value)
          if (Number.isFinite(value) && value >= 0) setLimit(value)
        }}
      />
      <FormControlLabel
        label={text.unlimited}
        control={<Checkbox size="small" checked={unlimited} onChange={event => setLimit(event.target.checked ? null : 0)} />}
      />
      <small className="factory-material-limit-usage">
        {formatRate(material.supplyUsedPerMinute)} / {formatLimit(material.supplyLimitPerMinute)} {text.unitsShort}
      </small>
    </Box>
  )
}
