import test from 'node:test'
import assert from 'node:assert/strict'
import {
  SIZE,
  addConnection,
  emptyDraft,
  occupiedCells,
  placeInstance,
  worldPortsForInstance,
} from '../src/pages/FactorySimulator/domain/model.js'
import { analyzeThroughput } from '../src/pages/FactorySimulator/domain/throughput.js'

const SPLITTER = 165
const MERGER = 337
const BRIDGE = 164

function place(draft, machineId, anchor, extra = {}) {
  const next = placeInstance(draft, machineId, anchor)
  assert.ok(next, `could not place ${machineId} at ${anchor}`)
  const instance = next.instances.at(-1)
  Object.assign(instance, extra)
  return { draft: next, id: instance.id }
}

function portOnSide(draft, instanceId, role, side) {
  const instance = draft.instances.find(item => item.id === instanceId)
  return worldPortsForInstance(instance).find(port => port.role === role && port.outwardDirections.includes(side))
}

function portById(draft, instanceId, portId) {
  const instance = draft.instances.find(item => item.id === instanceId)
  return worldPortsForInstance(instance).find(port => port.id === portId)
}

// Connect two ports with the shortest free belt path.
function connect(draft, fromId, fromPort, toId, toPort) {
  const blocked = occupiedCells(draft)
  const goals = new Set(toPort.outwardCells)
  const queue = fromPort.outwardCells.filter(cell => !blocked.has(cell)).map(cell => [cell])
  const seen = new Set(queue.map(path => path[0]))
  while (queue.length) {
    const path = queue.shift()
    const cell = path.at(-1)
    if (goals.has(cell)) {
      const next = addConnection(draft, { instanceId: fromId, portId: fromPort.id }, { instanceId: toId, portId: toPort.id }, path)
      assert.ok(next, `route ${fromId}:${fromPort.id} -> ${toId}:${toPort.id} is invalid`)
      return next
    }
    const row = Math.floor(cell / SIZE)
    const column = cell % SIZE
    for (const [dr, dc] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
      const r = row + dr
      const c = column + dc
      const neighbor = r * SIZE + c
      if (r < 0 || c < 0 || r >= SIZE || c >= SIZE || blocked.has(neighbor) || seen.has(neighbor)) continue
      seen.add(neighbor)
      queue.push([...path, neighbor])
    }
  }
  throw new Error(`no belt path from ${fromId}:${fromPort.id} to ${toId}:${toPort.id}`)
}

function warehouse(draft, anchor, itemId, rate) {
  return place(draft, 170, anchor, { config: { outputItemId: itemId, outputRatePerMinute: rate } })
}

function warehouseOutput(draft, id) {
  return portById(draft, id, 'output-0')
}

function storageInput(draft, id) {
  return portById(draft, id, 'input-0')
}

// A component machine (5 iron nugget/min at full rate) whose output-1 feeds a
// storage box placed above it.
function componentWithStorage(draft, anchor) {
  const machine = place(draft, 171, anchor, { recipeId: 'component_iron_cmpt_1' })
  const storage = place(machine.draft, 169, anchor - 60)
  const next = connect(storage.draft, machine.id, portById(storage.draft, machine.id, 'output-1'), storage.id, storageInput(storage.draft, storage.id))
  return { draft: next, id: machine.id, input: portById(next, machine.id, 'input-1') }
}

function connectionBetween(result, sourceId, targetId) {
  return result.connections.find(connection => connection.sourceInstanceId === sourceId && connection.targetInstanceId === targetId)
}

