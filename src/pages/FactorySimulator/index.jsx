import { useEffect, useRef, useState } from 'react'
import { Box, Button, Chip, Dialog, DialogActions, DialogContent, DialogContentText, DialogTitle, MenuItem, Tab, Tabs, TextField } from '@mui/material'
import FactoryOutlinedIcon from '@mui/icons-material/FactoryOutlined'
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline'
import Inventory2OutlinedIcon from '@mui/icons-material/Inventory2Outlined'
import RotateRightIcon from '@mui/icons-material/RotateRight'
import catalog from '../../data/factory.json' with { type: 'json' }
import { useLanguage } from '../../i18n/LanguageContext'
import { factoryTranslations } from './utils/translations'
import { SIZE, STORAGE_KEY, CONVEYOR_MACHINE_ID, machinesById, resourceIds, emptyDraft, sanitizeDraft, placeInstance, rotateInstance, placeConveyor, cellsInArea, footprintFor, orientedFootprintFor, footprintCells, machineAt, instanceById, instanceIdsInArea, occupiedCells, conveyorCells, removeInstances, removeLooseConveyors, isConveyor, rotatePortPosition } from './model'
import { machineRecipes, recipeById, recipeSearchText, recipeWithRates, recipesForMachine } from './recipes'
import styles from './styles'

