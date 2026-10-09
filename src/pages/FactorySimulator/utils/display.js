import { factoryItemById } from '../domain/recipes'

export function formatRate(rate) {
  if (!Number.isFinite(rate)) return '—'
  return Number(rate.toFixed(2)).toString()
}

export function formatLimit(limit) {
  return limit === null ? '∞' : formatRate(limit)
}

export function formatFootprint(machine, text) {
  return machine.footprint ? `${machine.footprint.width} × ${machine.footprint.height}` : text.sizeUnverified
}

export function bottleneckLabel(bottleneck, text) {
  const label = text.bottlenecks[bottleneck.code] ?? bottleneck.code
  const item = bottleneck.itemId ? factoryItemById[bottleneck.itemId]?.name ?? bottleneck.itemId : ''
  return item ? `${label}: ${item}` : label
}

export function inputRates(machine) {
  return machine.inputs.map(item => `${item.name} ${formatRate(item.suppliedRatePerMinute)}/${formatRate(item.requiredRatePerMinute)}`).join(' · ') || '—'
}

export function outputRates(machine) {
  return machine.outputs.map(item => `${item.name} ${formatRate(item.producedRatePerMinute)}`).join(' · ') || '—'
}

// Store messages are translation keys such as `placed` or `routeErrors.blocked`.
export function messageText(text, key) {
  if (!key) return null
  const value = key.split('.').reduce((node, part) => node?.[part], text)
  if (typeof value === 'string') return value
  return key.startsWith('routeErrors.') ? text.routeInvalid : null
}
