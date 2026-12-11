import test from 'node:test'
import assert from 'node:assert/strict'
import {
  SCHEMA_VERSION,
  addConnection,
  connectionAtCell,
  deserializeDraft,
  emptyDraft,
  footprintCells,
  occupiedCells,
  orientedFootprintFor,
  removeConnection,
  placeConveyor,
  placeInstance,
  removeLooseConveyors,
  rotateInstance,
  serializeDraft,
  sanitizeDraft,
  transportBehavior,
  transportInputPortIds,
  transportOutputPortIds,
  validateConnection,
  worldPortsForInstance,
} from '../src/pages/FactorySimulator/domain/model.js'

const SPLITTER = 165
const MERGER = 337
const BRIDGE = 164

function portSides(instance) {
  return Object.fromEntries(worldPortsForInstance(instance).map(port => [port.id, port.outwardDirections]))
}

test('sanitizes the V2 draft and preserves valid machine and conveyor state', () => {
  const draft = sanitizeDraft({
    schemaVersion: SCHEMA_VERSION,
    instances: [{ id: 'machine-1', machineId: 176, anchor: 42, rotation: 0, recipeId: null, config: { outputItemId: 'item_xiranite_powder', outputRatePerMinute: 60 } }],
    looseConveyorCells: [0],
    connections: [],
    limits: { ore: 12, water: 4, gas: 0 },
  })

  assert.equal(draft.schemaVersion, SCHEMA_VERSION)
  assert.equal(draft.instances.length, 1)
  assert.deepEqual(draft.looseConveyorCells, [0])
  assert.deepEqual(draft.limits, { ore: 12, water: 4, gas: 0 })
  assert.equal(draft.instances[0].machineId, 176)
  assert.equal(draft.instances[0].rotation, 0)
  assert.deepEqual(draft.instances[0].config, { outputItemId: 'item_xiranite_powder', outputRatePerMinute: 60 })
})

test('keeps per-material limits separate from legacy resource budgets', () => {
  const draft = sanitizeDraft({
    limits: { ore: 12, water: 4, gas: 0 },
    materialLimits: { item_iron_nugget: null, item_iron_cmpt: 3, invalid: -1 },
  })

  assert.deepEqual(draft.limits, { ore: 12, water: 4, gas: 0 })
  assert.deepEqual(draft.materialLimits, { item_iron_nugget: null, item_iron_cmpt: 3 })
})

test('serializes and reloads a V2 draft while dropping invalid recipe references', () => {
  const draft = placeInstance(emptyDraft(), 171, 42)
  draft.instances[0].recipeId = 'component_iron_cmpt_1'
  const restored = deserializeDraft(serializeDraft(draft))

  assert.deepEqual(restored, draft)
  assert.equal(deserializeDraft('{not-json}').instances.length, 0)
  const invalidRecipe = deserializeDraft(JSON.stringify({
    schemaVersion: SCHEMA_VERSION,
    instances: [{ id: 'machine-1', machineId: 171, anchor: 42, recipeId: 'not-a-machine-recipe' }],
  }))
  assert.equal(invalidRecipe.instances[0].recipeId, null)
})

test('places machines with derived footprint occupancy and rejects collisions', () => {
  const draft = emptyDraft()
  const placed = placeInstance(draft, 176, 100)

  assert.ok(placed)
  assert.equal(placed.instances.length, 1)
  assert.equal(occupiedCells(placed).size, 24)
  assert.equal(placeInstance(placed, 170, 100), null)
})

test('rotates a rectangular machine and derives the swapped footprint', () => {
  const placed = placeInstance(emptyDraft(), 176, 100)
  const instanceId = placed.instances[0].id
  const rotated = rotateInstance(placed, instanceId)

  assert.ok(rotated)
  assert.equal(rotated.instances[0].rotation, 90)
  assert.deepEqual(orientedFootprintFor(176, 90), { width: 4, height: 6 })
  assert.equal(footprintCells(176, 100, 90).length, 24)
})