function loadDraft() {
  try { return sanitizeDraft(JSON.parse(localStorage.getItem(STORAGE_KEY))) }
  catch { return emptyDraft() }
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

function RecipeCard({ recipe, text, selected = false, compact = false, canAssign = false, onChoose }) {
  const detailed = recipeWithRates(recipe)
  return <article className={`factory-recipe-card${selected ? ' selected' : ''}${compact ? ' compact' : ''}`}>
    <div className="factory-recipe-heading">
      <div><strong>{recipe.name}</strong><small>{recipe.localMachineName || recipe.machineName}</small></div>
      {selected && <Chip label={text.selectedRecipe} size="small" color="success" variant="outlined" />}
    </div>
    <div className="factory-recipe-io">
      <div><span className="factory-recipe-label">{text.inputs}</span>{detailed.inputs.map(item => <span className="factory-recipe-item" key={`in-${item.itemId}`}><ItemImage item={item} /><span>{item.name}</span><small>{item.quantity} · {formatRate(item.ratePerMinute)}/min</small></span>)}</div>
      <div><span className="factory-recipe-label">{text.outputs}</span>{detailed.outputs.map(item => <span className="factory-recipe-item" key={`out-${item.itemId}`}><ItemImage item={item} /><span>{item.name}</span><small>{item.quantity} · {formatRate(item.ratePerMinute)}/min</small></span>)}</div>
    </div>
    <div className="factory-recipe-footer"><span>{text.cycle}: {formatRate(detailed.cycleSeconds)}s</span>{canAssign && <Button size="small" variant={selected ? 'outlined' : 'contained'} onClick={() => onChoose(recipe.recipeId)}>{selected ? text.selectedRecipe : text.useRecipe}</Button>}{!canAssign && onChoose && <Button size="small" disabled>{text.selectMachineForRecipe}</Button>}</div>
  </article>
}

const recipeMachines = [...new Map(machineRecipes.map(recipe => [recipe.machineId, { id: recipe.machineId, name: recipe.localMachineName || recipe.machineName }])).values()]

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
  const [hovered, setHovered] = useState(null)
  const [message, setMessage] = useState('')
  const [confirmClear, setConfirmClear] = useState(false)
  const saveStatus = useRef(null)
  const drag = useRef(null)
  const suppressClick = useRef(false)
  const areaCells = cellsInArea(area?.start, area?.end)
  const selectedCells = new Set(areaCells)
  const selectedInstanceIds = instanceIdsInArea(draft.instances, areaCells)
  const selectedConveyorCells = areaCells.filter(cell => draft.looseConveyorCells.includes(cell))
  const selectedCount = selectedInstanceIds.length
  const occupied = occupiedCells(draft)
  const gridSize = fitSize * zoom / 100
  const selectedMachine = selection && machinesById[selection.machineId]
  const selectedInstance = selection?.instanceId ? instanceById(draft.instances, selection.instanceId) : null
  const selectedPorts = selectedMachine?.akedatabase?.ports ?? []
  const selectedMachineRecipes = recipesForMachine(selectedMachine)
  const visibleMachines = catalog.machines.filter(machine =>
    (category === 'all' || machine.categoryId === category) &&
    `${machine.name} ${machine.description}`.toLowerCase().includes(search.trim().toLowerCase()),
  )
  const previewCells = hovered === null || !selection || isConveyor(selection.machineId) ? [] : footprintCells(selection.machineId, hovered, selection.rotation)
  const placedMachines = draft.instances.map(instance => ({
    ...instance, machine: machinesById[instance.machineId], footprint: orientedFootprintFor(instance.machineId, instance.rotation),
  }))
  const visibleRecipes = machineRecipes.filter(recipe =>
    (recipeMachineFilter === 'all' || recipe.machineId === recipeMachineFilter) &&
    recipeSearchText(recipe).includes(recipeSearch.trim().toLowerCase()),
  )

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(draft))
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

  function selectMachine(item) {
    setArea(null)
    setAreaMode(false)
    setSelection(item)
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
      next = removeInstances(next, selectedInstanceIds)
      next = removeLooseConveyors(next, selectedConveyorCells)
    } else if (selection?.instanceId) {
      next = removeInstances(next, [selection.instanceId])
    } else if (selection?.conveyorCell != null) {
      next = removeLooseConveyors(next, [selection.conveyorCell])
    }
    setDraft(next)
    deselect()
    setMessage(area ? text.areaRemoved : isConveyor(selection?.machineId) ? text.conveyorRemoved : text.removed)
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
    if (event.key === 'Escape') { cancelDrag(); deselect() }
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
            {resourceIds.map(id => <TextField key={id} label={text[id]} type="number" size="small" fullWidth value={draft.limits[id]} helperText={text.units}
              slotProps={{ htmlInput: { min: 0, step: 1, max: Number.MAX_SAFE_INTEGER } }}
              onChange={event => {
                const value = Number(event.target.value)
                if (Number.isSafeInteger(value) && value >= 0) setDraft({ ...draft, limits: { ...draft.limits, [id]: value } })
              }} />)}
            <div className="factory-simulation-note"><strong>{text.inactive}</strong><p>{text.inactiveHint}</p></div>
          </section>
          <section className="factory-panel factory-selection" aria-labelledby="factory-selected-title">
            <h3 id="factory-selected-title">{text.selected}</h3>
            {area ? <>
              <p>{areaCells.length} {text.selectedCells} · {selectedCount} {text.selectedMachines} · {selectedConveyorCells.length} {text.selectedConveyors}</p>
              <div className="factory-selection-actions">
                <Button size="small" color="error" disabled={!selectedCount && !selectedConveyorCells.length} onClick={removeSelected}>{text.removeArea}</Button>
                <Button size="small" onClick={deselect}>{text.cancel}</Button>
              </div>
            </> : selectedMachine ? <>
              <div className="factory-selected-machine"><MachineImage key={selectedMachine.id} machine={selectedMachine} /><strong>{selectedMachine.name}</strong><Chip label={selectedMachine.footprint ? `${selectedMachine.footprint.width} × ${selectedMachine.footprint.height}` : 'size unverified'} size="small" /></div>
              <p lang="zh-Hans">{selectedMachine.description}</p>
              {selectedPorts.length > 0 && <p>{text.portSummary(selectedPorts)}</p>}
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
            <Button size="small" color="error" disabled={!selectedCount && !selectedConveyorCells.length} onClick={removeSelected}>{text.removeArea}{selectedCount || selectedConveyorCells.length ? ` (${selectedCount + selectedConveyorCells.length})` : ''}</Button>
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
                  const selected = selectedCells.has(cell) || placement?.id === selection?.instanceId || selection?.conveyorCell === cell
                  const preview = previewCells.includes(cell)
                  const previewBlocked = preview && placement && placement.anchor !== selection?.source
                  const position = `${text.row} ${Math.floor(cell / SIZE) + 1}, ${text.column} ${cell % SIZE + 1}`
                  return (
                    <button
                      type="button" key={cell}
                      className={`factory-cell${machine || conveyor ? ' occupied' : ''}${conveyor ? ' conveyor' : ''}${selected ? ' selected' : ''}${preview ? previewBlocked ? ' blocked' : ' preview' : ''}`}
                      aria-label={`${position}: ${machine?.name ?? (conveyor ? machinesById[CONVEYOR_MACHINE_ID]?.name : text.empty)}`}
                      aria-pressed={selected} title={`${position}${machine ? ` · ${machine.name}` : conveyor ? ` · ${machinesById[CONVEYOR_MACHINE_ID]?.name}` : ''}`}
                      data-factory-cell={cell}
                      draggable={false}
                      onPointerDown={event => {
                        if (areaMode || (!machine && !conveyor)) startArea(event, cell)
                        else if (machine) startDrag(event, machine.id, placement.anchor, placement.id, placement.rotation)
                        else startDrag(event, CONVEYOR_MACHINE_ID, cell)
                      }}
                      onPointerMove={moveDrag}
                      onPointerUp={endDrag}
                      onPointerCancel={cancelDrag}
                      onClick={() => {
                        if (suppressClick.current) { suppressClick.current = false; return }
                        if (areaMode) {
                          setSelection(null); setArea({ start: cell, end: cell })
                        } else if (machine) selectMachine({ machineId: machine.id, instanceId: placement.id, source: placement.anchor, rotation: placement.rotation })
                        else if (conveyor) selectMachine({ machineId: CONVEYOR_MACHINE_ID, source: cell, conveyorCell: cell })
                        else if (selection) place(cell)
                        else { setArea({ start: cell, end: cell }) }
                      }}
                      onKeyDown={event => navigateGrid(event, cell)}
                    >
                      {conveyor && <MachineImage machine={machinesById[CONVEYOR_MACHINE_ID]} />}
                    </button>
                  )
                })}
                {placedMachines.map(({ id, anchor, machineId, machine, footprint, rotation }) => {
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
                    aria-hidden="true"><MachineImage machine={machine} />
                    {ports.map((port, index) => {
                      const position = rotatePortPosition(port, sourceFootprint, rotation)
                      const x = Number(position?.x)
                      const z = Number(position?.z)
                      if (!Number.isFinite(x) || !Number.isFinite(z)) return null
                      return <span key={`${port.role}-${port.index ?? index}`} className={`factory-port-marker ${port.role} ${port.medium}`}
                        style={{ left: `${((x + 0.5) / portFootprint.width) * 100}%`, top: `${((z + 0.5) / portFootprint.depth) * 100}%` }}
                        title={`${port.role} · ${port.medium}${port.edges?.length ? ` · ${port.edges.join('/')}` : ''}`}>{port.role === 'input' ? 'I' : 'O'}</span>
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
            </Tabs>
            {catalogView === 'equipment' ? <><div><h3 id="factory-catalog-title">{text.catalog} <span>{visibleMachines.length} / {catalog.machines.length}</span></h3><p>{text.source}</p></div>
              <div className="factory-catalog-filters"><TextField size="small" label={text.search} value={search} onChange={event => setSearch(event.target.value)} type="search" />
                <TextField select size="small" label={text.category} value={category} onChange={event => setCategory(event.target.value)}>
                  <MenuItem value="all">{text.all}</MenuItem>
                  {catalog.categories.map(item => <MenuItem key={item.id} value={item.id}>{text.categories[item.id] ?? item.name}</MenuItem>)}
                </TextField></div></> : <><div><h3 id="factory-catalog-title">{text.recipes} <span>{visibleRecipes.length} / {machineRecipes.length}</span></h3><p>{text.recipeSource}</p></div>
                <div className="factory-catalog-filters"><TextField size="small" label={text.recipeSearch} value={recipeSearch} onChange={event => setRecipeSearch(event.target.value)} type="search" />
                  <TextField select size="small" label={text.recipeMachine} value={recipeMachineFilter} onChange={event => setRecipeMachineFilter(event.target.value)}>
                    <MenuItem value="all">{text.allMachines}</MenuItem>
                    {recipeMachines.map(machine => <MenuItem key={machine.id} value={machine.id}>{machine.name}</MenuItem>)}
                  </TextField></div></>}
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
          </div> : <div className="factory-recipe-tray">
            {visibleRecipes.map(recipe => <RecipeCard key={recipe.recipeId} recipe={recipe} text={text} selected={selectedInstance?.recipeId === recipe.recipeId} canAssign={Boolean(selection?.instanceId && selectedMachineRecipes.some(item => item.recipeId === recipe.recipeId))} onChoose={assignRecipe} />)}
            {!visibleRecipes.length && <p className="factory-empty-results">{text.noResults}</p>}
          </div>}
        </section>
      </div>
      <Dialog open={confirmClear} onClose={() => setConfirmClear(false)} aria-labelledby="factory-clear-title">
        <DialogTitle id="factory-clear-title">{text.clearTitle}</DialogTitle><DialogContent><DialogContentText>{text.clearBody}</DialogContentText></DialogContent>
        <DialogActions><Button onClick={() => setConfirmClear(false)}>{text.keep}</Button><Button color="error" onClick={() => {
          setDraft({ ...emptyDraft(), limits: draft.limits }); deselect(); setMessage(text.cleared); setConfirmClear(false)
        }}>{text.clear}</Button></DialogActions>
      </Dialog>
    </Box>
  )
}
