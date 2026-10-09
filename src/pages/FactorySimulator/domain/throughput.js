import {
  WAREHOUSE_PICKUP_MACHINE_ID,
  machinesById,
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
const TERMINAL_SINK_MACHINE_IDS = new Set([168, 169])

function finiteNonNegative(value) {
  const number = Number(value)
  return Number.isFinite(number) && number >= 0 ? number : 0
}

function instanceKey(instanceId, portId) {
  return `${instanceId}:${portId}`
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

function routeItemInfo(draft, connection) {
  const source = (draft.instances ?? []).find(instance => instance.id === connection.from?.instanceId)
  const target = (draft.instances ?? []).find(instance => instance.id === connection.to?.instanceId)
  const fromPort = source ? portFor(source, connection.from?.portId) : null
  const toPort = target ? portFor(target, connection.to?.portId) : null
  const sourceRecipe = recipeForInstance(source)
  const targetRecipe = recipeForInstance(target)
  const sourceIndex = Number(fromPort?.index)
  const sourceOutputs = sourceRecipe?.outputs ?? []
  const sourceItem = Number(source?.machineId) === WAREHOUSE_PICKUP_MACHINE_ID
    ? source?.config?.outputItemId || null
    : sourceOutputs.length === 1 ? sourceOutputs[0].itemId : sourceOutputs[sourceIndex]?.itemId ?? null
  const targetInput = targetRecipe?.inputs?.find(item => item.itemId === sourceItem) ?? null
  const targetItem = isTerminalSink(target)
    ? sourceItem
    : targetInput?.itemId ?? null
  const sourceQuantity = sourceOutputs.length === 1 ? sourceOutputs[0].quantity : sourceOutputs[sourceIndex]?.quantity ?? 0
  const targetQuantity = isTerminalSink(target)
    ? 1
    : targetInput?.quantity ?? 0
  return {
    connection,
    source,
    target,
    fromPort,
    toPort,
    sourceRecipe,
    targetRecipe,
    isTerminalSink: isTerminalSink(target),
    sourceItem,
    targetItem,
    sourceQuantity: finiteNonNegative(sourceQuantity),
    targetQuantity: finiteNonNegative(targetQuantity),
    routeCapacityPerMinute: Number.isFinite(Number(connection.capacityPerMinute))
      ? finiteNonNegative(connection.capacityPerMinute)
      : Infinity,
  }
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

function allocateSourceRoutes(routes, draft, rates) {
  const allocations = new Map()
  const byMaterial = new Map()
  routes.filter(route => Number(route.source?.machineId) === WAREHOUSE_PICKUP_MACHINE_ID && route.sourceItem)
    .forEach(route => {
      if (!byMaterial.has(route.sourceItem)) byMaterial.set(route.sourceItem, [])
      byMaterial.get(route.sourceItem).push(route)
    })

  for (const [itemId, materialRoutes] of byMaterial) {
    let remaining = materialLimit(draft, itemId)
    for (const route of materialRoutes) {
      const demand = targetDemand(route, rates)
      const available = Math.min(sourceRate(route), demand)
      const allocated = Math.min(available, remaining)
      allocations.set(route.connection.id, allocated)
      if (Number.isFinite(remaining)) remaining = Math.max(0, remaining - allocated)
    }
  }
  return allocations
}

function allocateOutputRoutes(routes, rates) {
  const allocations = new Map()
  const bySourceItem = new Map()
  routes
    .filter(route => Number(route.source?.machineId) !== WAREHOUSE_PICKUP_MACHINE_ID && route.sourceItem && route.sourceItem === route.targetItem)
    .forEach(route => {
      const key = `${route.source?.id}:${route.sourceItem}`
      if (!bySourceItem.has(key)) bySourceItem.set(key, [])
      bySourceItem.get(key).push(route)
    })

  for (const outputRoutes of bySourceItem.values()) {
    const produced = (rates.get(outputRoutes[0].source.id) ?? 0) * outputRoutes[0].sourceQuantity
    const share = outputRoutes.length > 0 ? produced / outputRoutes.length : 0
    for (const route of outputRoutes) {
      allocations.set(route.connection.id, Math.min(share, targetDemand(route, rates), route.routeCapacityPerMinute))
    }
  }
  return allocations
}

function routeFlow(route, rates, sourceAllocations, outputAllocations) {
  if (!route.sourceItem || (route.targetItem && route.sourceItem !== route.targetItem)) return 0
  const demand = targetDemand(route, rates)
  if (Number(route.source?.machineId) === WAREHOUSE_PICKUP_MACHINE_ID) return Math.min(sourceAllocations.get(route.connection.id) ?? 0, demand)
  return outputAllocations.get(route.connection.id) ?? 0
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
  const routes = (draft?.connections ?? []).map(connection => routeItemInfo(draft, connection))
  const cycleNodes = detectCycles(instances, routes)
  const issues = []

  for (const instance of instances) {
    if (Number(instance.machineId) === WAREHOUSE_PICKUP_MACHINE_ID && !instance.config?.outputItemId) {
      issues.push({ code: 'source-unconfigured', instanceId: instance.id, severity: 'warning' })
    }
  }
  for (const route of routes) {
    if (!route.sourceItem || !route.targetItem) {
      issues.push({ code: 'unsupported-route-device', connectionId: route.connection.id, severity: 'warning' })
    } else if (route.sourceItem !== route.targetItem) {
      issues.push({ code: 'material-mismatch', connectionId: route.connection.id, itemId: route.targetItem, sourceItemId: route.sourceItem, severity: 'error' })
    }
  }
  if (cycleNodes.length) issues.push({ code: 'cycle', instanceIds: cycleNodes, severity: 'warning' })

  const rates = new Map(production.map(({ instance, recipe }) => [instance.id, cycleRate(recipe)]))
  const inputRoute = new Map()
  const outputRoutes = new Map()
  for (const route of routes) {
    inputRoute.set(instanceKey(route.target?.id, route.toPort?.id), route)
    const key = instanceKey(route.source?.id, route.fromPort?.id)
    if (!outputRoutes.has(key)) outputRoutes.set(key, [])
    outputRoutes.get(key).push(route)
  }

  let sourceAllocations = new Map()
  let routeFlows = new Map()
  let iterations = 0
  if (!cycleNodes.length) {
    for (; iterations < maxIterations; iterations++) {
      sourceAllocations = allocateSourceRoutes(routes, draft, rates)
      const outputAllocations = allocateOutputRoutes(routes, rates)
      const nextRates = new Map(rates)
      for (const { instance, recipe } of production) {
        let achievable = cycleRate(recipe)
        const bottleneckCandidates = []
        const bindings = inputBindings(instance, recipe, inputRoute)
        for (let index = 0; index < (recipe.inputs ?? []).length; index++) {
          const expected = recipe.inputs[index]
          const { route } = bindings[index]
          const flow = route ? routeFlow(route, rates, sourceAllocations, outputAllocations) : 0
          const candidate = expected.quantity > 0 ? flow / expected.quantity : achievable
          if (candidate < achievable - EPSILON) bottleneckCandidates.push(candidate)
          achievable = Math.min(achievable, candidate)
        }
        for (let index = 0; index < (recipe.outputs ?? []).length; index++) {
          const output = recipe.outputs[index]
          const { consumers } = outputBinding(instance, index, recipe, outputRoutes)
          const validConsumers = consumers.filter(route => route.sourceItem === output.itemId && route.targetItem === output.itemId)
          if (!validConsumers.length) {
            bottleneckCandidates.push(0)
            achievable = 0
            continue
          }
          const perRouteCapacity = Math.min(...validConsumers.map(route => Math.min(targetDemand(route, rates), route.routeCapacityPerMinute)))
          const routeBound = output.quantity > 0 ? perRouteCapacity * validConsumers.length / output.quantity : 0
          if (routeBound < achievable - EPSILON) bottleneckCandidates.push(routeBound)
          achievable = Math.min(achievable, routeBound)
        }
        nextRates.set(instance.id, Math.max(0, achievable))
        // Keep the calculation deterministic even when a malformed recipe has
        // no usable cycle duration.
        if (!Number.isFinite(nextRates.get(instance.id))) nextRates.set(instance.id, 0)
        void bottleneckCandidates
      }
      let changed = false
      for (const [id, next] of nextRates) {
        if (Math.abs((rates.get(id) ?? 0) - next) > EPSILON) changed = true
        rates.set(id, next)
      }
      if (!changed) break
    }
    sourceAllocations = allocateSourceRoutes(routes, draft, rates)
    const outputAllocations = allocateOutputRoutes(routes, rates)
    for (const route of routes) routeFlows.set(route.connection.id, routeFlow(route, rates, sourceAllocations, outputAllocations))
  }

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
      const routeOutputRate = consumers.reduce((sum, route) => sum + (routeFlows.get(route.connection.id) ?? 0), 0)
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

  const materialIds = collectMaterialIds(instances, routes)
  const materials = Object.fromEntries(materialIds.map(itemId => {
    const sourceRoutes = routes.filter(route => route.sourceItem === itemId && Number(route.source?.machineId) === WAREHOUSE_PICKUP_MACHINE_ID)
    const sourceCapacityPerMinute = sourceRoutes.reduce((sum, route) => sum + sourceRate(route), 0)
    const supplyUsedPerMinute = sourceRoutes.reduce((sum, route) => sum + (sourceAllocations.get(route.connection.id) ?? 0), 0)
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

  return {
    analyzed: cycleNodes.length === 0,
    units: 'per-minute',
    assumptions: {
      outputStorage: 'required-route',
      power: 'not-modeled',
      transport: 'unlimited-unless-route-capacity-is-set',
      sourceAllocation: 'connection-order-first-come',
    },
    iterations,
    cycleInstanceIds: cycleNodes,
    materials,
    machines,
    connections: connectionResults,
    issues,
    conservation: { valid: conservationViolations.length === 0, violations: conservationViolations },
  }
}

export const calculateThroughput = analyzeThroughput
export const analyzeProduction = analyzeThroughput
