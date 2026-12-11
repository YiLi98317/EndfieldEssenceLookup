import { useEffect, useState } from 'react'

const MIN_SIZE = 32

// Side length of the largest square that fits inside the referenced element.
export function useGridFit(ref, initialSize = 400) {
  const [size, setSize] = useState(initialSize)

  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => {
      setSize(Math.max(MIN_SIZE, Math.min(entry.contentRect.width, entry.contentRect.height)))
    })
    observer.observe(ref.current)
    return () => observer.disconnect()
  }, [ref])

  return size
}