function warehouseToComponent(draft, warehouseAnchor, componentAnchor, path) {
  let next = placeInstance(draft, 170, warehouseAnchor)
  next = placeInstance(next, 171, componentAnchor)
  next = placeInstance(next, 169, componentAnchor + 3)
  next.instances.find(instance => instance.machineId === 170 && instance.anchor === warehouseAnchor).config = {
    outputItemId: 'item_iron_nugget',
    outputRatePerMinute: 60,
  }
  next.instances.find(instance => instance.machineId === 171 && instance.anchor === componentAnchor).recipeId = 'component_iron_cmpt_1'
  const warehouse = next.instances.find(instance => instance.machineId === 170 && instance.anchor === warehouseAnchor)
  const component = next.instances.find(instance => instance.machineId === 171 && instance.anchor === componentAnchor)
  const storage = next.instances.find(instance => instance.machineId === 169 && instance.anchor === componentAnchor + 3)
  const output = worldPortsForInstance(warehouse).find(port => port.role === 'output')
  const input = worldPortsForInstance(component).find(port => port.id === 'input-0')
  const componentOutput = worldPortsForInstance(component).find(port => port.id === 'output-0')
  const storageInput = worldPortsForInstance(storage).find(port => port.role === 'input')
  next = addConnection(next, { instanceId: warehouse.id, portId: output.id }, { instanceId: component.id, portId: input.id }, path)
  return addConnection(next, { instanceId: component.id, portId: componentOutput.id }, { instanceId: storage.id, portId: storageInput.id }, [componentAnchor - 20, componentAnchor - 19, componentAnchor - 18, componentAnchor - 17, componentAnchor - 16])
}

test('limits the reference production chain by the configured material budget', () => {
  let draft = warehouseToComponent(emptyDraft(), 100, 44, [121, 122, 123, 103, 104])
  draft.materialLimits.item_iron_nugget = 3

  const result = analyzeThroughput(draft)
  const machine = result.machines[0]

  assert.equal(machine.theoreticalRatePerMinute, 5)
  assert.equal(machine.achievableRatePerMinute, 3)
  assert.equal(machine.outputs[0].producedRatePerMinute, 3)
  assert.equal(machine.bottlenecks[0].code, 'input-supply')
  assert.equal(result.materials.item_iron_nugget.supplyUsedPerMinute, 3)
  assert.equal(result.materials.item_iron_nugget.supplyRemainingPerMinute, 0)
  assert.equal(result.conservation.valid, true)
})

test('shares one material budget across multiple source routes', () => {
  let draft = warehouseToComponent(emptyDraft(), 100, 44, [121, 122, 123, 103, 104])
  draft = warehouseToComponent(draft, 200, 244, [221, 241, 261, 281, 301, 302, 303, 304])
  draft.materialLimits.item_iron_nugget = 6

  const result = analyzeThroughput(draft)
  const rates = result.machines.map(machine => machine.achievableRatePerMinute)

  assert.deepEqual(rates, [5, 1])
  assert.equal(result.materials.item_iron_nugget.supplyUsedPerMinute, 6)
  assert.equal(result.connections.filter(connection => connection.sourceInstanceId?.startsWith('machine-')).reduce((sum, connection) => sum + connection.flowRatePerMinute, 0), 12)
})

test('does not multiply route capacity by serial belt length', () => {
  const short = warehouseToComponent(emptyDraft(), 100, 44, [121, 122, 123, 103, 104])
  const long = warehouseToComponent(emptyDraft(), 100, 44, [121, 141, 161, 181, 201, 221, 241, 261, 281, 301, 302, 282, 262, 242, 222, 202, 182, 162, 142, 122, 123, 103, 104])
  short.materialLimits.item_iron_nugget = null
  long.materialLimits.item_iron_nugget = null

  const shortResult = analyzeThroughput(short)
  const longResult = analyzeThroughput(long)

  assert.equal(shortResult.connections[0].flowRatePerMinute, 5)
  assert.equal(longResult.connections[0].flowRatePerMinute, 5)
  assert.notEqual(shortResult.connections[0].pathLength, longResult.connections[0].pathLength)
})

test('allows a recipe input to use any compatible belt inlet', () => {
  let draft = placeInstance(emptyDraft(), 170, 225)
  draft = placeInstance(draft, 172, 270)
  draft = placeInstance(draft, 169, 275)
  const warehouse = draft.instances.find(instance => instance.machineId === 170)
  const shaper = draft.instances.find(instance => instance.machineId === 172)
  const storage = draft.instances.find(instance => instance.machineId === 169)
  warehouse.config = { outputItemId: 'item_iron_nugget', outputRatePerMinute: 60 }
  shaper.recipeId = 'shaper_iron_bottle_1'
  const output = worldPortsForInstance(warehouse).find(port => port.role === 'output')
  const middleInput = worldPortsForInstance(shaper).find(port => port.id === 'input-1')
  const shaperOutput = worldPortsForInstance(shaper).find(port => port.id === 'output-0')
  const storageInput = worldPortsForInstance(storage).find(port => port.role === 'input')
  draft = addConnection(
    draft,
    { instanceId: warehouse.id, portId: output.id },
    { instanceId: shaper.id, portId: middleInput.id },
    [246, 266, 286, 306, 326, 327, 328, 329, 330, 331],
  )
  draft = addConnection(
    draft,
    { instanceId: shaper.id, portId: shaperOutput.id },
    { instanceId: storage.id, portId: storageInput.id },
    [250, 251, 252, 253, 254, 255, 256],
  )
  draft.materialLimits.item_iron_nugget = null

  const result = analyzeThroughput(draft)

  assert.equal(result.machines[0].achievableRatePerMinute, 5)
  assert.equal(result.machines[0].inputs[0].suppliedRatePerMinute, 10)
  assert.equal(result.machines[0].bottlenecks.length, 0)
})

