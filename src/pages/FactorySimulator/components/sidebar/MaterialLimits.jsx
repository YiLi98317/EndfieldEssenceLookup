import { useMemo } from 'react'
import { Box } from '@mui/material'
import { useFactoryStore } from '../../store/factoryStore'
import { selectThroughput } from '../../store/selectors'
import { useFactoryText } from '../../hooks/useFactoryText'
import MaterialLimitRow from './MaterialLimitRow'
import styles from './styles'

export default function MaterialLimits() {
  const text = useFactoryText()
  const throughput = useFactoryStore(state => selectThroughput(state.draft))
  const materials = useMemo(
    () => Object.values(throughput.materials).sort((left, right) => left.name.localeCompare(right.name, 'zh-Hans')),
    [throughput],
  )

  return (
    <Box
      component="section"
      className="factory-panel factory-resource-panel"
      aria-labelledby="factory-limits-title"
      sx={styles.resourcePanel}
    >
      <h3 id="factory-limits-title">{text.limits}</h3>
      <p>{text.limitsHint}</p>
      {materials.length > 0
        ? (
          <div className="factory-material-limits">
            {materials.map(material => <MaterialLimitRow key={material.itemId} material={material} />)}
          </div>
        )
        : <p>{text.noMaterialLimits}</p>}
      <div className="factory-simulation-note">
        <strong>{text.analysisActive}</strong>
        <p>{text.analysisHint}</p>
        <small>{text.legacyLimitsKept}</small>
      </div>
    </Box>
  )
}