test('loose conveyors occupy cells but do not become machine instances', () => {
  const machine = placeInstance(emptyDraft(), 170, 100)
  const withBelt = placeConveyor(machine, 50)

  assert.ok(withBelt)
  assert.deepEqual(withBelt.looseConveyorCells, [50])
  assert.equal(withBelt.instances.length, 1)
  assert.equal(placeConveyor(withBelt, 100), null)
  assert.equal(occupiedCells(withBelt).has(50), true)

  const removed = removeLooseConveyors(withBelt, [50])
  assert.deepEqual(removed.looseConveyorCells, [])
})

test('validates and stores an ordered directional route between ports', () => {
  let draft = placeInstance(emptyDraft(), 170, 100)
  draft = placeInstance(draft, 171, 104)
  const source = worldPortsForInstance(draft.instances[0]).find(port => port.role === 'output')
  const target = worldPortsForInstance(draft.instances[1]).find(port => port.role === 'input')
  const from = { instanceId: draft.instances[0].id, portId: source.id }
  const to = { instanceId: draft.instances[1].id, portId: target.id }
  const path = [121, 141, 161, 162, 163, 164]

  assert.equal(validateConnection(draft, from, to, path).valid, true)
  draft = addConnection(draft, from, to, path)
  assert.equal(draft.connections.length, 1)
  assert.deepEqual(draft.connections[0].path, path)
  assert.equal(connectionAtCell(draft.connections, 162).id, 'route-1')
  assert.equal(draft.looseConveyorCells.length, 0)
})

test('rejects backward, non-adjacent, and incompatible routes with explanations', () => {
  let draft = placeInstance(emptyDraft(), 170, 100)
  draft = placeInstance(draft, 171, 104)
  const sourcePorts = worldPortsForInstance(draft.instances[0])
  const targetPorts = worldPortsForInstance(draft.instances[1])
  const output = sourcePorts.find(port => port.role === 'output')
  const input = targetPorts.find(port => port.role === 'input')
  const from = { instanceId: draft.instances[0].id, portId: output.id }
  const to = { instanceId: draft.instances[1].id, portId: input.id }

  assert.equal(validateConnection(draft, to, from, [121]).errors[0].code, 'backward-source')
  assert.equal(validateConnection(draft, from, to, [121, 143]).errors.some(error => error.code === 'path-not-adjacent'), true)
  const pipeDraft = { ...draft, instances: draft.instances.map((instance, index) => index === 1 ? { ...instance, machineId: 176 } : instance) }
  const pipe = worldPortsForInstance(pipeDraft.instances[1]).find(port => port.medium === 'pipe')
  const pipeValidation = validateConnection(pipeDraft, from, { instanceId: draft.instances[1].id, portId: pipe.id }, [121, 141, 142, 143])
  assert.equal(pipeValidation.valid, false)
  assert.equal(pipeValidation.errors.some(error => error.code === 'incompatible-medium'), true)
})

test('moving or removing a connected machine detaches and recovers its route cells', () => {
  let draft = placeInstance(emptyDraft(), 170, 100)
  draft = placeInstance(draft, 171, 104)
  const source = worldPortsForInstance(draft.instances[0]).find(port => port.role === 'output')
  const target = worldPortsForInstance(draft.instances[1]).find(port => port.role === 'input')
  draft = addConnection(draft, { instanceId: 'machine-1', portId: source.id }, { instanceId: 'machine-2', portId: target.id }, [121, 141, 161, 162, 163, 164])
  const removed = removeConnection(draft, 'route-1')
  assert.equal(removed.connections.length, 0)
  assert.deepEqual(removed.looseConveyorCells, [121, 141, 161, 162, 163, 164])
})

