import {
  WAREHOUSE_PICKUP_MACHINE_ID,
  machinesById,
  transportBehavior,
  transportInputPortIds,
  transportOutputPortIds,
  worldPortsForInstance,
} from './model.js'
import {
  factoryItemById,
  recipeById,
  recipesForMachine,
  recipeRate,
} from './recipes.js'

const EPSILON = 1e-8
const MAX_ITERATIONS = 100
const MAX_TRANSPORT_PASSES = 50
const TERMINAL_SINK_MACHINE_IDS = new Set([168, 169])

function finiteNonNegative(value) {
  const number = Number(value)
  return Number.isFinite(number) && number >= 0 ? number : 0
}

function instanceKey(instanceId, portId) {
  return `${instanceId}:${portId}`
}

function sum(values) {
  return values.reduce((total, value) => total + value, 0)
}

// Share `total` equally, giving any amount a capped recipient cannot take to
// the others. Splitters and mergers alternate between their belts, so a
// blocked belt is skipped rather than holding back the rest.
function waterFill(total, caps) {
  const allocations = caps.map(() => 0)
  const order = caps.map((cap, index) => ({ cap: Math.max(0, cap), index })).sort((left, right) => left.cap - right.cap)
  let remaining = Math.max(0, total)
  order.forEach(({ cap, index }, position) => {
    const share = remaining / (order.length - position)
    const allocated = Math.min(cap, share)
    allocations[index] = allocated
    remaining -= allocated
  })
  return allocations
}

function portFor(instance, portId) {
  return worldPortsForInstance(instance).find(port => String(port.id) === String(portId)) ?? null
}

function recipeForInstance(instance) {
  const machine = machinesById[instance?.machineId]
  const recipe = recipeById[instance?.recipeId]
  return recipe && recipesForMachine(machine).some(candidate => candidate.recipeId === recipe.recipeId) ? recipe : null
}

function isTerminalSink(instance) {
  return TERMINAL_SINK_MACHINE_IDS.has(Number(instance?.machineId))
}

function recipePortCandidates(instance, role, index, recipe) {
  const ports = worldPortsForInstance(instance)
    .filter(port => port.role === role && port.medium === 'belt')
    .sort((left, right) => Number(left.index) - Number(right.index))
  if (role === 'input') return ports
  if (role === 'output' && recipe?.outputs?.length === 1) return ports
  const port = ports.find(candidate => Number(candidate.index) === Number(index)) ?? null
  return port ? [port] : []
}

function inputBindings(instance, recipe, inputRoute) {
  const ports = recipePortCandidates(instance, 'input')
  const candidates = ports.map(port => ({
    port,
    route: inputRoute.get(instanceKey(instance.id, port.id)) ?? null,
  }))
  const usedRoutes = new Set()
  const bindings = (recipe?.inputs ?? []).map(item => ({ item, port: null, route: null }))

  // Match connected routes by item first, so multi-input recipes can use any
  // physical inlet without accidentally assigning one material to another
  // recipe slot.
  for (const binding of bindings) {
    const match = candidates.find(candidate =>
      candidate.route && !usedRoutes.has(candidate.route.connection.id) && candidate.route.sourceItem === binding.item.itemId,
    )
    if (match) {
      binding.port = match.port
      binding.route = match.route
      usedRoutes.add(match.route.connection.id)
    }
  }

  // Keep an unmatched connected route attached for diagnostics. It will be
  // reported as a material mismatch instead of being silently ignored.
  for (const binding of bindings) {
    if (binding.route) continue
    const fallback = candidates.find(candidate => candidate.route && !usedRoutes.has(candidate.route.connection.id))
    if (fallback) {
      binding.port = fallback.port
      binding.route = fallback.route
      usedRoutes.add(fallback.route.connection.id)
    } else {
      binding.port = ports[0] ?? null
    }
  }

  return bindings
}

function outputBinding(instance, index, recipe, outputRoutes) {
  const candidates = recipePortCandidates(instance, 'output', index, recipe)
  const consumers = candidates.flatMap(port => outputRoutes.get(instanceKey(instance.id, port.id)) ?? [])
  return { ports: candidates, consumers }
}

