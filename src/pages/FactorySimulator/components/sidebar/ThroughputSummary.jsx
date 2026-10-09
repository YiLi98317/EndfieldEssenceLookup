import { Box, Chip } from '@mui/material'
import { useFactoryStore } from '../../store/factoryStore'
import { selectThroughput } from '../../store/selectors'
import { useFactoryText } from '../../hooks/useFactoryText'
import { bottleneckLabel, formatRate, inputRates, outputRates } from '../../utils/display'
import styles from './styles'

function ThroughputMachine({ machine }) {
  const text = useFactoryText()
  return (
    <article className="factory-analysis-machine">
      <div className="factory-analysis-machine-heading">
        <strong>{machine.name}</strong>
        <span>{formatRate(machine.achievableRatePerMinute)} / {formatRate(machine.theoreticalRatePerMinute)} {text.unitsShort}</span>
      </div>
      <small>{machine.recipeName}</small>
      <div className="factory-analysis-rates">
        <span>{text.inputs}: {inputRates(machine)}</span>
        <span>{text.outputs}: {outputRates(machine)}</span>
      </div>
      {machine.bottlenecks.length > 0 && (
        <div className="factory-analysis-bottlenecks">
          {machine.bottlenecks.map((bottleneck, index) => (
            <span key={`${bottleneck.code}-${bottleneck.itemId ?? index}`}>{bottleneckLabel(bottleneck, text)}</span>
          ))}
        </div>
      )}
    </article>
  )
}

export default function ThroughputSummary() {
  const text = useFactoryText()
  const throughput = useFactoryStore(state => selectThroughput(state.draft))

  return (
    <Box
      component="section"
      className="factory-panel factory-analysis-panel"
      aria-labelledby="factory-throughput-title"
      sx={styles.analysisPanel}
    >
      <div className="factory-analysis-heading">
        <div>
          <h3 id="factory-throughput-title">{text.throughput}</h3>
          <p>{text.throughputHint}</p>
        </div>
        <Chip
          label={throughput.analyzed ? text.analysisReady : text.analysisUnanalysed}
          size="small"
          color={throughput.analyzed ? 'success' : 'warning'}
          variant="outlined"
        />
      </div>
      <div className="factory-analysis-assumptions">{text.analysisAssumptions}</div>
      {throughput.machines.length === 0
        ? <p className="factory-analysis-empty">{text.noProduction}</p>
        : throughput.machines.map(machine => <ThroughputMachine key={machine.instanceId} machine={machine} />)}
    </Box>
  )
}
