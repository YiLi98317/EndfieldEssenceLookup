import { Button, Chip } from '@mui/material'
import RotateRightIcon from '@mui/icons-material/RotateRight'
import { useShallow } from 'zustand/react/shallow'
import { WAREHOUSE_PICKUP_MACHINE_ID, isConveyor, isTransportDevice } from '../../domain/model'
import { factoryItemById } from '../../domain/recipes'
import { factoryActions, useFactoryStore } from '../../store/factoryStore'
import { selectMachineRecipes, selectSelectedInstance, selectThroughput } from '../../store/selectors'
import { useFactoryText } from '../../hooks/useFactoryText'
import { formatFootprint, formatRate } from '../../utils/display'
import ItemImage from '../shared/ItemImage'
import MachineImage from '../shared/MachineImage'
import RecipeCard from '../shared/RecipeCard'

function WarehouseOutput({ instance }) {
  const text = useFactoryText()
  const item = factoryItemById[instance?.config?.outputItemId]

  return (
    <div className="factory-warehouse-config">
      <h4>{text.warehouseOutput}</h4>
      {item
        ? (
          <div className="factory-warehouse-selected">
            <ItemImage item={item} />
            <span>{item.name}</span>
            <small>{instance.config.outputRatePerMinute} / min</small>
          </div>
        )
        : <p>{text.warehouseNotConfigured}</p>}
      <Button size="small" variant="outlined" onClick={() => factoryActions().openWarehousePicker(instance.id)}>
        {text.chooseOutputItem}
      </Button>
    </div>
  )
}

function TransportFlow({ instanceId }) {
  const text = useFactoryText()
  const device = useFactoryStore(state => selectThroughput(state.draft).transportDevices?.find(item => item.instanceId === instanceId))
  if (!device) return null
  const ports = [...device.inputs.map(port => ({ ...port, role: text.inputs })), ...device.outputs.map(port => ({ ...port, role: text.outputs }))]

  return (
    <div className="factory-transport-flow">
      <h4>{text.transportFlow} <span>{formatRate(device.throughputPerMinute)} {text.unitsShort}</span></h4>
      {device.mixed && <p>{text.monitorIssueCodes['mixed-belt-unsupported']}</p>}
      {ports.length
        ? ports.map(port => (
          <small key={`${port.role}-${port.routeId}`}>
            {port.role} · {port.routeId} · {factoryItemById[port.itemId]?.name ?? text.monitorUnresolved} · {formatRate(port.flowRatePerMinute)} {text.unitsShort}
          </small>
        ))
        : <small>{text.monitorNoRoutes}</small>}
    </div>
  )
}

function placementHint(selection, text) {
  if (isConveyor(selection.machineId)) return text.conveyorHint
  if (isTransportDevice(selection.machineId)) return text.transportHint
  return selection.instanceId == null ? text.placeHint : text.moveHint
}

export default function MachineSelectionDetails({ machine }) {
  const text = useFactoryText()
  const { selection, instance } = useFactoryStore(useShallow(state => ({
    selection: state.selection,
    instance: selectSelectedInstance(state),
  })))
  const { assignRecipe, rotateSelected, removeSelected, deselect } = factoryActions()
  const ports = machine.akedatabase?.ports ?? []
  const recipes = selectMachineRecipes(machine)
  const placed = selection.instanceId != null
  const showRecipes = placed && recipes.length > 0

  return (
    <>
      <div className="factory-selected-machine">
        <MachineImage key={machine.id} machine={machine} />
        <strong>{machine.name}</strong>
        <Chip label={formatFootprint(machine, text)} size="small" />
      </div>
      <p lang="zh-Hans">{machine.description}</p>
      {ports.length > 0 && <p>{text.portSummary(ports)}</p>}
      {showRecipes && (
        <Chip
          label={instance?.recipeId ? text.recipeConfigured : text.noRecipe}
          size="small"
          color={instance?.recipeId ? 'success' : 'default'}
          variant="outlined"
        />
      )}
      {placed && Number(machine.id) === WAREHOUSE_PICKUP_MACHINE_ID && <WarehouseOutput instance={instance} />}
      {placed && isTransportDevice(machine.id) && <TransportFlow instanceId={selection.instanceId} />}
      {showRecipes && (
        <div className="factory-selected-recipes">
          <h4>{text.machineRecipes} <span>{recipes.length}</span></h4>
          {recipes.map(recipe => (
            <RecipeCard
              key={recipe.recipeId}
              recipe={recipe}
              compact
              selected={instance?.recipeId === recipe.recipeId}
              canAssign
              onChoose={assignRecipe}
            />
          ))}
        </div>
      )}
      <p>{placementHint(selection, text)}</p>
      <div className="factory-selection-actions">
        {placed && <Button size="small" startIcon={<RotateRightIcon />} onClick={rotateSelected}>{text.rotate}</Button>}
        {(placed || selection.conveyorCell != null) && (
          <Button size="small" color="error" onClick={removeSelected}>
            {isConveyor(selection.machineId) ? text.removeConveyor : text.remove}
          </Button>
        )}
        <Button size="small" onClick={deselect}>{text.cancel}</Button>
      </div>
    </>
  )
}
