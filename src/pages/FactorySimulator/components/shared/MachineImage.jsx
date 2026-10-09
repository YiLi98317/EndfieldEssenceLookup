import { useState } from 'react'
import FactoryOutlinedIcon from '@mui/icons-material/FactoryOutlined'

export default function MachineImage({ machine }) {
  const [failed, setFailed] = useState(false)
  if (failed || !machine?.image) return <FactoryOutlinedIcon aria-hidden="true" />
  return (
    <img
      src={`${import.meta.env.BASE_URL}${machine.image}`}
      alt=""
      loading="lazy"
      draggable={false}
      onError={() => setFailed(true)}
    />
  )
}
