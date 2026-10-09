import { memo } from 'react'
import { SIZE, footprintFor, rotatePortPosition } from '../../domain/model'
import MachineImage from '../shared/MachineImage'
import PortMarker from './PortMarker'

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
      className={`factory-machine-overlay${selected ? ' selected' : ''}`}
      style={{
        left: `${column / SIZE * 100}%`,
        top: `${row / SIZE * 100}%`,
        width: `${footprint.width / SIZE * 100}%`,
        height: `${footprint.height / SIZE * 100}%`,
      }}
    >
      <MachineImage machine={machine} />
      {ports.map((port, index) => {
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
