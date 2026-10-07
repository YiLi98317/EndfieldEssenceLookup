import { useEffect, useRef, useState } from 'react'
import { Box, Button, Checkbox, Chip, Dialog, DialogActions, DialogContent, DialogContentText, DialogTitle, FormControlLabel, MenuItem, Tab, Tabs, TextField } from '@mui/material'
import FactoryOutlinedIcon from '@mui/icons-material/FactoryOutlined'
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline'
import Inventory2OutlinedIcon from '@mui/icons-material/Inventory2Outlined'
import RotateRightIcon from '@mui/icons-material/RotateRight'
import catalog from '../../data/factory.json' with { type: 'json' }
import { useLanguage } from '../../i18n/LanguageContext'
import { factoryTranslations } from './utils/translations'
import { SIZE, STORAGE_KEY, CONVEYOR_MACHINE_ID, WAREHOUSE_PICKUP_MACHINE_ID, machinesById, emptyDraft, deserializeDraft, serializeDraft, placeInstance, rotateInstance, placeConveyor, cellsInArea, footprintFor, orientedFootprintFor, footprintCells, machineAt, instanceById, instanceIdsInArea, occupiedCells, conveyorCells, routeDirectionAt, connectionAtCell, connectionIdsInArea, worldPortsForInstance, portIdFor, addConnection, validateConnection, removeConnection, removeInstances, removeLooseConveyors, isConveyor, rotatePortPosition } from './model'
import { factoryItemById, factoryItems, hubRecipes, manualRecipes, machineRecipes, recipeById, recipeSearchText, recipeSource, recipeWithRates, recipesByKind, recipesForMachine } from './recipes'
import { analyzeThroughput } from './throughput'
import MonitorPanel from './MonitorPanel'
import styles from './styles'

function loadDraft() {
  return deserializeDraft(localStorage.getItem(STORAGE_KEY))
}

function MachineImage({ machine }) {
  const [failed, setFailed] = useState(false)
  return failed
    ? <FactoryOutlinedIcon aria-hidden="true" />
    : <img src={`${import.meta.env.BASE_URL}${machine.image}`} alt="" loading="lazy" draggable={false} onError={() => setFailed(true)} />
}

function ItemImage({ item }) {
  const [failed, setFailed] = useState(false)
  return failed || !item?.image
    ? <Inventory2OutlinedIcon aria-hidden="true" />
    : <img src={`${import.meta.env.BASE_URL}${item.image}`} alt="" loading="lazy" draggable={false} onError={() => setFailed(true)} />
}

function formatRate(rate) {
  if (!Number.isFinite(rate)) return '—'
  return Number(rate.toFixed(2)).toString()
}

function bottleneckLabel(bottleneck, text) {
  const label = text.bottlenecks[bottleneck.code] ?? bottleneck.code
  const item = bottleneck.itemId ? factoryItemById[bottleneck.itemId]?.name ?? bottleneck.itemId : ''
  return item ? `${label}: ${item}` : label
}

function RecipeCard({ recipe, text, selected = false, compact = false, canAssign = false, onChoose }) {
  const detailed = recipeWithRates(recipe)
  const timed = Number.isFinite(detailed.cycleSeconds) && detailed.cycleSeconds > 0
  return <article className={`factory-recipe-card${selected ? ' selected' : ''}${compact ? ' compact' : ''}`}>
    <div className="factory-recipe-heading">
      <div><strong>{recipe.name}</strong><small>{recipe.localMachineName || recipe.machineName || recipe.kind}</small></div>
      {selected && <Chip label={text.selectedRecipe} size="small" color="success" variant="outlined" />}
    </div>
    <div className="factory-recipe-io">
      <div><span className="factory-recipe-label">{text.inputs}</span>{detailed.inputs.map(item => <span className="factory-recipe-item" key={`in-${item.itemId}`}><ItemImage item={item} /><span>{item.name}</span><small>{item.quantity}{timed ? ` · ${formatRate(item.ratePerMinute)}/min` : ''}</small></span>)}</div>
      <div><span className="factory-recipe-label">{text.outputs}</span>{detailed.outputs.map(item => <span className="factory-recipe-item" key={`out-${item.itemId}`}><ItemImage item={item} /><span>{item.name}</span><small>{item.quantity}{timed ? ` · ${formatRate(item.ratePerMinute)}/min` : ''}</small></span>)}</div>
    </div>
    <div className="factory-recipe-footer"><span>{timed ? `${text.cycle}: ${formatRate(detailed.cycleSeconds)}s` : text.notTimed}</span>{canAssign && <Button size="small" variant={selected ? 'outlined' : 'contained'} onClick={() => onChoose(recipe.recipeId)}>{selected ? text.selectedRecipe : text.useRecipe}</Button>}{!canAssign && onChoose && <Button size="small" disabled>{text.selectMachineForRecipe}</Button>}</div>
  </article>
}

const recipeMachines = [...new Map(machineRecipes.map(recipe => [recipe.machineId, { id: recipe.machineId, name: recipe.localMachineName || recipe.machineName }])).values()]
const sortedFactoryItems = [...factoryItems].sort((left, right) => left.name.localeCompare(right.name, 'zh-Hans'))