test('treats warehouse storage as an unlimited output sink', () => {
  let draft = placeInstance(emptyDraft(), 170, 225)
  draft = placeInstance(draft, 172, 270)
  draft = placeInstance(draft, 169, 275)
  const warehouse = draft.instances.find(instance => instance.machineId === 170)
  const shaper = draft.instances.find(instance => instance.machineId === 172)
  const storage = draft.instances.find(instance => instance.machineId === 169)
  warehouse.config = { outputItemId: 'item_iron_nugget', outputRatePerMinute: 60 }
  shaper.recipeId = 'shaper_iron_bottle_1'
  const warehouseOutput = worldPortsForInstance(warehouse).find(port => port.role === 'output')
  const shaperInput = worldPortsForInstance(shaper).find(port => port.id === 'input-0')
  const shaperOutput = worldPortsForInstance(shaper).find(port => port.id === 'output-0')
  const storageInput = worldPortsForInstance(storage).find(port => port.role === 'input')
  draft = addConnection(draft, { instanceId: warehouse.id, portId: warehouseOutput.id }, { instanceId: shaper.id, portId: shaperInput.id }, [246, 266, 286, 306, 326, 327, 328, 329, 330])
  draft = addConnection(draft, { instanceId: shaper.id, portId: shaperOutput.id }, { instanceId: storage.id, portId: storageInput.id }, [250, 251, 252, 253, 254, 255, 256])
  draft.materialLimits.item_iron_nugget = null

  const result = analyzeThroughput(draft)

  assert.equal(result.machines[0].achievableRatePerMinute, 5)
  assert.equal(result.machines[0].outputs[0].deliveredRatePerMinute, 5)
  assert.equal(result.connections[1].itemId, 'item_iron_bottle')
  assert.equal(result.issues.some(issue => issue.code === 'unsupported-route-device'), false)
})

test('splits a single recipe output across every connected output port', () => {
  let draft = placeInstance(emptyDraft(), 170, 225)
  draft = placeInstance(draft, 172, 270)
  draft = placeInstance(draft, 169, 275)
  draft = placeInstance(draft, 169, 335)
  const warehouse = draft.instances.find(instance => instance.machineId === 170)
  const shaper = draft.instances.find(instance => instance.machineId === 172)
  const storages = draft.instances.filter(instance => instance.machineId === 169)
  warehouse.config = { outputItemId: 'item_iron_nugget', outputRatePerMinute: 60 }
  shaper.recipeId = 'shaper_iron_bottle_1'
  const warehouseOutput = worldPortsForInstance(warehouse).find(port => port.role === 'output')
  const shaperInput = worldPortsForInstance(shaper).find(port => port.id === 'input-0')
  const shaperOutput0 = worldPortsForInstance(shaper).find(port => port.id === 'output-0')
  const shaperOutput2 = worldPortsForInstance(shaper).find(port => port.id === 'output-2')
  const storageInputs = storages.map(storage => worldPortsForInstance(storage).find(port => port.role === 'input'))
  draft = addConnection(draft, { instanceId: warehouse.id, portId: warehouseOutput.id }, { instanceId: shaper.id, portId: shaperInput.id }, [246, 266, 286, 306, 326, 327, 328, 329, 330])
  draft = addConnection(draft, { instanceId: shaper.id, portId: shaperOutput0.id }, { instanceId: storages[0].id, portId: storageInputs[0].id }, [250, 251, 252, 253, 254, 255, 256])
  draft = addConnection(draft, { instanceId: shaper.id, portId: shaperOutput2.id }, { instanceId: storages[1].id, portId: storageInputs[1].id }, [273, 274, 294, 314, 315, 316])
  draft.materialLimits.item_iron_nugget = null

  const result = analyzeThroughput(draft)

  assert.equal(result.machines[0].achievableRatePerMinute, 5)
  assert.equal(result.machines[0].outputs[0].deliveredRatePerMinute, 5)
  assert.equal(result.connections[1].flowRatePerMinute, 2.5)
  assert.equal(result.connections[2].flowRatePerMinute, 2.5)
})

