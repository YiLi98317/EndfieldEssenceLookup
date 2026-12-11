import { Box, Chip } from '@mui/material'
import { machinesById } from '../../domain/model'
import { factoryItemById } from '../../domain/recipes'
import { useFactoryStore } from '../../store/factoryStore'
import { selectThroughput } from '../../store/selectors'
import { useFactoryText } from '../../hooks/useFactoryText'
import { bottleneckLabel, formatLimit, formatRate, inputRates, outputRates } from '../../utils/display'
import ItemImage from '../shared/ItemImage'
import MachineImage from '../shared/MachineImage'
import styles from './styles'

function materialUsage(material) {
  if (material.supplyLimitPerMinute === null) return material.sourceCapacityPerMinute > 0 ? 1 : 0
  if (material.supplyLimitPerMinute <= 0) return 0
  return Math.min(1, material.supplyUsedPerMinute / material.supplyLimitPerMinute)
}

function UsageBar({ label, ratio }) {
  const clamped = Math.max(0, Math.min(1, ratio))
  return (
    <div className="factory-monitor-bar" role="progressbar" aria-label={label} aria-valuemin="0" aria-valuemax="100" aria-valuenow={Math.round(ratio * 100)}>
      <span style={{ width: `${clamped * 100}%` }} />
    </div>
  )
}

function MonitorSection({ id, title, note, children }) {
  return (
    <section className="factory-monitor-section" aria-labelledby={id}>
      <div className="factory-monitor-section-heading">
        <h4 id={id}>{title}</h4>
        <small>{note}</small>
      </div>
      {children}
    </section>
  )
}

function MonitorSummary({ analysis }) {
  const text = useFactoryText()
  const constrained = analysis.machines.filter(machine => machine.utilization < 0.999999).length
  const issueCount = analysis.issues.length + analysis.machines.reduce((count, machine) => count + machine.bottlenecks.length, 0)
  const tiles = [
    [analysis.machines.length, text.monitorMachines],
    [analysis.connections.length, text.monitorRoutes],
    [constrained, text.monitorConstrained],
    [issueCount, text.monitorIssues],
  ]

  return (
    <div className="factory-monitor-summary" aria-label={text.monitorSummary}>
      {tiles.map(([value, label]) => <div key={label}><strong>{value}</strong><small>{label}</small></div>)}
    </div>
  )
}

function SupplySection({ materials }) {
  const text = useFactoryText()
  return (
    <MonitorSection id="factory-monitor-supply-title" title={text.monitorSupply} note={text.units}>
      {materials.length
        ? materials.map(material => (
          <article className="factory-monitor-material" key={material.itemId}>
            <div className="factory-monitor-material-heading">
              <ItemImage item={material} />
              <strong>{material.name}</strong>
              <span>{formatRate(material.supplyUsedPerMinute)} / {formatLimit(material.supplyLimitPerMinute)}</span>
            </div>
            <UsageBar label={material.name} ratio={materialUsage(material)} />
            <small>
              {text.monitorSourceCapacity}: {formatRate(material.sourceCapacityPerMinute)} {text.unitsShort}
              {' · '}{text.monitorRemaining}: {formatLimit(material.supplyRemainingPerMinute)} {text.unitsShort}
            </small>
          </article>
        ))
        : <p className="factory-monitor-empty">{text.noMaterialLimits}</p>}
    </MonitorSection>
  )
}

function ProductionSection({ machines }) {
  const text = useFactoryText()
  return (
    <MonitorSection id="factory-monitor-machines-title" title={text.monitorProduction} note={text.unitsShort}>
      {machines.length
        ? machines.map(machine => (
          <article className="factory-monitor-machine" key={machine.instanceId}>
            <div className="factory-monitor-machine-heading">
              <MachineImage machine={machinesById[machine.machineId]} />
              <div><strong>{machine.name}</strong><small>{machine.recipeName}</small></div>
              <span>{formatRate(machine.achievableRatePerMinute)} / {formatRate(machine.theoreticalRatePerMinute)} {text.unitsShort}</span>
            </div>
            <UsageBar label={`${machine.name} ${text.monitorUtilization}`} ratio={machine.utilization} />
            <div className="factory-monitor-io">
              <span>{text.inputs}: {inputRates(machine)}</span>
              <span>{text.outputs}: {outputRates(machine)}</span>
            </div>
            {machine.bottlenecks.length > 0 && (
              <div className="factory-monitor-tags">
                {machine.bottlenecks.map((bottleneck, index) => (
                  <Chip key={`${bottleneck.code}-${bottleneck.itemId ?? index}`} label={bottleneckLabel(bottleneck, text)} size="small" color="warning" variant="outlined" />
                ))}
              </div>
            )}
          </article>
        ))
        : <p className="factory-monitor-empty">{text.noProduction}</p>}
    </MonitorSection>
  )
}

