import { Chip } from '@mui/material'
import FactoryOutlinedIcon from '@mui/icons-material/FactoryOutlined'
import Inventory2OutlinedIcon from '@mui/icons-material/Inventory2Outlined'
import { factoryItemById } from './recipes'
import { machinesById } from './model'

function formatRate(rate) {
  if (!Number.isFinite(rate)) return '—'
  return Number(rate.toFixed(2)).toString()
}

function ItemImage({ item }) {
  return item?.image
    ? <img src={`${import.meta.env.BASE_URL}${item.image}`} alt="" loading="lazy" draggable={false} />
    : <Inventory2OutlinedIcon aria-hidden="true" />
}

function MachineImage({ machine }) {
  return machine?.image
    ? <img src={`${import.meta.env.BASE_URL}${machine.image}`} alt="" loading="lazy" draggable={false} />
    : <FactoryOutlinedIcon aria-hidden="true" />
}

function bottleneckText(bottleneck, text) {
  const label = text.bottlenecks[bottleneck.code] ?? bottleneck.code
  const item = bottleneck.itemId ? factoryItemById[bottleneck.itemId]?.name ?? bottleneck.itemId : ''
  return item ? `${label}: ${item}` : label
}

function materialUsage(material) {
  if (material.supplyLimitPerMinute === null) return material.sourceCapacityPerMinute > 0 ? 1 : 0
  if (material.supplyLimitPerMinute <= 0) return 0
  return Math.min(1, material.supplyUsedPerMinute / material.supplyLimitPerMinute)
}

export default function MonitorPanel({ analysis, text }) {
  const materials = Object.values(analysis.materials)
  const constrainedMachines = analysis.machines.filter(machine => machine.utilization < 0.999999).length
  const issueCount = analysis.issues.length + analysis.machines.reduce((count, machine) => count + machine.bottlenecks.length, 0)
  return <div className="factory-monitor-tray">
    <div className="factory-monitor-summary" aria-label={text.monitorSummary}>
      <div><strong>{analysis.machines.length}</strong><small>{text.monitorMachines}</small></div>
      <div><strong>{analysis.connections.length}</strong><small>{text.monitorRoutes}</small></div>
      <div><strong>{constrainedMachines}</strong><small>{text.monitorConstrained}</small></div>
      <div><strong>{issueCount}</strong><small>{text.monitorIssues}</small></div>
    </div>

    <section className="factory-monitor-section" aria-labelledby="factory-monitor-supply-title">
      <div className="factory-monitor-section-heading"><h4 id="factory-monitor-supply-title">{text.monitorSupply}</h4><small>{text.units}</small></div>
      {materials.length ? materials.map(material => <article className="factory-monitor-material" key={material.itemId}>
        <div className="factory-monitor-material-heading"><ItemImage item={material} /><strong>{material.name}</strong><span>{formatRate(material.supplyUsedPerMinute)} / {material.supplyLimitPerMinute === null ? '∞' : formatRate(material.supplyLimitPerMinute)}</span></div>
        <div className="factory-monitor-bar" role="progressbar" aria-label={material.name} aria-valuemin="0" aria-valuemax="100" aria-valuenow={Math.round(materialUsage(material) * 100)}><span style={{ width: `${materialUsage(material) * 100}%` }} /></div>
        <small>{text.monitorSourceCapacity}: {formatRate(material.sourceCapacityPerMinute)} {text.unitsShort} · {text.monitorRemaining}: {material.supplyRemainingPerMinute === null ? '∞' : formatRate(material.supplyRemainingPerMinute)} {text.unitsShort}</small>
      </article>) : <p className="factory-monitor-empty">{text.noMaterialLimits}</p>}
    </section>

    <section className="factory-monitor-section" aria-labelledby="factory-monitor-machines-title">
      <div className="factory-monitor-section-heading"><h4 id="factory-monitor-machines-title">{text.monitorProduction}</h4><small>{text.unitsShort}</small></div>
      {analysis.machines.length ? analysis.machines.map(machine => <article className="factory-monitor-machine" key={machine.instanceId}>
        <div className="factory-monitor-machine-heading"><MachineImage machine={machinesById[machine.machineId]} /><div><strong>{machine.name}</strong><small>{machine.recipeName}</small></div><span>{formatRate(machine.achievableRatePerMinute)} / {formatRate(machine.theoreticalRatePerMinute)} {text.unitsShort}</span></div>
        <div className="factory-monitor-bar" role="progressbar" aria-label={`${machine.name} ${text.monitorUtilization}`} aria-valuemin="0" aria-valuemax="100" aria-valuenow={Math.round(machine.utilization * 100)}><span style={{ width: `${Math.max(0, Math.min(1, machine.utilization)) * 100}%` }} /></div>
        <div className="factory-monitor-io"><span>{text.inputs}: {machine.inputs.map(item => `${item.name} ${formatRate(item.suppliedRatePerMinute)}/${formatRate(item.requiredRatePerMinute)}`).join(' · ') || '—'}</span><span>{text.outputs}: {machine.outputs.map(item => `${item.name} ${formatRate(item.producedRatePerMinute)}`).join(' · ') || '—'}</span></div>
        {machine.bottlenecks.length > 0 && <div className="factory-monitor-tags">{machine.bottlenecks.map((bottleneck, index) => <Chip key={`${bottleneck.code}-${bottleneck.itemId ?? index}`} label={bottleneckText(bottleneck, text)} size="small" color="warning" variant="outlined" />)}</div>}
      </article>) : <p className="factory-monitor-empty">{text.noProduction}</p>}
    </section>

    <section className="factory-monitor-section" aria-labelledby="factory-monitor-routes-title">
      <div className="factory-monitor-section-heading"><h4 id="factory-monitor-routes-title">{text.monitorTransport}</h4><small>{text.monitorRouteAssumption}</small></div>
      {analysis.connections.length ? <div className="factory-monitor-routes">{analysis.connections.map(connection => <div className="factory-monitor-route" key={connection.id}><span><strong>{connection.id}</strong><small>{factoryItemById[connection.itemId]?.name ?? connection.itemId ?? text.monitorUnresolved}</small></span><span>{formatRate(connection.flowRatePerMinute)} {text.unitsShort}<small>{connection.pathLength} {text.routeCells} · {connection.capacityPerMinute === null ? text.unlimited : `${formatRate(connection.capacityPerMinute)} ${text.unitsShort}`}</small></span></div>)}</div> : <p className="factory-monitor-empty">{text.monitorNoRoutes}</p>}
    </section>

    {analysis.issues.length > 0 && <section className="factory-monitor-section" aria-labelledby="factory-monitor-issues-title">
      <div className="factory-monitor-section-heading"><h4 id="factory-monitor-issues-title">{text.monitorReview}</h4><small>{analysis.issues.length}</small></div>
      <div className="factory-monitor-issues">{analysis.issues.map((issue, index) => <div key={`${issue.code}-${issue.connectionId ?? issue.instanceId ?? index}`}><Chip label={text.monitorIssueCodes[issue.code] ?? issue.code} size="small" color={issue.severity === 'error' ? 'error' : 'warning'} variant="outlined" />{issue.connectionId && <span>{issue.connectionId}</span>}{issue.instanceId && <span>{issue.instanceId}</span>}</div>)}</div>
    </section>}
  </div>
}
