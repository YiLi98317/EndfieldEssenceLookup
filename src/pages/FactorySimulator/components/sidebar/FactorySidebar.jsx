import { Box, Chip } from '@mui/material'
import { useFactoryText } from '../../hooks/useFactoryText'
import MaterialLimits from './MaterialLimits'
import SelectionPanel from './SelectionPanel'
import ThroughputSummary from './ThroughputSummary'
import styles from './styles'

export default function FactorySidebar() {
  const text = useFactoryText()

  return (
    <Box component="aside" className="factory-sidebar" sx={styles.sidebar}>
      <header className="factory-heading">
        <div>
          <div className="factory-eyebrow">ENDFIELD / INDUSTRY</div>
          <h2>{text.title}</h2>
          <p>{text.intro}</p>
        </div>
        <Chip label={text.badge} size="small" variant="outlined" />
      </header>
      <MaterialLimits />
      <ThroughputSummary />
      <SelectionPanel />
    </Box>
  )
}
