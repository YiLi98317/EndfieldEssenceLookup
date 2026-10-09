import { useState } from 'react'
import Inventory2OutlinedIcon from '@mui/icons-material/Inventory2Outlined'

export default function ItemImage({ item }) {
  const [failed, setFailed] = useState(false)
  if (failed || !item?.image) return <Inventory2OutlinedIcon aria-hidden="true" />
  return (
    <img
      src={`${import.meta.env.BASE_URL}${item.image}`}
      alt=""
      loading="lazy"
      draggable={false}
      onError={() => setFailed(true)}
    />
  )
}
