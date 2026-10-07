import test from 'node:test'
import assert from 'node:assert/strict'
import {
  SCHEMA_VERSION,
  emptyDraft,
  footprintCells,
  occupiedCells,
  orientedFootprintFor,
  placeConveyor,
  placeInstance,
  removeLooseConveyors,
  rotateInstance,
  sanitizeDraft,
} from '../src/pages/FactorySimulator/model.js'

test('sanitizes the V2 draft and preserves valid machine and conveyor state', () => {
  const draft = sanitizeDraft({
    schemaVersion: SCHEMA_VERSION,
    instances: [{ id: 'machine-1', machineId: 176, anchor: 42, rotation: 0, recipeId: null, config: {} }],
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