function itemDetails(itemId) {
  const item = factoryItemById[itemId]
  return {
    itemId,
    name: item?.name ?? itemId,
    image: item?.image ?? null,
  }
}

function materialKind(itemId) {
  const normalized = String(itemId ?? '').toLowerCase()
  if (normalized.includes('liquid')) return 'liquid'
  if (normalized.includes('gas')) return 'gas'
  return 'solid'
}

function materialLimit(draft, itemId) {
  if (Object.hasOwn(draft?.materialLimits ?? {}, itemId)) {
    const configured = draft.materialLimits[itemId]
    return configured === null ? Infinity : finiteNonNegative(configured)
  }
  // An unconfigured material is intentionally zero. This makes “no supply”
  // the safe default and avoids assigning the legacy ore/water/gas budgets to
  // a specific item without user input.
  return 0
}

function materialLimitForDisplay(draft, itemId) {
  if (!Object.hasOwn(draft?.materialLimits ?? {}, itemId)) return 0
  return draft.materialLimits[itemId]
}

function isWarehouseSource(route) {
  return Number(route.source?.machineId) === WAREHOUSE_PICKUP_MACHINE_ID
}

// Source-side route details. A route leaving a transport device carries
// whatever enters it, so its item is resolved later by `resolveTransportItems`.
function routeEndpoints(draft, connection) {
  const source = (draft.instances ?? []).find(instance => instance.id === connection.from?.instanceId)
  const target = (draft.instances ?? []).find(instance => instance.id === connection.to?.instanceId)
  const fromPort = source ? portFor(source, connection.from?.portId) : null
  const toPort = target ? portFor(target, connection.to?.portId) : null
  const sourceRecipe = recipeForInstance(source)
  const targetRecipe = recipeForInstance(target)
  const sourceTransport = transportBehavior(source?.machineId)
  const targetTransport = transportBehavior(target?.machineId)
  const sourceIndex = Number(fromPort?.index)
  const sourceOutputs = sourceRecipe?.outputs ?? []
  const sourceItem = sourceTransport
    ? null
    : Number(source?.machineId) === WAREHOUSE_PICKUP_MACHINE_ID
      ? source?.config?.outputItemId || null
      : sourceOutputs.length === 1 ? sourceOutputs[0].itemId : sourceOutputs[sourceIndex]?.itemId ?? null
  const sourceQuantity = sourceTransport
    ? 1
    : sourceOutputs.length === 1 ? sourceOutputs[0].quantity : sourceOutputs[sourceIndex]?.quantity ?? 0
  return {
    connection,
    source,
    target,
    fromPort,
    toPort,
    sourceRecipe,
    targetRecipe,
    sourceTransport,
    targetTransport,
    isTerminalSink: isTerminalSink(target),
    sourceItem,
    sourceQuantity: finiteNonNegative(sourceQuantity),
    targetItem: null,
    targetQuantity: 0,
    routeCapacityPerMinute: Number.isFinite(Number(connection.capacityPerMinute))
      ? finiteNonNegative(connection.capacityPerMinute)
      : Infinity,
  }
}

function assignTarget(route) {
  if (route.isTerminalSink || route.targetTransport) {
    route.targetItem = route.sourceItem
    route.targetQuantity = 1
    return
  }
  const targetInput = route.targetRecipe?.inputs?.find(item => item.itemId === route.sourceItem) ?? null
  route.targetItem = targetInput?.itemId ?? null
  route.targetQuantity = finiteNonNegative(targetInput?.quantity ?? 0)
}

// Ports of one transport device that exchange items: every port for a
// splitter or merger, one straight channel per direction for a bridge.
function transportGroups(instance) {
  const groups = []
  const seen = new Set()
  for (const port of worldPortsForInstance(instance).filter(candidate => candidate.role === 'input')) {
    if (seen.has(port.id)) continue
    const outputPortIds = transportOutputPortIds(instance.machineId, port.id)
    const inputPortIds = outputPortIds.length ? transportInputPortIds(instance.machineId, outputPortIds[0]) : [port.id]
    inputPortIds.forEach(id => seen.add(id))
    groups.push({ inputPortIds, outputPortIds })
  }
  return groups
}

