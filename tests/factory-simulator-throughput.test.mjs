import test from 'node:test'
import assert from 'node:assert/strict'
import {
  addConnection,
  emptyDraft,
  placeInstance,
  worldPortsForInstance,
} from '../src/pages/FactorySimulator/domain/model.js'
import { analyzeThroughput } from '../src/pages/FactorySimulator/domain/throughput.js'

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
