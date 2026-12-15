import fs from 'node:fs'
import path from 'node:path'

export interface WindowBounds {
  width: number
  height: number
  x?: number
  y?: number
  isMaximized?: boolean
}

export interface DisplayWorkArea {
  x: number
  y: number
  width: number
  height: number
}

export const DEFAULT_WINDOW_WIDTH = 1040
export const DEFAULT_WINDOW_HEIGHT = 680
export const MIN_WINDOW_WIDTH = 820
export const MIN_WINDOW_HEIGHT = 540

export function resolveWindowBounds(
  saved: WindowBounds | null | undefined,
  displayWorkAreas: DisplayWorkArea[]
): Required<Pick<WindowBounds, 'width' | 'height' | 'isMaximized'>> &
  Pick<WindowBounds, 'x' | 'y'> {
  if (!saved) {
    return {
      width: DEFAULT_WINDOW_WIDTH,
      height: DEFAULT_WINDOW_HEIGHT,
      isMaximized: false,
    }
  }

  const width = Math.max(
    MIN_WINDOW_WIDTH,
    Math.round(Number.isFinite(saved.width) ? saved.width : DEFAULT_WINDOW_WIDTH)
  )
  const height = Math.max(
    MIN_WINDOW_HEIGHT,
    Math.round(Number.isFinite(saved.height) ? saved.height : DEFAULT_WINDOW_HEIGHT)
  )

  let x = typeof saved.x === 'number' && Number.isFinite(saved.x) ? Math.round(saved.x) : undefined
  let y = typeof saved.y === 'number' && Number.isFinite(saved.y) ? Math.round(saved.y) : undefined

  // Make sure restored window position is still visible on at least one active display
  if (x !== undefined && y !== undefined && displayWorkAreas.length > 0) {
    const visibleOnAny = displayWorkAreas.some((wa) => {
      const overlapX = Math.min(x! + width, wa.x + wa.width) - Math.max(x!, wa.x)
      const overlapY = Math.min(y! + height, wa.y + wa.height) - Math.max(y!, wa.y)
      return overlapX >= 100 && overlapY >= 100
    })
    if (!visibleOnAny) {
      x = undefined
      y = undefined
    }
  }

  return {
    width,
    height,
    x,
    y,
    isMaximized: Boolean(saved.isMaximized),
  }
}

export class WindowBoundsStore {
  private readonly filePath: string

  constructor(storageDir: string) {
    this.filePath = path.join(storageDir, 'window-bounds.json')
  }

  public load(): WindowBounds | null {
    try {
      if (!fs.existsSync(this.filePath)) return null
      const raw = fs.readFileSync(this.filePath, 'utf8')
      const parsed = JSON.parse(raw) as WindowBounds
      if (parsed && typeof parsed.width === 'number' && typeof parsed.height === 'number') {
        return parsed
      }
    } catch {
      // Ignore corrupt bounds file
    }
    return null
  }

  public save(bounds: WindowBounds): void {
    try {
      const dir = path.dirname(this.filePath)
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true })
      }
      fs.writeFileSync(this.filePath, JSON.stringify(bounds, null, 2), 'utf8')
    } catch {
      // Ignore transient disk write failures on shutdown
    }
  }
}