test('supports a directional warehouse to square to rectangular production chain', () => {
  let draft = emptyDraft()
  draft = placeInstance(draft, 170, 100)
  draft = placeInstance(draft, 171, 44)
  draft = placeInstance(draft, 176, 140)
  const warehouseOutput = worldPortsForInstance(draft.instances[0]).find(port => port.role === 'output')
  const squareInput = worldPortsForInstance(draft.instances[1]).find(port => port.id === 'input-0')
  const squareOutput = worldPortsForInstance(draft.instances[1]).find(port => port.id === 'output-2')
  const rectangularInput = worldPortsForInstance(draft.instances[2]).find(port => port.id === 'input-0')

  draft = addConnection(draft, { instanceId: 'machine-1', portId: warehouseOutput.id }, { instanceId: 'machine-2', portId: squareInput.id }, [121, 122, 123, 103, 104])
  draft = addConnection(draft, { instanceId: 'machine-2', portId: squareOutput.id }, { instanceId: 'machine-3', portId: rectangularInput.id }, [47, 48, 49, 69, 89, 109, 129, 149, 169, 189, 209, 229, 228, 227, 226, 225, 224, 223, 222, 221, 220])

  assert.equal(draft.connections.length, 2)
  assert.deepEqual(draft.connections.map(connection => connection.from.instanceId), ['machine-1', 'machine-2'])
})

test('imports verified belt splitter, merger, and bridge behavior', () => {
  assert.equal(transportBehavior(SPLITTER), 'splitter')
  assert.equal(transportBehavior(MERGER), 'merger')
  assert.equal(transportBehavior(BRIDGE), 'bridge')
  assert.equal(transportBehavior(161), null)
  assert.equal(transportBehavior(171), null)
})

test('rotating a splitter moves its port sides', () => {
  let draft = placeInstance(emptyDraft(), SPLITTER, 210)
  assert.deepEqual(portSides(draft.instances[0]), {
    'input-0': ['south'],
    'output-0': ['east'],
    'output-1': ['north'],
    'output-2': ['west'],
  })
  assert.deepEqual(worldPortsForInstance(draft.instances[0]).find(port => port.id === 'input-0').outwardCells, [230])

  draft = rotateInstance(draft, draft.instances[0].id)
  assert.deepEqual(portSides(draft.instances[0]), {
    'input-0': ['west'],
    'output-0': ['south'],
    'output-1': ['east'],
    'output-2': ['north'],
  })
  assert.deepEqual(worldPortsForInstance(draft.instances[0]).find(port => port.id === 'input-0').outwardCells, [209])
})

test('merger inputs feed its single output and bridge channels stay straight', () => {
  assert.deepEqual(transportOutputPortIds(SPLITTER, 'input-0'), ['output-0', 'output-1', 'output-2'])
  assert.deepEqual(transportInputPortIds(MERGER, 'output-0'), ['input-0', 'input-1', 'input-2'])

  const bridge = placeInstance(emptyDraft(), BRIDGE, 210).instances[0]
  const sides = portSides(bridge)
  for (const input of worldPortsForInstance(bridge).filter(port => port.role === 'input')) {
    const outputs = transportOutputPortIds(BRIDGE, input.id)
    assert.equal(outputs.length, 1)
    const opposite = { north: 'south', south: 'north', east: 'west', west: 'east' }[sides[input.id][0]]
    assert.deepEqual(sides[outputs[0]], [opposite])
  }
})

test('routes through a splitter survive a save and reload', () => {
  let draft = placeInstance(emptyDraft(), 170, 249)
  draft = placeInstance(draft, SPLITTER, 210)
  draft = placeInstance(draft, 169, 128)
  const warehouse = draft.instances[0]
  const splitter = draft.instances[1]
  const storage = draft.instances[2]
  const warehouseOutput = worldPortsForInstance(warehouse).find(port => port.role === 'output')
  const storageInput = worldPortsForInstance(storage).find(port => port.role === 'input')
  draft = addConnection(draft, { instanceId: warehouse.id, portId: warehouseOutput.id }, { instanceId: splitter.id, portId: 'input-0' }, [230])
  draft = addConnection(draft, { instanceId: splitter.id, portId: 'output-1' }, { instanceId: storage.id, portId: storageInput.id }, [190, 170, 150, 149])
  assert.equal(draft.connections.length, 2)

  const reloaded = deserializeDraft(serializeDraft(draft))
  assert.deepEqual(reloaded.connections, draft.connections)

  const backward = validateConnection(draft, { instanceId: splitter.id, portId: 'output-0' }, { instanceId: storage.id, portId: storageInput.id }, [230])
  assert.equal(backward.valid, false)
  assert.ok(backward.errors.some(error => error.code === 'source-facing'))
})