function splitterLayout({ secondConsumer, supplyRate, limit }) {
  const source = warehouse(emptyDraft(), 360, 'item_iron_nugget', supplyRate)
  const splitter = place(source.draft, SPLITTER, 301)
  let draft = connect(splitter.draft, source.id, warehouseOutput(splitter.draft, source.id), splitter.id, portOnSide(splitter.draft, splitter.id, 'input', 'south'))
  const first = componentWithStorage(draft, 104)
  draft = connect(first.draft, splitter.id, portOnSide(first.draft, splitter.id, 'output', 'north'), first.id, first.input)
  let secondId
  if (secondConsumer === 'machine') {
    const second = componentWithStorage(draft, 110)
    secondId = second.id
    draft = connect(second.draft, splitter.id, portOnSide(second.draft, splitter.id, 'output', 'east'), second.id, second.input)
  } else {
    const storage = place(draft, 169, 316)
    secondId = storage.id
    draft = connect(storage.draft, splitter.id, portOnSide(storage.draft, splitter.id, 'output', 'east'), storage.id, storageInput(storage.draft, storage.id))
  }
  draft.materialLimits.item_iron_nugget = limit
  return { draft, splitterId: splitter.id, firstId: first.id, secondId }
}

test('a splitter shares a limited supply evenly between consumers', () => {
  const { draft, splitterId, firstId, secondId } = splitterLayout({ secondConsumer: 'machine', supplyRate: 60, limit: 6 })

  const result = analyzeThroughput(draft)

  assert.deepEqual(result.machines.map(machine => machine.achievableRatePerMinute), [3, 3])
  assert.equal(connectionBetween(result, splitterId, firstId).flowRatePerMinute, 3)
  assert.equal(connectionBetween(result, splitterId, secondId).flowRatePerMinute, 3)
  assert.equal(result.transportDevices[0].throughputPerMinute, 6)
  assert.equal(result.materials.item_iron_nugget.supplyUsedPerMinute, 6)
  assert.equal(result.issues.length, 0)
  assert.equal(result.conservation.valid, true)
})

test('a splitter passes a saturated output share to its other outputs', () => {
  const { draft, splitterId, firstId, secondId } = splitterLayout({ secondConsumer: 'storage', supplyRate: 12, limit: null })

  const result = analyzeThroughput(draft)

  assert.equal(result.machines[0].achievableRatePerMinute, 5)
  assert.equal(connectionBetween(result, splitterId, firstId).flowRatePerMinute, 5)
  assert.equal(connectionBetween(result, splitterId, secondId).flowRatePerMinute, 7)
  assert.equal(result.materials.item_iron_nugget.supplyUsedPerMinute, 12)
  assert.equal(result.conservation.valid, true)
})

function mergerLayout(secondItemId, consumer) {
  const first = warehouse(emptyDraft(), 360, 'item_iron_nugget', 3)
  const second = warehouse(first.draft, 368, secondItemId, 3)
  const merger = place(second.draft, MERGER, 285)
  let draft = connect(merger.draft, first.id, warehouseOutput(merger.draft, first.id), merger.id, portOnSide(merger.draft, merger.id, 'input', 'west'))
  draft = connect(draft, second.id, warehouseOutput(draft, second.id), merger.id, portOnSide(draft, merger.id, 'input', 'east'))
  let consumerId
  if (consumer === 'machine') {
    const machine = componentWithStorage(draft, 104)
    consumerId = machine.id
    draft = connect(machine.draft, merger.id, portOnSide(machine.draft, merger.id, 'output', 'north'), machine.id, machine.input)
  } else {
    const storage = place(draft, 169, 124)
    consumerId = storage.id
    draft = connect(storage.draft, merger.id, portOnSide(storage.draft, merger.id, 'output', 'north'), storage.id, storageInput(storage.draft, storage.id))
  }
  draft.materialLimits.item_iron_nugget = null
  draft.materialLimits[secondItemId] = null
  return { draft, firstId: first.id, secondId: second.id, mergerId: merger.id, consumerId }
}