function groupRoutes(instance, group, inputRoutesByPort, outputRoutesByPort) {
  return {
    inputs: group.inputPortIds.flatMap(portId => inputRoutesByPort.get(instanceKey(instance.id, portId)) ?? []),
    outputs: group.outputPortIds.flatMap(portId => outputRoutesByPort.get(instanceKey(instance.id, portId)) ?? []),
  }
}

// Belts in this slice carry one material. A transport output inherits the
// single item entering its group; differing items leave it unresolved.
function resolveTransportItems(routes, context) {
  const memo = new Map()
  const visiting = new Set()
  const mixed = new Map()

  function itemFor(route) {
    if (!route.sourceTransport) return route.sourceItem
    const id = route.connection.id
    if (memo.has(id)) return memo.get(id)
    if (visiting.has(id)) return null
    visiting.add(id)
    const source = route.source
    const inputs = transportInputPortIds(source.machineId, route.fromPort?.id)
      .flatMap(portId => context.inputRoutesByPort.get(instanceKey(source.id, portId)) ?? [])
    const items = inputs.map(itemFor)
    const known = new Set(items.filter(Boolean))
    let item = null
    if (known.size > 1) {
      if (!mixed.has(source.id)) mixed.set(source.id, new Set())
      known.forEach(itemId => mixed.get(source.id).add(itemId))
    } else if (known.size === 1 && items.every(Boolean)) {
      item = [...known][0]
    }
    visiting.delete(id)
    memo.set(id, item)
    return item
  }

  for (const route of routes) {
    if (route.sourceTransport) route.sourceItem = itemFor(route)
  }
  return mixed
}

function detectCycles(instances, routes) {
  const edges = new Map()
  for (const instance of instances) edges.set(instance.id, [])
  for (const route of routes) {
    if (edges.has(route.source?.id) && edges.has(route.target?.id)) edges.get(route.source.id).push(route.target.id)
  }
  const visiting = new Set()
  const visited = new Set()
  const cycleNodes = new Set()
  function visit(id, stack = []) {
    if (visiting.has(id)) {
      const start = stack.indexOf(id)
      stack.slice(start < 0 ? 0 : start).forEach(node => cycleNodes.add(node))
      return
    }
    if (visited.has(id)) return
    visiting.add(id)
    for (const next of edges.get(id) ?? []) visit(next, [...stack, id])
    visiting.delete(id)
    visited.add(id)
  }
  for (const instance of instances) visit(instance.id)
  return [...cycleNodes]
}

function addBottleneck(list, bottleneck) {
  if (!list.some(item => item.code === bottleneck.code && item.itemId === bottleneck.itemId && item.connectionId === bottleneck.connectionId)) list.push(bottleneck)
}

function targetDemand(route, rates) {
  if (route.isTerminalSink) return Infinity
  if (!route.targetRecipe || !route.targetItem || route.targetQuantity <= 0) return 0
  const targetRate = rates.get(route.target.id) ?? 0
  return targetRate * route.targetQuantity
}

function sourceRate(route) {
  return Number(route.source?.config?.outputRatePerMinute) >= 0
    ? finiteNonNegative(route.source.config.outputRatePerMinute)
    : 0
}

