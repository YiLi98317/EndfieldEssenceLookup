import test from 'node:test'
import assert from 'node:assert/strict'
import {
  addConnection,
  emptyDraft,
  placeInstance,
  worldPortsForInstance,
} from '../src/pages/FactorySimulator/model.js'
import { analyzeThroughput } from '../src/pages/FactorySimulator/throughput.js'

function warehouseToComponent(draft, warehouseAnchor, componentAnchor, path) {
  let next = placeInstance(draft, 170, warehouseAnchor)
  next = placeInstance(next, 171, componentAnchor)
  next.instances.find(instance => instance.machineId === 170 && instance.anchor === warehouseAnchor).config = {
    outputItemId: 'item_iron_nugget',
    outputRatePerMinute: 60,
  }
  next.instances.find(instance => instance.machineId === 171 && instance.anchor === componentAnchor).recipeId = 'component_iron_cmpt_1'
  const warehouse = next.instances.find(instance => instance.machineId === 170 && instance.anchor === warehouseAnchor)
  const component = next.instances.find(instance => instance.machineId === 171 && instance.anchor === componentAnchor)
  const output = worldPortsForInstance(warehouse).find(port => port.role === 'output')
  const input = worldPortsForInstance(component).find(port => port.id === 'input-0')
  return addConnection(next, { instanceId: warehouse.id, portId: output.id }, { instanceId: component.id, portId: input.id }, path)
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
  assert.equal(result.connections.reduce((sum, connection) => sum + connection.flowRatePerMinute, 0), 6)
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
