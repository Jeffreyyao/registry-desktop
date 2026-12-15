import React, { useEffect, useRef, useState } from 'react'

interface ResizeHandleProps {
  onResizeDelta: (deltaX: number) => void
  onReset?: () => void
  ariaLabel: string
}

export const ResizeHandle: React.FC<ResizeHandleProps> = ({
  onResizeDelta,
  onReset,
  ariaLabel,
}) => {
  const [isDragging, setIsDragging] = useState(false)
  const lastXRef = useRef<number>(0)
  const onResizeDeltaRef = useRef(onResizeDelta)
  onResizeDeltaRef.current = onResizeDelta

  useEffect(() => {
    if (!isDragging) return

    const handleMouseMove = (e: MouseEvent) => {
      const delta = e.clientX - lastXRef.current
      if (delta !== 0) {
        lastXRef.current = e.clientX
        onResizeDeltaRef.current(delta)
      }
    }

    const handleMouseUp = () => {
      setIsDragging(false)
    }

    const prevCursor = document.body.style.cursor
    const prevUserSelect = document.body.style.userSelect
    document.body.style.cursor = 'col-resize'
    document.body.style.userSelect = 'none'

    window.addEventListener('mousemove', handleMouseMove)
    window.addEventListener('mouseup', handleMouseUp)
    window.addEventListener('blur', handleMouseUp)

    return () => {
      document.body.style.cursor = prevCursor
      document.body.style.userSelect = prevUserSelect
      window.removeEventListener('mousemove', handleMouseMove)
      window.removeEventListener('mouseup', handleMouseUp)
      window.removeEventListener('blur', handleMouseUp)
    }
  }, [isDragging])

  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label={ariaLabel}
      title="Drag to resize · Double-click to reset"
      onMouseDown={(e) => {
        if (e.button !== 0) return
        e.preventDefault()
        lastXRef.current = e.clientX
        setIsDragging(true)
      }}
      onDoubleClick={() => onReset?.()}
      className="group relative z-20 w-0 shrink-0 cursor-col-resize select-none"
    >
      {/* Wide 7px invisible grab zone centered on the border */}
      <div className="absolute inset-y-0 -left-[3px] w-[7px] flex justify-center">
        {/* Visible hairline that widens and highlights on hover/drag */}
        <div
          className={`h-full transition-colors ${
            isDragging
              ? 'w-[2px] bg-gh-accent'
              : 'w-[1px] bg-gh-border group-hover:w-[2px] group-hover:bg-gh-accent'
          }`}
        />
      </div>
    </div>
  )
}