export default function FactorySimulatorPage() {
  const { language } = useLanguage()
  const text = factoryTranslations[language] ?? factoryTranslations.en
  const [draft, setDraft] = useState(loadDraft)
  const [selection, setSelection] = useState(null)
  const [area, setArea] = useState(null)
  const [areaMode, setAreaMode] = useState(false)
  const [zoom, setZoom] = useState(100)
  const [fitSize, setFitSize] = useState(400)
  const gridScroll = useRef(null)
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState('all')
  const [catalogView, setCatalogView] = useState('equipment')
  const [recipeSearch, setRecipeSearch] = useState('')
  const [recipeMachineFilter, setRecipeMachineFilter] = useState('all')
  const [recipeKind, setRecipeKind] = useState('machine')
  const [warehousePicker, setWarehousePicker] = useState(null)
  const [warehouseSearch, setWarehouseSearch] = useState('')
  const [warehouseItemId, setWarehouseItemId] = useState('')
  const [warehouseRate, setWarehouseRate] = useState('60')
  const [hovered, setHovered] = useState(null)
  const [routeDraft, setRouteDraft] = useState(null)
  const [message, setMessage] = useState('')
  const [confirmClear, setConfirmClear] = useState(false)
  const saveStatus = useRef(null)
  const drag = useRef(null)
  const suppressClick = useRef(false)
  const areaCells = cellsInArea(area?.start, area?.end)
  const selectedCells = new Set(areaCells)
  const selectedInstanceIds = instanceIdsInArea(draft.instances, areaCells)
  const selectedConveyorCells = areaCells.filter(cell => draft.looseConveyorCells.includes(cell))
  const selectedRouteIds = connectionIdsInArea(draft.connections, areaCells)
  const selectedCount = selectedInstanceIds.length
  const occupied = occupiedCells(draft)
  const gridSize = fitSize * zoom / 100
  const selectedMachine = selection && machinesById[selection.machineId]
  const selectedInstance = selection?.instanceId ? instanceById(draft.instances, selection.instanceId) : null
  const selectedPorts = selectedMachine?.akedatabase?.ports ?? []
  const selectedMachineRecipes = recipesForMachine(selectedMachine)
  const throughput = analyzeThroughput(draft)
  const visibleMachines = catalog.machines.filter(machine =>
    (category === 'all' || machine.categoryId === category) &&
    `${machine.name} ${machine.description}`.toLowerCase().includes(search.trim().toLowerCase()),
  )
  const previewCells = hovered === null || !selection || isConveyor(selection.machineId) ? [] : footprintCells(selection.machineId, hovered, selection.rotation)
  const placedMachines = draft.instances.map(instance => ({
    ...instance, machine: machinesById[instance.machineId], footprint: orientedFootprintFor(instance.machineId, instance.rotation),
  }))
  const browseRecipes = recipesByKind[recipeKind] ?? []
  const visibleRecipes = browseRecipes.filter(recipe =>
    (recipeKind !== 'machine' || recipeMachineFilter === 'all' || recipe.machineId === recipeMachineFilter) &&
    recipeSearchText(recipe).includes(recipeSearch.trim().toLowerCase()),
  )
  const visibleWarehouseItems = sortedFactoryItems.filter(item => `${item.name} ${item.itemId}`.toLowerCase().includes(warehouseSearch.trim().toLowerCase()))

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, serializeDraft(draft))
      saveStatus.current.textContent = text.saved
    } catch {
      saveStatus.current.textContent = text.saveError
    }
  }, [draft, text])

  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => {
      setFitSize(Math.max(32, Math.min(entry.contentRect.width, entry.contentRect.height)))
    })
    observer.observe(gridScroll.current)
    return () => observer.disconnect()
  }, [])

  function deselect() {
    setSelection(null)
    setArea(null)
  }

  function cancelRoute() {
    setRouteDraft(null)
    setMessage('')
  }

  function selectMachine(item) {
    setArea(null)
    setAreaMode(false)
    setSelection(item)
  }

  function routeMessage(validation) {
    const code = validation?.errors?.[0]?.code
    return text.routeErrors[code] ?? text.routeInvalid
  }

  function handlePortClick(instance, port) {
    const endpoint = { instanceId: instance.id, portId: portIdFor(port) }
    if (!routeDraft) {
      if (port.role !== 'output') {
        setMessage(text.routeErrors.backwardSource)
        return
      }
      setRouteDraft({ from: endpoint, path: [] })
      selectMachine({ machineId: instance.machineId, instanceId: instance.id, source: instance.anchor, rotation: instance.rotation })
      setMessage(text.routeStart)
      return
    }
    if (port.role !== 'input') {
      setMessage(text.routeErrors.backwardTarget)
      return
    }
    const validation = validateConnection(draft, routeDraft.from, endpoint, routeDraft.path)
    if (!validation.valid) {
      setMessage(routeMessage(validation))
      return
    }
    setDraft(addConnection(draft, routeDraft.from, endpoint, routeDraft.path))
    setRouteDraft(null)
    setMessage(text.routeConnected)
  }

  function extendRoute(cell) {
    if (!routeDraft || !Number.isInteger(cell)) return
    const source = instanceById(draft.instances, routeDraft.from.instanceId)
    const sourcePort = worldPortsForInstance(source).find(port => port.id === routeDraft.from.portId)
    if (!sourcePort) {
      setMessage(text.routeErrors.invalidSource)
      return
    }
    if (machineAt(draft.instances, cell) || connectionAtCell(draft.connections, cell)) {
      setMessage(text.routeErrors.blocked)
      return
    }
    const previous = routeDraft.path.at(-1)
    if (previous === undefined) {
      if (!sourcePort.outwardCells.includes(cell)) {
        setMessage(text.routeErrors.sourceFacing)
        return
      }
    } else {
      const rowDelta = Math.abs(Math.floor(previous / SIZE) - Math.floor(cell / SIZE))
      const columnDelta = Math.abs((previous % SIZE) - (cell % SIZE))
      if (rowDelta + columnDelta !== 1) {
        setMessage(text.routeErrors.adjacent)
        return
      }
    }
    setRouteDraft({ ...routeDraft, path: [...routeDraft.path, cell] })
    setMessage(text.routeCellAdded)
  }

  function openWarehousePicker(instance) {
    setWarehousePicker(instance.id)
    setWarehouseSearch('')
    setWarehouseItemId(instance.config?.outputItemId ?? '')
    setWarehouseRate(String(instance.config?.outputRatePerMinute ?? 60))
  }

  function closeWarehousePicker() {
    setWarehousePicker(null)
    setWarehouseSearch('')
  }

  function saveWarehouseConfig() {
    const rate = Number(warehouseRate)
    if (!warehousePicker || !factoryItemById[warehouseItemId] || !Number.isFinite(rate) || rate < 0) {
      setMessage(text.invalidWarehouseConfig)
      return
    }
    setDraft({
      ...draft,
      instances: draft.instances.map(instance => instance.id === warehousePicker ? {
        ...instance,
        config: { ...instance.config, outputItemId: warehouseItemId, outputRatePerMinute: rate },
      } : instance),
    })
    closeWarehousePicker()
    setMessage(text.warehouseConfigured)
  }

  function setMaterialLimit(itemId, value) {
    setDraft({ ...draft, materialLimits: { ...draft.materialLimits, [itemId]: value } })
  }

  function place(cell, item = selection) {
    if (!item) return
    const next = isConveyor(item.machineId)
      ? placeConveyor(draft, cell, item.source ?? null)
      : placeInstance(draft, item.machineId, cell, { instanceId: item.instanceId ?? null, rotation: item.rotation ?? 0 })
    if (!next) {
      setMessage(text.blocked)
      return
    }
    setDraft(next)
    setMessage(item.source == null && item.instanceId == null ? text.placed : text.moved)
    if (isConveyor(item.machineId)) selectMachine({ machineId: item.machineId, source: cell, conveyorCell: cell })
    else {
      const instanceId = item.instanceId ?? next.instances.find(instance => instance.machineId === Number(item.machineId) && instance.anchor === Number(cell))?.id
      selectMachine({ machineId: item.machineId, instanceId, source: cell, rotation: item.rotation ?? 0 })
    }
  }

  function startDrag(event, machineId, source = null, instanceId = null, rotation = 0) {
    if (event.button !== 0) return
    suppressClick.current = false
    setArea(null)
    setAreaMode(false)
    drag.current = { machineId, source, instanceId, rotation, x: event.clientX, y: event.clientY, moved: false }
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  function startArea(event, cell) {
    if (event.button !== 0) return
    suppressClick.current = false
    drag.current = { kind: 'area', start: cell, x: event.clientX, y: event.clientY, moved: false }
    if (areaMode) {
      setSelection(null)
      setArea({ start: cell, end: cell })
    }
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  function cellAtPointer(event) {
    const target = document.elementFromPoint(event.clientX, event.clientY)?.closest('[data-factory-cell]')
    return target ? Number(target.dataset.factoryCell) : null
  }

  function moveDrag(event) {
    const item = drag.current
    if (!item) return
    if (!item.moved && Math.hypot(event.clientX - item.x, event.clientY - item.y) < 5) return
    item.moved = true
    if (item.kind === 'area') {
      const cell = cellAtPointer(event)
      setSelection(null)
      if (cell !== null) setArea({ start: item.start, end: cell })
      return
    }
    setSelection({ machineId: item.machineId, source: item.source, instanceId: item.instanceId, rotation: item.rotation })
    setHovered(cellAtPointer(event))
  }

  function endDrag(event) {
    const item = drag.current
    if (item?.moved) {
      suppressClick.current = true
      const cell = cellAtPointer(event)
      if (cell !== null) {
        if (item.kind === 'area') setArea({ start: item.start, end: cell })
        else place(cell, item)
      }
    }
    cancelDrag()
  }

  function cancelDrag() {
    drag.current = null
    setHovered(null)
  }

  function removeSelected() {
    if (!area && selection?.source == null && selection?.instanceId == null) return
    let next = draft
    if (area) {
      selectedRouteIds.forEach(connectionId => { next = removeConnection(next, connectionId) })
      next = removeInstances(next, selectedInstanceIds)
      next = removeLooseConveyors(next, selectedConveyorCells)
    } else if (selection?.connectionId) {
      next = removeConnection(next, selection.connectionId)
    } else if (selection?.instanceId) {
      next = removeInstances(next, [selection.instanceId])
    } else if (selection?.conveyorCell != null) {
      next = removeLooseConveyors(next, [selection.conveyorCell])
    }
    setDraft(next)
    deselect()
    setMessage(area ? text.areaRemoved : selection?.connectionId ? text.routeRemoved : isConveyor(selection?.machineId) ? text.conveyorRemoved : text.removed)
  }

  function rotateSelected() {
    if (!selection || isConveyor(selection.machineId)) return
    if (selection.instanceId) {
      const next = rotateInstance(draft, selection.instanceId)
      if (!next) {
        setMessage(text.blocked)
        return
      }
      const instance = instanceById(next.instances, selection.instanceId)
      setDraft(next)
      setSelection({ ...selection, rotation: instance.rotation })
      setMessage(text.rotated)
      return
    }
    setSelection({ ...selection, rotation: ((selection.rotation ?? 0) + 90) % 360 })
  }

  function assignRecipe(recipeId) {
    if (!selection?.instanceId || !recipeById[recipeId] || !selectedMachineRecipes.some(recipe => recipe.recipeId === recipeId)) {
      setMessage(text.selectMachineForRecipe)
      return
    }
    setDraft({
      ...draft,
      instances: draft.instances.map(instance => instance.id === selection.instanceId ? { ...instance, recipeId } : instance),
    })
    setMessage(text.recipeAssigned)
  }

  function navigateGrid(event, cell) {
    const delta = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -SIZE, ArrowDown: SIZE }[event.key]
    if (delta !== undefined) {
      event.preventDefault()
      const next = Math.max(0, Math.min(SIZE * SIZE - 1, cell + delta))
      event.currentTarget.parentElement.children[next].focus()
    }
    if (event.key === 'Escape') { cancelDrag(); cancelRoute(); deselect() }
    if (event.key.toLowerCase() === 'r') {
      event.preventDefault()
      rotateSelected()
    }
    if (event.key === 'Delete' || event.key === 'Backspace') {
      event.preventDefault()
      removeSelected()
    }
  }

  return (
    <Box sx={styles.page}>
      <div className="factory-workspace">
        <aside className="factory-sidebar">
          <header className="factory-heading">
            <div><div className="factory-eyebrow">ENDFIELD / INDUSTRY</div><h2>{text.title}</h2><p>{text.intro}</p></div>
            <Chip label={text.badge} size="small" variant="outlined" />
          </header>
          <section className="factory-panel factory-resource-panel" aria-labelledby="factory-limits-title">
            <h3 id="factory-limits-title">{text.limits}</h3><p>{text.limitsHint}</p>
            {Object.values(throughput.materials).length > 0 ? <div className="factory-material-limits">
              {Object.values(throughput.materials).sort((left, right) => left.name.localeCompare(right.name, 'zh-Hans')).map(material => <div className="factory-material-limit" key={material.itemId}>
                <ItemImage item={material} />
                <div className="factory-material-limit-name"><strong>{material.name}</strong><small>{text.materialKinds[material.kind] ?? material.kind}</small></div>
                <TextField label={text.limit} type="number" size="small" value={material.supplyLimitPerMinute === null ? '' : material.supplyLimitPerMinute} disabled={material.supplyLimitPerMinute === null}
                  slotProps={{ htmlInput: { min: 0, step: 'any' } }}
                  onChange={event => {
                    const value = Number(event.target.value)
                    if (Number.isFinite(value) && value >= 0) setMaterialLimit(material.itemId, value)
                  }} />
                <FormControlLabel control={<Checkbox size="small" checked={material.supplyLimitPerMinute === null} onChange={event => setMaterialLimit(material.itemId, event.target.checked ? null : 0)} />} label={text.unlimited} />
                <small className="factory-material-limit-usage">{formatRate(material.supplyUsedPerMinute)} / {material.supplyLimitPerMinute === null ? '∞' : formatRate(material.supplyLimitPerMinute)} {text.unitsShort}</small>
              </div>)}
            </div> : <p>{text.noMaterialLimits}</p>}
            <div className="factory-simulation-note"><strong>{text.analysisActive}</strong><p>{text.analysisHint}</p><small>{text.legacyLimitsKept}</small></div>
          </section>
          <section className="factory-panel factory-analysis-panel" aria-labelledby="factory-throughput-title">
            <div className="factory-analysis-heading"><div><h3 id="factory-throughput-title">{text.throughput}</h3><p>{text.throughputHint}</p></div><Chip label={throughput.analyzed ? text.analysisReady : text.analysisUnanalysed} size="small" color={throughput.analyzed ? 'success' : 'warning'} variant="outlined" /></div>
            <div className="factory-analysis-assumptions">{text.analysisAssumptions}</div>
            {throughput.machines.length === 0 ? <p className="factory-analysis-empty">{text.noProduction}</p> : throughput.machines.map(machine => <article className="factory-analysis-machine" key={machine.instanceId}>
              <div className="factory-analysis-machine-heading"><strong>{machine.name}</strong><span>{formatRate(machine.achievableRatePerMinute)} / {formatRate(machine.theoreticalRatePerMinute)} {text.unitsShort}</span></div>
              <small>{machine.recipeName}</small>
              <div className="factory-analysis-rates"><span>{text.inputs}: {machine.inputs.map(item => `${item.name} ${formatRate(item.suppliedRatePerMinute)}/${formatRate(item.requiredRatePerMinute)}`).join(' · ') || '—'}</span><span>{text.outputs}: {machine.outputs.map(item => `${item.name} ${formatRate(item.producedRatePerMinute)}`).join(' · ') || '—'}</span></div>
              {machine.bottlenecks.length > 0 && <div className="factory-analysis-bottlenecks">{machine.bottlenecks.map((bottleneck, index) => <span key={`${bottleneck.code}-${bottleneck.itemId ?? index}`}>{bottleneckLabel(bottleneck, text)}</span>)}</div>}
            </article>)}
          </section>
          <section className="factory-panel factory-selection" aria-labelledby="factory-selected-title">
            <h3 id="factory-selected-title">{text.selected}</h3>
            {routeDraft ? <>
              <p>{text.routeEditing} {routeDraft.path.length} {text.routeCells}</p>
              <div className="factory-route-draft-note">{text.routeEditingHint}</div>
              <div className="factory-selection-actions">
                <Button size="small" onClick={cancelRoute}>{text.cancelRoute}</Button>
              </div>
            </> : area ? <>
              <p>{areaCells.length} {text.selectedCells} · {selectedCount} {text.selectedMachines} · {selectedConveyorCells.length} {text.selectedConveyors}{selectedRouteIds.length ? ` · ${selectedRouteIds.length} ${text.selectedRoutes}` : ''}</p>
              <div className="factory-selection-actions">
                <Button size="small" color="error" disabled={!selectedCount && !selectedConveyorCells.length && !selectedRouteIds.length} onClick={removeSelected}>{text.removeArea}</Button>
                <Button size="small" onClick={deselect}>{text.cancel}</Button>
              </div>
            </> : selection?.connectionId ? <>
              <p>{text.routeSelected}</p>
              <div className="factory-selection-actions">
                <Button size="small" color="error" onClick={removeSelected}>{text.removeRoute}</Button>
                <Button size="small" onClick={deselect}>{text.cancel}</Button>
              </div>
            </> : selectedMachine ? <>
              <div className="factory-selected-machine"><MachineImage key={selectedMachine.id} machine={selectedMachine} /><strong>{selectedMachine.name}</strong><Chip label={selectedMachine.footprint ? `${selectedMachine.footprint.width} × ${selectedMachine.footprint.height}` : 'size unverified'} size="small" /></div>
              <p lang="zh-Hans">{selectedMachine.description}</p>
              {selectedPorts.length > 0 && <p>{text.portSummary(selectedPorts)}</p>}
              {selection.instanceId && selectedMachineRecipes.length > 0 && <Chip label={selectedInstance?.recipeId ? text.recipeConfigured : text.noRecipe} size="small" color={selectedInstance?.recipeId ? 'success' : 'default'} variant="outlined" />}
              {selection.instanceId && Number(selectedMachine.id) === WAREHOUSE_PICKUP_MACHINE_ID && <div className="factory-warehouse-config">
                <h4>{text.warehouseOutput}</h4>
                {factoryItemById[selectedInstance?.config?.outputItemId] ? <div className="factory-warehouse-selected"><ItemImage item={factoryItemById[selectedInstance.config.outputItemId]} /><span>{factoryItemById[selectedInstance.config.outputItemId].name}</span><small>{selectedInstance.config.outputRatePerMinute} / min</small></div> : <p>{text.warehouseNotConfigured}</p>}
                <Button size="small" variant="outlined" onClick={() => openWarehousePicker(selectedInstance)}>{text.chooseOutputItem}</Button>
              </div>}
              {selection.instanceId && selectedMachineRecipes.length > 0 && <div className="factory-selected-recipes">
                <h4>{text.machineRecipes} <span>{selectedMachineRecipes.length}</span></h4>
                {selectedMachineRecipes.map(recipe => <RecipeCard key={recipe.recipeId} recipe={recipe} text={text} compact selected={selectedInstance?.recipeId === recipe.recipeId} canAssign onChoose={assignRecipe} />)}
              </div>}
              <p>{isConveyor(selection.machineId) ? text.conveyorHint : selection.instanceId == null ? text.placeHint : text.moveHint}</p>
              <div className="factory-selection-actions">
                {selection.instanceId && <Button size="small" startIcon={<RotateRightIcon />} onClick={rotateSelected}>{text.rotate}</Button>}
                {selection.instanceId != null || selection.conveyorCell != null ? <Button size="small" color="error" onClick={removeSelected}>{isConveyor(selection.machineId) ? text.removeConveyor : text.remove}</Button> : null}
                <Button size="small" onClick={deselect}>{text.cancel}</Button>
              </div>
            </> : <p>{text.selectHint}</p>}
          </section>
        </aside>
        <section className="factory-land factory-panel" aria-labelledby="factory-land-title">
          <div className="factory-land-heading">
            <div><h3 id="factory-land-title">{text.land} <span>20 × 20</span></h3><p>{occupied.size} / 400 {text.occupied} · {text.footprint}</p></div>
            <Button size="small" startIcon={<DeleteOutlineIcon />} disabled={!draft.instances.length && !draft.looseConveyorCells.length && !draft.connections.length} onClick={() => setConfirmClear(true)}>{text.clear}</Button>
          </div>
          <p className="factory-instructions">{text.instructions}</p>
          <div className="factory-grid-toolbar">
            <Button size="small" variant={areaMode ? 'contained' : 'outlined'} aria-pressed={areaMode} onClick={() => {
              setAreaMode(!areaMode); deselect()
            }}>{text.selectArea}</Button>
            <Button size="small" color="error" disabled={!selectedCount && !selectedConveyorCells.length && !selectedRouteIds.length} onClick={removeSelected}>{text.removeArea}{selectedCount || selectedConveyorCells.length || selectedRouteIds.length ? ` (${selectedCount + selectedConveyorCells.length + selectedRouteIds.length})` : ''}</Button>
            <div className="factory-port-legend" aria-label={text.portLegend}>
              <span className="factory-port-key input belt">I</span>{text.inputPort}
              <span className="factory-port-key output belt">O</span>{text.outputPort}
              <span className="factory-port-key input pipe">I</span>{text.pipePort}
              <span className="factory-port-key output pipe">O</span>{text.pipeOutputPort}
            </div>
            <div className="factory-zoom-controls" role="group" aria-label={text.zoom}>
              <Button size="small" aria-label={text.zoomOut} disabled={zoom <= 50} onClick={() => setZoom(value => Math.max(50, value - 25))}>−</Button>
              <span aria-live="polite">{zoom}%</span>
              <Button size="small" aria-label={text.zoomIn} disabled={zoom >= 300} onClick={() => setZoom(value => Math.min(300, value + 25))}>+</Button>
              <Button size="small" onClick={() => {
                setZoom(100); gridScroll.current.scrollTo(0, 0)
              }}>{text.fitGrid}</Button>
            </div>
          </div>
          <div className="factory-grid-scroll" ref={gridScroll}>
            <div className="factory-grid-stage" style={{ minWidth: gridSize, minHeight: gridSize }}>
              <div className="factory-grid" style={{ width: gridSize, height: gridSize }} role="group" aria-label={text.grid}>
                {Array.from({ length: SIZE * SIZE }, (_, cell) => {
                  const placement = machineAt(draft.instances, cell)
                  const machine = placement?.machine
                  const conveyor = conveyorCells(draft).has(cell)
                  const routeDirection = routeDirectionAt(draft.connections, cell)
                  const routeSelected = routeDirection && routeDirection.connectionId === selection?.connectionId
                  const selected = selectedCells.has(cell) || placement?.id === selection?.instanceId || selection?.conveyorCell === cell || routeSelected
                  const preview = previewCells.includes(cell)
                  const previewBlocked = preview && placement && placement.anchor !== selection?.source
                  const position = `${text.row} ${Math.floor(cell / SIZE) + 1}, ${text.column} ${cell % SIZE + 1}`
                  return (
                    <button
                      type="button" key={cell}
                      className={`factory-cell${machine || conveyor ? ' occupied' : ''}${conveyor ? ' conveyor' : ''}${routeDirection ? ' routed' : ''}${selected ? ' selected' : ''}${preview ? previewBlocked ? ' blocked' : ' preview' : ''}`}
                      aria-label={`${position}: ${machine?.name ?? (conveyor ? machinesById[CONVEYOR_MACHINE_ID]?.name : text.empty)}`}
                      aria-pressed={selected} title={`${position}${machine ? ` · ${machine.name}` : conveyor ? ` · ${machinesById[CONVEYOR_MACHINE_ID]?.name}` : ''}`}
                      data-factory-cell={cell}
                      draggable={false}
                      onPointerDown={event => {
                        if (routeDraft) return
                        if (areaMode || (!machine && !conveyor)) startArea(event, cell)
                        else if (machine) startDrag(event, machine.id, placement.anchor, placement.id, placement.rotation)
                        else if (!connectionAtCell(draft.connections, cell)) startDrag(event, CONVEYOR_MACHINE_ID, cell)
                      }}
                      onPointerMove={moveDrag}
                      onPointerUp={endDrag}
                      onPointerCancel={cancelDrag}
                      onClick={() => {
                        if (suppressClick.current) { suppressClick.current = false; return }
                        if (routeDraft) {
                          extendRoute(cell)
                        } else if (areaMode) {
                          setSelection(null); setArea({ start: cell, end: cell })
                        } else if (machine) {
                          const nextSelection = { machineId: machine.id, instanceId: placement.id, source: placement.anchor, rotation: placement.rotation }
                          selectMachine(nextSelection)
                          if (Number(machine.id) === WAREHOUSE_PICKUP_MACHINE_ID) openWarehousePicker(placement)
                        }
                        else if (conveyor) {
                          const route = connectionAtCell(draft.connections, cell)
                          if (route) selectMachine({ kind: 'route', connectionId: route.id, source: cell })
                          else selectMachine({ machineId: CONVEYOR_MACHINE_ID, source: cell, conveyorCell: cell })
                        }
                        else if (selection) place(cell)
                        else { setArea({ start: cell, end: cell }) }
                      }}
                      onKeyDown={event => navigateGrid(event, cell)}
                    >
                      {conveyor && <MachineImage machine={machinesById[CONVEYOR_MACHINE_ID]} />}
                      {routeDirection?.vector && <span className="factory-route-arrow" style={{ transform: `rotate(${Math.atan2(routeDirection.vector.z, routeDirection.vector.x) * 180 / Math.PI}deg)` }} aria-hidden="true">➜</span>}
                      {routeDraft?.path.includes(cell) && <span className="factory-route-draft-marker" aria-hidden="true">•</span>}
                    </button>
                  )
                })}
                {placedMachines.map(({ id, anchor, machineId, machine, footprint, rotation, config }) => {
                  const selected = selectedCells.has(anchor) || selection?.instanceId === id
                  const row = Math.floor(anchor / SIZE)
                  const column = anchor % SIZE
                  const ports = machine.akedatabase?.ports ?? []
                  const sourceFootprint = machine.akedatabase?.footprint ?? { width: footprintFor(machineId).width, depth: footprintFor(machineId).height }
                  const portFootprint = [90, 270].includes(rotation)
                    ? { width: sourceFootprint.depth, depth: sourceFootprint.width }
                    : sourceFootprint
                  return <div key={id} className={`factory-machine-overlay${selected ? ' selected' : ''}`}
                    style={{ left: `${column / SIZE * 100}%`, top: `${row / SIZE * 100}%`, width: `${footprint.width / SIZE * 100}%`, height: `${footprint.height / SIZE * 100}%` }}
                    ><MachineImage machine={machine} />
                    {ports.map((port, index) => {
                      const position = rotatePortPosition(port, sourceFootprint, rotation)
                      const x = Number(position?.x)
                      const z = Number(position?.z)
                      if (!Number.isFinite(x) || !Number.isFinite(z)) return null
                      const portId = portIdFor(port)
                      const connected = draft.connections.some(connection =>
                        (connection.from?.instanceId === id && String(connection.from?.portId) === portId) ||
                        (connection.to?.instanceId === id && String(connection.to?.portId) === portId),
                      )
                      const routeSource = routeDraft?.from?.instanceId === id && routeDraft.from.portId === portId
                      const outputItem = Number(machineId) === WAREHOUSE_PICKUP_MACHINE_ID && port.role === 'output' && port.medium === 'belt'
                        ? factoryItemById[config?.outputItemId]
                        : null
                      return <button type="button" key={`${port.role}-${port.index ?? index}`} className={`factory-port-marker ${port.role} ${port.medium}${outputItem ? ' item-output' : ''}${connected ? ' connected' : ' disconnected'}${routeSource ? ' route-source' : ''}`}
                        style={{ left: `${((x + 0.5) / portFootprint.width) * 100}%`, top: `${((z + 0.5) / portFootprint.depth) * 100}%` }}
                        onPointerDown={event => event.stopPropagation()}
                        onClick={event => { event.stopPropagation(); handlePortClick({ id, machineId, anchor, rotation }, port) }}
                        title={`${port.role} · ${port.medium}${connected ? ` · ${text.connected}` : ` · ${text.disconnected}`}${outputItem ? ` · ${outputItem.name}` : ''}${port.edges?.length ? ` · ${port.edges.join('/')}` : ''}`}>{outputItem ? <ItemImage item={outputItem} /> : port.role === 'input' ? 'I' : 'O'}</button>
                    })}
                  </div>
                })}
              </div>
            </div>
          </div>
          <div className="factory-status"><span role="status">{message || text.footprint}</span><span ref={saveStatus} /></div>
        </section>

        <section className="factory-panel factory-catalog" aria-labelledby="factory-catalog-title">
          <div className="factory-catalog-heading">
            <Tabs value={catalogView} onChange={(event, value) => setCatalogView(value)} variant="fullWidth" aria-label={text.catalogViews}>
              <Tab value="equipment" label={text.catalog} />
              <Tab value="recipes" label={text.recipes} />
              <Tab value="monitor" label={text.monitor} />
            </Tabs>
            {catalogView === 'equipment' && <><div><h3 id="factory-catalog-title">{text.catalog} <span>{visibleMachines.length} / {catalog.machines.length}</span></h3><p>{text.source}</p></div>
              <div className="factory-catalog-filters"><TextField size="small" label={text.search} value={search} onChange={event => setSearch(event.target.value)} type="search" />
                <TextField select size="small" label={text.category} value={category} onChange={event => setCategory(event.target.value)}>
                  <MenuItem value="all">{text.all}</MenuItem>
                  {catalog.categories.map(item => <MenuItem key={item.id} value={item.id}>{text.categories[item.id] ?? item.name}</MenuItem>)}
                </TextField></div></>}
            {catalogView === 'recipes' && <><Tabs value={recipeKind} onChange={(event, value) => { setRecipeKind(value); setRecipeMachineFilter('all') }} variant="fullWidth" aria-label={text.recipeKinds}>
                    <Tab value="machine" label={`${text.machineRecipes} (${machineRecipes.length})`} />
                    <Tab value="manual" label={`${text.manualRecipes} (${manualRecipes.length})`} />
                    <Tab value="hub" label={`${text.hubRecipes} (${hubRecipes.length})`} />
                  </Tabs><div><h3 id="factory-catalog-title">{text.recipes} <span>{visibleRecipes.length} / {browseRecipes.length}</span></h3><p>{text.recipeSource} · {recipeSource.gameVersion ?? '—'}</p></div>
                <div className="factory-catalog-filters"><TextField size="small" label={text.recipeSearch} value={recipeSearch} onChange={event => setRecipeSearch(event.target.value)} type="search" />
                  {recipeKind === 'machine' && <TextField select size="small" label={text.recipeMachine} value={recipeMachineFilter} onChange={event => setRecipeMachineFilter(event.target.value)}>
                    <MenuItem value="all">{text.allMachines}</MenuItem>
                    {recipeMachines.map(machine => <MenuItem key={machine.id} value={machine.id}>{machine.name}</MenuItem>)}
                  </TextField>}
                </div></>}
            {catalogView === 'monitor' && <><div><h3 id="factory-catalog-title">{text.monitor}</h3><p>{text.monitorHint}</p></div></>}
          </div>
          {catalogView === 'equipment' ? <div className="factory-machine-tray">
            {visibleMachines.map(machine => <button type="button" key={machine.id} draggable={false}
              className={`factory-machine-card${selection?.machineId === machine.id && selection.source === null ? ' selected' : ''}`}
              aria-pressed={selection?.machineId === machine.id && selection.source === null}
              title={`${machine.name}\n${machine.description}`}
              onClick={() => {
                if (suppressClick.current) { suppressClick.current = false; return }
                selectMachine({ machineId: machine.id, source: null })
              }}
              onPointerDown={event => startDrag(event, machine.id, null, null, 0)} onPointerMove={moveDrag}
              onPointerUp={endDrag} onPointerCancel={cancelDrag}>
              <MachineImage machine={machine} /><span lang="zh-Hans">{machine.name}</span><small>{machine.footprint ? `${machine.footprint.width} × ${machine.footprint.height}` : 'size unverified'}</small>
            </button>)}
            {!visibleMachines.length && <p className="factory-empty-results">{text.noResults}</p>}
          </div> : catalogView === 'recipes' ? <div className="factory-recipe-tray">
            {visibleRecipes.map(recipe => <RecipeCard key={recipe.recipeId} recipe={recipe} text={text} selected={recipeKind === 'machine' && selectedInstance?.recipeId === recipe.recipeId} canAssign={recipeKind === 'machine' && Boolean(selection?.instanceId && selectedMachineRecipes.some(item => item.recipeId === recipe.recipeId))} onChoose={recipeKind === 'machine' ? assignRecipe : undefined} />)}
            {!visibleRecipes.length && <p className="factory-empty-results">{text.noResults}</p>}
          </div> : <MonitorPanel analysis={throughput} text={text} />}
        </section>
      </div>
      <Dialog open={Boolean(warehousePicker)} onClose={closeWarehousePicker} maxWidth="md" fullWidth aria-labelledby="factory-warehouse-title">
        <DialogTitle id="factory-warehouse-title">{text.chooseOutputItem}</DialogTitle>
        <DialogContent>
          <DialogContentText>{text.warehousePickerHint}</DialogContentText>
          <TextField autoFocus fullWidth size="small" type="search" label={text.itemSearch} value={warehouseSearch} onChange={event => setWarehouseSearch(event.target.value)} sx={{ mt: 1.5, mb: 1.5 }} />
          <div className="factory-warehouse-items" role="listbox" aria-label={text.chooseOutputItem}>
            {visibleWarehouseItems.map(item => <button type="button" key={item.itemId} className={`factory-warehouse-item${warehouseItemId === item.itemId ? ' selected' : ''}`} aria-selected={warehouseItemId === item.itemId} onClick={() => setWarehouseItemId(item.itemId)}>
              <ItemImage item={item} /><span>{item.name}</span>
            </button>)}
            {!visibleWarehouseItems.length && <p className="factory-empty-results">{text.noItemResults}</p>}
          </div>
          <TextField fullWidth size="small" type="number" label={text.outputRate} value={warehouseRate} onChange={event => setWarehouseRate(event.target.value)} slotProps={{ htmlInput: { min: 0, step: 'any' } }} sx={{ mt: 1.5 }} helperText={text.units} />
        </DialogContent>
        <DialogActions><Button onClick={closeWarehousePicker}>{text.cancel}</Button><Button variant="contained" onClick={saveWarehouseConfig}>{text.apply}</Button></DialogActions>
      </Dialog>
      <Dialog open={confirmClear} onClose={() => setConfirmClear(false)} aria-labelledby="factory-clear-title">
        <DialogTitle id="factory-clear-title">{text.clearTitle}</DialogTitle><DialogContent><DialogContentText>{text.clearBody}</DialogContentText></DialogContent>
        <DialogActions><Button onClick={() => setConfirmClear(false)}>{text.keep}</Button><Button color="error" onClick={() => {
          setDraft({ ...emptyDraft(), limits: draft.limits }); deselect(); setMessage(text.cleared); setConfirmClear(false)
        }}>{text.clear}</Button></DialogActions>
      </Dialog>
    </Box>
  )
}