test('a merger combines two sources of the same material', () => {
  const { draft, firstId, secondId, mergerId, consumerId } = mergerLayout('item_iron_nugget', 'machine')

  const result = analyzeThroughput(draft)

  assert.equal(result.machines[0].achievableRatePerMinute, 5)
  assert.equal(connectionBetween(result, firstId, mergerId).flowRatePerMinute, 2.5)
  assert.equal(connectionBetween(result, secondId, mergerId).flowRatePerMinute, 2.5)
  assert.equal(connectionBetween(result, mergerId, consumerId).flowRatePerMinute, 5)
  assert.equal(result.materials.item_iron_nugget.supplyUsedPerMinute, 5)
  assert.equal(result.conservation.valid, true)
})

test('a merger mixing two materials is reported and left unanalysed', () => {
  const { draft, mergerId, consumerId } = mergerLayout('item_copper_nugget', 'storage')

  const result = analyzeThroughput(draft)

  const mixed = result.issues.find(issue => issue.code === 'mixed-belt-unsupported')
  assert.equal(mixed.instanceId, mergerId)
  assert.deepEqual(mixed.itemIds.sort(), ['item_copper_nugget', 'item_iron_nugget'])
  assert.equal(connectionBetween(result, mergerId, consumerId).itemId, null)
  assert.equal(result.connections.every(connection => connection.flowRatePerMinute === 0), true)
  assert.equal(result.transportDevices[0].mixed, true)
  assert.equal(result.conservation.valid, true)
})

test('bridge channels carry crossing materials without mixing', () => {
  const iron = warehouse(emptyDraft(), 309, 'item_iron_nugget', 10)
  const copper = warehouse(iron.draft, 200, 'item_copper_nugget', 7)
  const bridge = place(copper.draft, BRIDGE, 210)
  const north = place(bridge.draft, 169, 49)
  const east = place(north.draft, 169, 216)
  let draft = east.draft
  draft = connect(draft, iron.id, warehouseOutput(draft, iron.id), bridge.id, portOnSide(draft, bridge.id, 'input', 'south'))
  draft = connect(draft, bridge.id, portOnSide(draft, bridge.id, 'output', 'north'), north.id, storageInput(draft, north.id))
  draft = connect(draft, copper.id, warehouseOutput(draft, copper.id), bridge.id, portOnSide(draft, bridge.id, 'input', 'west'))
  draft = connect(draft, bridge.id, portOnSide(draft, bridge.id, 'output', 'east'), east.id, storageInput(draft, east.id))
  draft.materialLimits.item_iron_nugget = null
  draft.materialLimits.item_copper_nugget = null

  const result = analyzeThroughput(draft)

  const toNorth = connectionBetween(result, bridge.id, north.id)
  const toEast = connectionBetween(result, bridge.id, east.id)
  assert.equal(toNorth.itemId, 'item_iron_nugget')
  assert.equal(toNorth.flowRatePerMinute, 10)
  assert.equal(toEast.itemId, 'item_copper_nugget')
  assert.equal(toEast.flowRatePerMinute, 7)
  assert.equal(result.issues.length, 0)
  assert.equal(result.conservation.valid, true)
})

test('a transport input without a matching output is reported as blocked', () => {
  const source = warehouse(emptyDraft(), 360, 'item_iron_nugget', 10)
  const bridge = place(source.draft, BRIDGE, 301)
  const draft = connect(bridge.draft, source.id, warehouseOutput(bridge.draft, source.id), bridge.id, portOnSide(bridge.draft, bridge.id, 'input', 'south'))
  draft.materialLimits.item_iron_nugget = null

  const result = analyzeThroughput(draft)

  assert.ok(result.issues.some(issue => issue.code === 'blocked-transport-output' && issue.instanceId === bridge.id))
  assert.equal(result.connections[0].flowRatePerMinute, 0)
  assert.equal(result.materials.item_iron_nugget.supplyUsedPerMinute, 0)
})
