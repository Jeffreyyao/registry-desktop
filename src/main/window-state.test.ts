import { afterEach, describe, expect, it } from 'vitest'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {
  DEFAULT_WINDOW_HEIGHT,
  DEFAULT_WINDOW_WIDTH,
  MIN_WINDOW_HEIGHT,
  MIN_WINDOW_WIDTH,
  resolveWindowBounds,
  WindowBoundsStore,
} from './window-state'

describe('window-state persistence & bounds resolution', () => {
  const tempDirs: string[] = []

  const makeTempDir = () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'registry-win-state-'))
    tempDirs.push(dir)
    return dir
  }

  afterEach(() => {
    while (tempDirs.length > 0) {
      fs.rmSync(tempDirs.pop()!, { recursive: true, force: true })
    }
  })

  it('uses compact default size when no saved bounds exist', () => {
    const resolved = resolveWindowBounds(null, [{ x: 0, y: 0, width: 1920, height: 1080 }])
    expect(resolved).toEqual({
      width: DEFAULT_WINDOW_WIDTH,
      height: DEFAULT_WINDOW_HEIGHT,
      isMaximized: false,
    })
  })

  it('persists and restores saved window bounds across reloads', () => {
    const dir = makeTempDir()
    const store = new WindowBoundsStore(dir)
    store.save({ width: 1180, height: 740, x: 120, y: 80, isMaximized: false })

    const reloaded = new WindowBoundsStore(dir).load()
    const resolved = resolveWindowBounds(reloaded, [{ x: 0, y: 0, width: 1920, height: 1080 }])
    expect(resolved).toEqual({
      width: 1180,
      height: 740,
      x: 120,
      y: 80,
      isMaximized: false,
    })
  })

  it('clamps to minimum bounds and clears off-screen coordinates', () => {
    const resolved = resolveWindowBounds(
      { width: 400, height: 300, x: 5000, y: 4000, isMaximized: true },
      [{ x: 0, y: 0, width: 1440, height: 900 }]
    )
    expect(resolved).toEqual({
      width: MIN_WINDOW_WIDTH,
      height: MIN_WINDOW_HEIGHT,
      x: undefined,
      y: undefined,
      isMaximized: true,
    })
  })
})