function TransportSection({ connections }) {
  const text = useFactoryText()
  return (
    <MonitorSection id="factory-monitor-routes-title" title={text.monitorTransport} note={text.monitorRouteAssumption}>
      {connections.length
        ? (
          <div className="factory-monitor-routes">
            {connections.map(connection => (
              <div className="factory-monitor-route" key={connection.id}>
                <span>
                  <strong>{connection.id}</strong>
                  <small>{factoryItemById[connection.itemId]?.name ?? connection.itemId ?? text.monitorUnresolved}</small>
                </span>
                <span>
                  {formatRate(connection.flowRatePerMinute)} {text.unitsShort}
                  <small>
                    {connection.pathLength} {text.routeCells} · {connection.capacityPerMinute === null ? text.unlimited : `${formatRate(connection.capacityPerMinute)} ${text.unitsShort}`}
                  </small>
                </span>
              </div>
            ))}
          </div>
        )
        : <p className="factory-monitor-empty">{text.monitorNoRoutes}</p>}
    </MonitorSection>
  )
}

function TransportDeviceSection({ devices }) {
  const text = useFactoryText()
  if (!devices.length) return null
  return (
    <MonitorSection id="factory-monitor-devices-title" title={text.monitorTransportDevices} note={text.monitorTransportDeviceNote}>
      <div className="factory-monitor-routes">
        {devices.map(device => (
          <div className="factory-monitor-route" key={device.instanceId}>
            <span>
              <strong>{text.monitorTransportBehavior[device.behavior] ?? device.name} · {device.instanceId}</strong>
              <small>
                {device.mixed
                  ? text.monitorMixed
                  : device.itemIds.map(itemId => factoryItemById[itemId]?.name ?? itemId).join(', ') || text.monitorUnresolved}
              </small>
            </span>
            <span>
              {formatRate(device.throughputPerMinute)} {text.unitsShort}
              <small>
                {text.inputs}: {device.inputs.map(port => formatRate(port.flowRatePerMinute)).join(' + ') || '0'}
                {' · '}{text.outputs}: {device.outputs.map(port => formatRate(port.flowRatePerMinute)).join(' + ') || '0'}
              </small>
            </span>
          </div>
        ))}
      </div>
    </MonitorSection>
  )
}

function IssuesSection({ issues }) {
  const text = useFactoryText()
  if (!issues.length) return null
  return (
    <MonitorSection id="factory-monitor-issues-title" title={text.monitorReview} note={issues.length}>
      <div className="factory-monitor-issues">
        {issues.map((issue, index) => (
          <div key={`${issue.code}-${issue.connectionId ?? issue.instanceId ?? index}`}>
            <Chip label={text.monitorIssueCodes[issue.code] ?? issue.code} size="small" color={issue.severity === 'error' ? 'error' : 'warning'} variant="outlined" />
            {issue.connectionId && <span>{issue.connectionId}</span>}
            {issue.instanceId && <span>{issue.instanceId}</span>}
          </div>
        ))}
      </div>
    </MonitorSection>
  )
}

export default function MonitorPanel() {
  const text = useFactoryText()
  const analysis = useFactoryStore(state => selectThroughput(state.draft))

  return (
    <>
      <div className="factory-catalog-heading">
        <div>
          <h3 id="factory-catalog-title">{text.monitor}</h3>
          <p>{text.monitorHint}</p>
        </div>
      </div>
      <Box className="factory-monitor-tray" sx={styles.monitorTray}>
        <MonitorSummary analysis={analysis} />
        <SupplySection materials={Object.values(analysis.materials)} />
        <ProductionSection machines={analysis.machines} />
        <TransportSection connections={analysis.connections} />
        <TransportDeviceSection devices={analysis.transportDevices ?? []} />
        <IssuesSection issues={analysis.issues} />
      </Box>
    </>
  )
}
