import test from 'node:test'
import assert from 'node:assert/strict'
import { STORAGE_KEY, emptyDraft, placeInstance, serializeDraft, worldPortsForInstance } from '../src/pages/FactorySimulator/domain/model.js'
import { createFactoryStore } from '../src/pages/FactorySimulator/store/factoryStore.js'
import { attachPersistence } from '../src/pages/FactorySimulator/store/persistence.js'

function memoryStorage(initial = {}) {
  const values = new Map(Object.entries(initial))
  return {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, String(value)),
    values,
  }
}

function warehouseAndComponent() {
  let draft = placeInstance(emptyDraft(), 170, 100)
  draft = placeInstance(draft, 171, 44)
  const warehouse = draft.instances.find(instance => instance.machineId === 170)
  const component = draft.instances.find(instance => instance.machineId === 171)
  return { draft, warehouse, component }
}

test('placing a catalog machine selects the new instance', () => {
  const store = createFactoryStore()
  store.getState().selectMachine({ machineId: 171, source: null })
  store.getState().place(44)

  const { draft, selection, message } = store.getState()
  assert.equal(draft.instances.length, 1)
  assert.equal(selection.instanceId, draft.instances[0].id)
  assert.equal(selection.source, 44)
  assert.equal(message, 'placed')
})

test('a blocked placement leaves the draft unchanged and reports it', () => {
  const store = createFactoryStore({ draft: placeInstance(emptyDraft(), 171, 44) })
  const before = store.getState().draft
  store.getState().place(44, { machineId: 171, source: null })

  assert.equal(store.getState().draft, before)
  assert.equal(store.getState().message, 'blocked')
})

test('area removal deletes machines, loose conveyors, and routes inside the area', () => {
  const { draft, warehouse, component } = warehouseAndComponent()
  const store = createFactoryStore({ draft: { ...draft, looseConveyorCells: [399] } })
  const output = worldPortsForInstance(warehouse).find(port => port.role === 'output')
  const input = worldPortsForInstance(component).find(port => port.id === 'input-0')
  store.getState().clickPort(warehouse, output)
  ;[121, 122, 123, 103, 104].forEach(cell => store.getState().extendRoute(cell))
  store.getState().clickPort(component, input)
  assert.equal(store.getState().draft.connections.length, 1)

  store.getState().selectArea(0, 399)
  store.getState().removeSelected()

  const next = store.getState().draft
  assert.equal(next.instances.length, 0)
  assert.equal(next.connections.length, 0)
  assert.deepEqual(next.looseConveyorCells, [])
  assert.equal(store.getState().message, 'areaRemoved')
  assert.equal(store.getState().area, null)
})

test('finishing a route adds a connection; an invalid route reports its error code', () => {
  const { draft, warehouse, component } = warehouseAndComponent()
  const store = createFactoryStore({ draft })
  const output = worldPortsForInstance(warehouse).find(port => port.role === 'output')
  const input = worldPortsForInstance(component).find(port => port.id === 'input-0')

  store.getState().clickPort(warehouse, output)
  assert.equal(store.getState().message, 'routeStart')
  store.getState().extendRoute(5)
  assert.equal(store.getState().message, 'routeErrors.sourceFacing')
  store.getState().clickPort(component, input)
  assert.equal(store.getState().message, 'routeErrors.missing-path')
  assert.equal(store.getState().draft.connections.length, 0)

  ;[121, 122, 123, 103, 104].forEach(cell => store.getState().extendRoute(cell))
  store.getState().clickPort(component, input)
  assert.equal(store.getState().draft.connections.length, 1)
  assert.equal(store.getState().routeDraft, null)
  assert.equal(store.getState().message, 'routeConnected')
})

test('clicking a transport device finishes a route at the input facing the last belt cell', () => {
  let draft = placeInstance(emptyDraft(), 170, 360)
  draft = placeInstance(draft, 337, 301)
  const warehouse = draft.instances[0]
  const merger = draft.instances[1]
  const store = createFactoryStore({ draft })
  const output = worldPortsForInstance(warehouse).find(port => port.role === 'output')

  store.getState().clickPort(warehouse, output)
  ;[341, 321].forEach(cell => store.getState().clickCell(cell))
  store.getState().clickCell(301)

  const [connection] = store.getState().draft.connections
  const southInput = worldPortsForInstance(merger).find(port => port.role === 'input' && port.outwardCells.includes(321))
  assert.equal(store.getState().message, 'routeConnected')
  assert.equal(connection.to.instanceId, merger.id)
  assert.equal(connection.to.portId, southInput.id)

  store.getState().clickPort(warehouse, output)
  assert.equal(store.getState().message, 'routeStart')
  store.getState().extendRoute(381)
  store.getState().extendRoute(382)
  const westInput = worldPortsForInstance(merger).find(port => port.role === 'input' && port.outwardCells.includes(300))
  store.getState().clickPort(merger, westInput)
  assert.equal(store.getState().message, 'routeErrors.target-facing')
})

test('assigning a recipe is rejected for an incompatible machine', () => {
  const { draft, component } = warehouseAndComponent()
  const store = createFactoryStore({ draft })
  store.getState().selectMachine({ machineId: component.machineId, instanceId: component.id, source: component.anchor, rotation: 0 })

  store.getState().assignRecipe('shaper_iron_bottle_1')
  assert.equal(store.getState().message, 'selectMachineForRecipe')
  assert.equal(store.getState().draft.instances.find(instance => instance.id === component.id).recipeId, null)

  store.getState().assignRecipe('component_iron_cmpt_1')
  assert.equal(store.getState().message, 'recipeAssigned')
  assert.equal(store.getState().draft.instances.find(instance => instance.id === component.id).recipeId, 'component_iron_cmpt_1')
})

test('persistence loads and saves the plain V2 draft format', () => {
  const { draft } = warehouseAndComponent()
  const saved = serializeDraft(draft)
  const storage = memoryStorage({ [STORAGE_KEY]: saved })
  const store = createFactoryStore()

  const detach = attachPersistence(store, storage)
  assert.deepEqual(store.getState().draft, JSON.parse(saved))
  assert.equal(storage.values.get(STORAGE_KEY), saved)
  assert.equal(store.getState().saveStatus, 'saved')

  store.getState().setMaterialLimit('item_iron_nugget', 12)
  const stored = JSON.parse(storage.values.get(STORAGE_KEY))
  assert.equal(stored.schemaVersion, 2)
  assert.equal(stored.materialLimits.item_iron_nugget, 12)
  assert.equal(stored.state, undefined)

  detach()
  store.getState().setMaterialLimit('item_iron_nugget', 1)
  assert.equal(JSON.parse(storage.values.get(STORAGE_KEY)).materialLimits.item_iron_nugget, 12)
})

test('persistence reports an error when storage is unavailable', () => {
  const store = createFactoryStore()
  attachPersistence(store, { getItem: () => null, setItem: () => { throw new Error('denied') } })
  assert.equal(store.getState().saveStatus, 'error')
})