// One forward/backward pass over the route graph for fixed machine rates.
// `caps` holds per-route limits found by earlier passes where a transport
// device could not pass on everything it was offered.
function flowPass(context, draft, rates, caps) {
  const { routes, transportDevices, inputRoutesByPort, outputRoutesByPort } = context
  const demands = new Map()

  function demand(route) {
    const id = route.connection.id
    if (demands.has(id)) return demands.get(id)
    demands.set(id, 0)
    let value = 0
    if (route.sourceItem && route.sourceItem === route.targetItem) {
      if (route.targetTransport) {
        const outputs = transportOutputPortIds(route.target.machineId, route.toPort?.id)
          .flatMap(portId => outputRoutesByPort.get(instanceKey(route.target.id, portId)) ?? [])
        value = sum(outputs.map(demand))
      } else {
        value = targetDemand(route, rates)
      }
    }
    value = Math.min(value, route.routeCapacityPerMinute, caps.get(id) ?? Infinity)
    demands.set(id, value)
    return value
  }
  routes.forEach(demand)

  const originFlows = new Map()
  const byMaterial = new Map()
  routes.filter(route => isWarehouseSource(route) && route.sourceItem).forEach(route => {
    if (!byMaterial.has(route.sourceItem)) byMaterial.set(route.sourceItem, [])
    byMaterial.get(route.sourceItem).push(route)
  })
  for (const [itemId, materialRoutes] of byMaterial) {
    let remaining = materialLimit(draft, itemId)
    for (const route of materialRoutes) {
      const allocated = Math.min(sourceRate(route), demand(route), remaining)
      originFlows.set(route.connection.id, allocated)
      if (Number.isFinite(remaining)) remaining = Math.max(0, remaining - allocated)
    }
  }
  const bySourceItem = new Map()
  routes
    .filter(route => !isWarehouseSource(route) && !route.sourceTransport && route.sourceItem && route.sourceItem === route.targetItem)
    .forEach(route => {
      const key = `${route.source?.id}:${route.sourceItem}`
      if (!bySourceItem.has(key)) bySourceItem.set(key, [])
      bySourceItem.get(key).push(route)
    })
  for (const outputRoutes of bySourceItem.values()) {
    const produced = (rates.get(outputRoutes[0].source.id) ?? 0) * outputRoutes[0].sourceQuantity
    const share = produced / outputRoutes.length
    for (const route of outputRoutes) originFlows.set(route.connection.id, Math.min(share, demand(route)))
  }

  const flows = new Map()
  const accepted = new Map()
  const distributed = new Set()

  function offered(route) {
    if (!route.sourceTransport) return originFlows.get(route.connection.id) ?? 0
    distribute(route.source)
    return flows.get(route.connection.id) ?? 0
  }

  function distribute(instance) {
    if (distributed.has(instance.id)) return
    distributed.add(instance.id)
    for (const group of transportGroups(instance)) {
      const { inputs, outputs } = groupRoutes(instance, group, inputRoutesByPort, outputRoutesByPort)
      const inputOffers = inputs.map(offered)
      const outputFlows = waterFill(sum(inputOffers), outputs.map(demand))
      outputs.forEach((route, index) => flows.set(route.connection.id, outputFlows[index]))
      const inputFlows = waterFill(sum(outputFlows), inputOffers)
      inputs.forEach((route, index) => accepted.set(route.connection.id, { flow: inputFlows[index], offered: inputOffers[index] }))
    }
  }
  transportDevices.forEach(distribute)

  const reduced = new Map()
  for (const route of routes) {
    const id = route.connection.id
    if (route.targetTransport) {
      const result = accepted.get(id) ?? { flow: 0, offered: offered(route) }
      flows.set(id, result.flow)
      if (result.flow < result.offered - EPSILON) reduced.set(id, result.flow)
    } else if (!flows.has(id)) {
      flows.set(id, offered(route))
    }
  }
  return { demands, flows, reduced }
}

function solveFlows(context, draft, rates) {
  const caps = new Map()
  let result = flowPass(context, draft, rates, caps)
  for (let pass = 1; pass < MAX_TRANSPORT_PASSES && result.reduced.size; pass++) {
    for (const [id, value] of result.reduced) caps.set(id, Math.min(caps.get(id) ?? Infinity, value))
    result = flowPass(context, draft, rates, caps)
  }
  return result
}

function cycleRate(recipe) {
  return recipeRate(1, recipe?.durationMs)
}

function collectMaterialIds(instances, routes) {
  const ids = new Set()
  for (const instance of instances) {
    const recipe = recipeForInstance(instance)
    recipe?.inputs?.forEach(item => ids.add(item.itemId))
    recipe?.outputs?.forEach(item => ids.add(item.itemId))
    if (Number(instance.machineId) === WAREHOUSE_PICKUP_MACHINE_ID && instance.config?.outputItemId) ids.add(instance.config.outputItemId)
  }
  routes.forEach(route => {
    if (route.sourceItem) ids.add(route.sourceItem)
    if (route.targetItem) ids.add(route.targetItem)
  })
  return [...ids]
}

