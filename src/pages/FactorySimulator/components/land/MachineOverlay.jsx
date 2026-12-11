import { memo } from 'react'
import { SIZE, footprintFor, isTransportDevice, rotatePortPosition, worldPortsForInstance } from '../../domain/model'
import MachineImage from '../shared/MachineImage'
import PortMarker from './PortMarker'

const SIDE_ANCHORS = {
  north: { left: 50, top: 13, along: 'left' },
  east: { left: 87, top: 50, along: 'top' },
  south: { left: 50, top: 87, along: 'left' },
  west: { left: 13, top: 50, along: 'top' },
}
const SIDE_ANGLES = { north: 0, east: 90, south: 180, west: 270 }

// A bridge has an input and an output on every side; spread them along the
// edge so both stay clickable without overlapping the neighbouring sides.
function transportMarkers(placed) {
  const ports = worldPortsForInstance(placed)
  return ports.map(port => {
    const side = port.outwardDirections?.[0]
    const anchor = SIDE_ANCHORS[side]
    if (!anchor) return null
    const shared = ports.filter(other => other.outwardDirections?.[0] === side).length > 1
    const offset = shared ? (port.role === 'input' ? -13 : 13) : 0
    const flowAngle = port.role === 'output' ? SIDE_ANGLES[side] : (SIDE_ANGLES[side] + 180) % 360
    return {
      port,
      left: anchor.left + (anchor.along === 'left' ? offset : 0),
      top: anchor.top + (anchor.along === 'top' ? offset : 0),
      flowAngle,
    }
  }).filter(Boolean)
}

function MachineOverlay({ placed, selected }) {
  const { anchor, machineId, machine, footprint, rotation } = placed
  const row = Math.floor(anchor / SIZE)
  const column = anchor % SIZE
  const ports = machine.akedatabase?.ports ?? []
  const sourceFootprint = machine.akedatabase?.footprint ?? { width: footprintFor(machineId).width, depth: footprintFor(machineId).height }
  const portFootprint = [90, 270].includes(rotation)
    ? { width: sourceFootprint.depth, depth: sourceFootprint.width }
    : sourceFootprint

  return (
    <div
      className={`factory-machine-overlay${selected ? ' selected' : ''}${isTransportDevice(machineId) ? ' transport' : ''}`}
      style={{
        left: `${column / SIZE * 100}%`,
        top: `${row / SIZE * 100}%`,
        width: `${footprint.width / SIZE * 100}%`,
        height: `${footprint.height / SIZE * 100}%`,
      }}
    >
      <MachineImage machine={machine} />
      {isTransportDevice(machineId)
        ? transportMarkers(placed).map(({ port, left, top, flowAngle }) => (
          <PortMarker key={port.id} placed={placed} port={port} left={left} top={top} flowAngle={flowAngle} />
        ))
        : ports.map((port, index) => {
          const position = rotatePortPosition(port, sourceFootprint, rotation)
          const x = Number(position?.x)
          const z = Number(position?.z)
          if (!Number.isFinite(x) || !Number.isFinite(z)) return null
          return (
            <PortMarker
              key={`${port.role}-${port.index ?? index}`}
              placed={placed}
              port={port}
              left={((x + 0.5) / portFootprint.width) * 100}
              top={((z + 0.5) / portFootprint.depth) * 100}
            />
          )
        })}
    </div>
  )
}

export default memo(MachineOverlay)