export function analyzeThroughput(draft, {
  maxIterations = MAX_ITERATIONS,
} = {}) {
  const instances = draft?.instances ?? []
  const production = instances
    .map(instance => ({ instance, recipe: recipeForInstance(instance) }))
    .filter(item => item.recipe)
  const transportDevices = instances.filter(instance => transportBehavior(instance.machineId))
  const routes = (draft?.connections ?? []).map(connection => routeEndpoints(draft, connection))
  const inputRoute = new Map()
  const inputRoutesByPort = new Map()
  const outputRoutes = new Map()
  for (const route of routes) {
    const inputKey = instanceKey(route.target?.id, route.toPort?.id)
    inputRoute.set(inputKey, route)
    if (!inputRoutesByPort.has(inputKey)) inputRoutesByPort.set(inputKey, [])
    inputRoutesByPort.get(inputKey).push(route)
    const key = instanceKey(route.source?.id, route.fromPort?.id)
    if (!outputRoutes.has(key)) outputRoutes.set(key, [])
    outputRoutes.get(key).push(route)
  }
  const context = { routes, transportDevices, inputRoutesByPort, outputRoutesByPort: outputRoutes }
  const mixedDevices = resolveTransportItems(routes, context)
  routes.forEach(assignTarget)
  const cycleNodes = detectCycles(instances, routes)
  const issues = []

  for (const instance of instances) {
    if (Number(instance.machineId) === WAREHOUSE_PICKUP_MACHINE_ID && !instance.config?.outputItemId) {
      issues.push({ code: 'source-unconfigured', instanceId: instance.id, severity: 'warning' })
    }
  }
  for (const route of routes) {
    if (route.sourceTransport && !route.sourceItem) continue
    if (!route.sourceItem || !route.targetItem) {
      issues.push({ code: 'unsupported-route-device', connectionId: route.connection.id, severity: 'warning' })
    } else if (route.sourceItem !== route.targetItem) {
      issues.push({ code: 'material-mismatch', connectionId: route.connection.id, itemId: route.targetItem, sourceItemId: route.sourceItem, severity: 'error' })
    }
  }
  for (const instance of transportDevices) {
    if (mixedDevices.has(instance.id)) {
      issues.push({ code: 'mixed-belt-unsupported', instanceId: instance.id, itemIds: [...mixedDevices.get(instance.id)], severity: 'warning' })
    }
    for (const group of transportGroups(instance)) {
      const { inputs, outputs } = groupRoutes(instance, group, inputRoutesByPort, outputRoutes)
      if (outputs.length && !inputs.length) issues.push({ code: 'transport-missing-input', instanceId: instance.id, severity: 'warning' })
      if (inputs.length && !outputs.length) issues.push({ code: 'blocked-transport-output', instanceId: instance.id, severity: 'warning' })
    }
  }
  if (cycleNodes.length) issues.push({ code: 'cycle', instanceIds: cycleNodes, severity: 'warning' })

  const rates = new Map(production.map(({ instance, recipe }) => [instance.id, cycleRate(recipe)]))
  let solved = { demands: new Map(), flows: new Map() }
  let iterations = 0
  if (!cycleNodes.length) {
    for (; iterations < maxIterations; iterations++) {
      solved = solveFlows(context, draft, rates)
      const nextRates = new Map(rates)
      for (const { instance, recipe } of production) {
        let achievable = cycleRate(recipe)
        const bindings = inputBindings(instance, recipe, inputRoute)
        for (let index = 0; index < (recipe.inputs ?? []).length; index++) {
          const expected = recipe.inputs[index]
          const { route } = bindings[index]
          const flow = route ? solved.flows.get(route.connection.id) ?? 0 : 0
          const candidate = expected.quantity > 0 ? flow / expected.quantity : achievable
          achievable = Math.min(achievable, candidate)
        }
        for (let index = 0; index < (recipe.outputs ?? []).length; index++) {
          const output = recipe.outputs[index]
          const { consumers } = outputBinding(instance, index, recipe, outputRoutes)
          const validConsumers = consumers.filter(route => route.sourceItem === output.itemId && route.targetItem === output.itemId)
          if (!validConsumers.length) {
            achievable = 0
            continue
          }
          const perRouteCapacity = Math.min(...validConsumers.map(route => solved.demands.get(route.connection.id) ?? 0))
          const routeBound = output.quantity > 0 ? perRouteCapacity * validConsumers.length / output.quantity : 0
          achievable = Math.min(achievable, routeBound)
        }
        nextRates.set(instance.id, Math.max(0, achievable))
        // Keep the calculation deterministic even when a malformed recipe has
        // no usable cycle duration.
        if (!Number.isFinite(nextRates.get(instance.id))) nextRates.set(instance.id, 0)
      }
      let changed = false
      for (const [id, next] of nextRates) {
        if (Math.abs((rates.get(id) ?? 0) - next) > EPSILON) changed = true
        rates.set(id, next)
      }
      if (!changed) break
    }
    solved = solveFlows(context, draft, rates)
  }
  const routeFlows = solved.flows

  const machines = production.map(({ instance, recipe }) => {
    const theoreticalRatePerMinute = cycleRate(recipe)
    const achievableRatePerMinute = cycleNodes.length ? 0 : rates.get(instance.id) ?? 0
    const bottlenecks = []
    const bindings = inputBindings(instance, recipe, inputRoute)
    const inputs = (recipe.inputs ?? []).map((item, index) => {
      const { port, route } = bindings[index]
      const suppliedRatePerMinute = route ? routeFlows.get(route.connection.id) ?? 0 : 0
      const requiredRatePerMinute = achievableRatePerMinute * finiteNonNegative(item.quantity)
      if (!port) addBottleneck(bottlenecks, { code: 'unsupported-input-medium', itemId: item.itemId })
      else if (!route) addBottleneck(bottlenecks, { code: 'missing-input-route', itemId: item.itemId })
      else if (route.sourceItem !== item.itemId) addBottleneck(bottlenecks, { code: 'material-mismatch', itemId: item.itemId, connectionId: route.connection.id })
      else if (suppliedRatePerMinute + EPSILON < theoreticalRatePerMinute * item.quantity) addBottleneck(bottlenecks, { code: 'input-supply', itemId: item.itemId, connectionId: route.connection.id })
      return { ...itemDetails(item.itemId), quantity: item.quantity, requiredRatePerMinute, suppliedRatePerMinute, routeId: route?.connection.id ?? null }
    })
    const outputs = (recipe.outputs ?? []).map((item, index) => {
      const { consumers } = outputBinding(instance, index, recipe, outputRoutes)
      const routeOutputRate = consumers.reduce((total, route) => total + (routeFlows.get(route.connection.id) ?? 0), 0)
      const producedRatePerMinute = achievableRatePerMinute * finiteNonNegative(item.quantity)
      if (!consumers.some(route => route.sourceItem === item.itemId && route.targetItem === item.itemId)) addBottleneck(bottlenecks, { code: 'blocked-output', itemId: item.itemId })
      if (consumers.some(route => route.sourceItem !== item.itemId)) addBottleneck(bottlenecks, { code: 'material-mismatch', itemId: item.itemId })
      return { ...itemDetails(item.itemId), quantity: item.quantity, producedRatePerMinute, deliveredRatePerMinute: routeOutputRate, routeIds: consumers.map(route => route.connection.id), storedRatePerMinute: Math.max(0, producedRatePerMinute - routeOutputRate) }
    })
    if (cycleNodes.includes(instance.id)) addBottleneck(bottlenecks, { code: 'cycle' })
    return {
      instanceId: instance.id,
      machineId: instance.machineId,
      name: machinesById[instance.machineId]?.name ?? String(instance.machineId),
      recipeId: recipe.recipeId,
      recipeName: recipe.name,
      theoreticalRatePerMinute,
      achievableRatePerMinute,
      utilization: theoreticalRatePerMinute > 0 ? achievableRatePerMinute / theoreticalRatePerMinute : 0,
      inputs,
      outputs,
      bottlenecks,
    }
  })

  const transportResults = transportDevices.map(instance => {
    const portFlows = role => routes
      .filter(route => role === 'input' ? route.target?.id === instance.id : route.source?.id === instance.id)
      .map(route => ({
        portId: String(role === 'input' ? route.connection.to.portId : route.connection.from.portId),
        routeId: route.connection.id,
        itemId: route.sourceItem,
        flowRatePerMinute: routeFlows.get(route.connection.id) ?? 0,
      }))
    const inputs = portFlows('input')
    const outputs = portFlows('output')
    const itemIds = [...new Set([...inputs, ...outputs].map(port => port.itemId).filter(Boolean))]
    return {
      instanceId: instance.id,
      machineId: instance.machineId,
      name: machinesById[instance.machineId]?.name ?? String(instance.machineId),
      behavior: transportBehavior(instance.machineId),
      itemIds,
      mixed: mixedDevices.has(instance.id),
      throughputPerMinute: sum(outputs.map(port => port.flowRatePerMinute)),
      inputs,
      outputs,
    }
  })

  const materialIds = collectMaterialIds(instances, routes)
  const materials = Object.fromEntries(materialIds.map(itemId => {
    const sourceRoutes = routes.filter(route => route.sourceItem === itemId && isWarehouseSource(route))
    const sourceCapacityPerMinute = sourceRoutes.reduce((total, route) => total + sourceRate(route), 0)
    const supplyUsedPerMinute = sourceRoutes.reduce((total, route) => total + (routeFlows.get(route.connection.id) ?? 0), 0)
    const limit = materialLimitForDisplay(draft, itemId)
    return [itemId, {
      ...itemDetails(itemId),
      kind: materialKind(itemId),
      supplyLimitPerMinute: limit,
      sourceCapacityPerMinute,
      supplyUsedPerMinute,
      supplyRemainingPerMinute: limit === null ? null : Math.max(0, finiteNonNegative(limit) - supplyUsedPerMinute),
      sourceInstanceIds: [...new Set(sourceRoutes.map(route => route.source.id))],
    }]
  }))

  const connectionResults = routes.map(route => ({
    id: route.connection.id,
    itemId: route.sourceItem === route.targetItem ? route.sourceItem : null,
    sourceInstanceId: route.source?.id ?? null,
    targetInstanceId: route.target?.id ?? null,
    flowRatePerMinute: routeFlows.get(route.connection.id) ?? 0,
    capacityPerMinute: Number.isFinite(route.routeCapacityPerMinute) ? route.routeCapacityPerMinute : null,
    pathLength: route.connection.path?.length ?? 0,
    materialMatches: route.sourceItem === route.targetItem,
  }))

  const conservationViolations = connectionResults
    .filter(connection => connection.flowRatePerMinute < -EPSILON)
    .map(connection => ({ code: 'negative-flow', connectionId: connection.id }))
  for (const machine of machines) {
    for (const output of machine.outputs) {
      if (output.deliveredRatePerMinute > output.producedRatePerMinute + EPSILON) conservationViolations.push({ code: 'output-exceeds-production', instanceId: machine.instanceId, itemId: output.itemId })
    }
  }
  for (const instance of transportDevices) {
    for (const group of transportGroups(instance)) {
      const { inputs, outputs } = groupRoutes(instance, group, inputRoutesByPort, outputRoutes)
      const inflow = sum(inputs.map(route => routeFlows.get(route.connection.id) ?? 0))
      const outflow = sum(outputs.map(route => routeFlows.get(route.connection.id) ?? 0))
      if (Math.abs(inflow - outflow) > 1e-6) conservationViolations.push({ code: 'transport-imbalance', instanceId: instance.id })
    }
  }

  return {
    analyzed: cycleNodes.length === 0,
    units: 'per-minute',
    assumptions: {
      outputStorage: 'required-route',
      power: 'not-modeled',
      transport: 'unlimited-unless-route-capacity-is-set',
      transportDevices: 'equal-share-with-redistribution',
      mixedBelts: 'not-analyzed',
      sourceAllocation: 'connection-order-first-come',
    },
    iterations,
    cycleInstanceIds: cycleNodes,
    materials,
    machines,
    transportDevices: transportResults,
    connections: connectionResults,
    issues,
    conservation: { valid: conservationViolations.length === 0, violations: conservationViolations },
  }
}

export const calculateThroughput = analyzeThroughput
export const analyzeProduction = analyzeThroughput
