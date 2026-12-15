import { app, BrowserWindow, ipcMain, Menu, nativeImage, safeStorage, screen, session, shell } from 'electron'
import fs from 'node:fs'
import path from 'node:path'
import {
  DeleteImageRequest,
  PageOptions,
  RegistryConfig,
  RegistryInput,
  TagSummary,
} from '../shared/types'
import { normalizeRegistryUrl } from '../shared/format'
import {
  DockerRegistryClient,
  HttpResponseData,
  HttpTransport,
  RegistryCredentials,
} from './registry-client'
import { RegistryStore, SecretCipher } from './store'
import {
  MIN_WINDOW_HEIGHT,
  MIN_WINDOW_WIDTH,
  resolveWindowBounds,
  WindowBoundsStore,
} from './window-state'
import {
  demoDeleteImage,
  demoGetImageDetails,
  demoListRepositories,
  demoListTags,
  demoTestConnection,
} from './demo-registry'

// Set application name as early as possible before app.whenReady()
app.setName('Registry Desktop')

let mainWindow: BrowserWindow | null = null
let store: RegistryStore
let windowBoundsStore: WindowBoundsStore
let client: DockerRegistryClient
const tagSummaryCache = new Map<string, TagSummary[]>()

/**
 * Uses Electron's Chromium network stack (session.fetch) so requests automatically
 * honor macOS/Windows system proxy, PAC, VPN, and HTTP/2 multiplexing — avoiding
 * direct-socket timeouts on Docker Hub and GHCR behind proxies.
 */
function createElectronTransport(): HttpTransport {
  const defaultSes = session.defaultSession
  const insecureSes = session.fromPartition('registry-desktop-insecure-tls', { cache: false })
  insecureSes.setCertificateVerifyProc((_request, callback) => {
    callback(0)
  })

  return async (url, options): Promise<HttpResponseData> => {
    const activeSession = options.insecureTls ? insecureSes : defaultSes
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), options.timeoutMs)
    try {
      const res = await activeSession.fetch(url, {
        method: options.method,
        headers: options.headers,
        redirect: 'manual',
        signal: controller.signal,
      })

      const headers: Record<string, string> = {}
      res.headers.forEach((value, key) => {
        headers[key.toLowerCase()] = value
      })

      const body =
        options.method.toUpperCase() === 'HEAD'
          ? Buffer.alloc(0)
          : Buffer.from(await res.arrayBuffer())

      return {
        status: res.status,
        headers,
        body,
      }
    } catch (err) {
      if (controller.signal.aborted) {
        const host = (() => {
          try {
            return new URL(url).host
          } catch {
            return url
          }
        })()
        throw new Error(`Request timed out after ${options.timeoutMs}ms (${host})`)
      }
      throw err
    } finally {
      clearTimeout(timer)
    }
  }
}

function createElectronCipher(): SecretCipher {
  return {
    isAvailable: () => {
      try {
        return safeStorage.isEncryptionAvailable()
      } catch {
        return false
      }
    },
    encrypt: (plain: string) => safeStorage.encryptString(plain).toString('base64'),
    decrypt: (cipherText: string) =>
      safeStorage.decryptString(Buffer.from(cipherText, 'base64')),
  }
}

function getCredsOrThrow(registryId: string): RegistryCredentials {
  const entry = store.getWithSecret(registryId)
  if (!entry) {
    throw new Error(`Registry "${registryId}" was not found.`)
  }
  return entry
}

function registerIpcHandlers(): void {
  ipcMain.handle('app:info', () => ({
    version: app.getVersion(),
    platform: process.platform,
    encryptionAvailable: true,
  }))

  ipcMain.handle('registry:list', () => store.list())

  ipcMain.handle('registry:save', (_event, input: RegistryInput) => {
    const saved = store.save(input)
    client.clearCacheForRegistry(saved.id)
    return saved
  })

  ipcMain.handle('registry:delete', (_event, id: string) => {
    client.clearCacheForRegistry(id)
    store.remove(id)
  })

  ipcMain.handle('registry:markUsed', (_event, id: string) => store.markUsed(id))

  ipcMain.handle('registry:pinRepo', (_event, registryId: string, repository: string) =>
    store.pinRepository(registryId, repository)
  )

  ipcMain.handle('registry:unpinRepo', (_event, registryId: string, repository: string) =>
    store.unpinRepository(registryId, repository)
  )

  ipcMain.handle('registry:testConnection', async (_event, input: RegistryInput) => {
    let secret = input.secret
    if ((!secret || secret.length === 0) && input.id && input.keepExistingSecret) {
      const existing = store.getWithSecret(input.id)
      secret = existing?.secret
    }

    const tempConfig: RegistryConfig = {
      id: input.id ?? '__test__',
      name: input.name || 'Test Registry',
      url: normalizeRegistryUrl(input.url),
      authType: input.authType,
      username: input.username,
      hasSecret: Boolean(secret),
      insecureTls: Boolean(input.insecureTls),
      deletePolicy: input.deletePolicy,
      pinnedRepositories: input.pinnedRepositories ?? [],
      kind: input.kind ?? 'live',
      demoDeleteEnabled: input.demoDeleteEnabled,
      createdAt: new Date().toISOString(),
    }

    if (tempConfig.kind === 'demo') {
      return demoTestConnection(tempConfig)
    }

    return client.testConnection({ config: tempConfig, secret })
  })

  ipcMain.handle(
    'registry:listRepositories',
    async (_event, registryId: string, options?: PageOptions) => {
      const creds = getCredsOrThrow(registryId)
      if (creds.config.kind === 'demo') {
        return demoListRepositories(creds.config)
      }
      return client.listRepositories(creds, options)
    }
  )

  ipcMain.handle(
    'registry:listTags',
    async (_event, registryId: string, repository: string, options?: PageOptions) => {
      const creds = getCredsOrThrow(registryId)
      const result =
        creds.config.kind === 'demo'
          ? demoListTags(creds.config, repository)
          : await client.listTags(creds, repository, options)
      const cacheKey = `${registryId}::${repository}`
      if (options?.cursor) {
        const prev = tagSummaryCache.get(cacheKey) ?? []
        const seen = new Set(prev.map((t) => t.name))
        tagSummaryCache.set(cacheKey, [
          ...prev,
          ...result.tags.filter((t) => !seen.has(t.name)),
        ])
      } else {
        tagSummaryCache.set(cacheKey, result.tags)
      }
      return result
    }
  )

  ipcMain.handle(
    'registry:getImageDetails',
    async (
      _event,
      registryId: string,
      repository: string,
      tag: string,
      platformDigest?: string
    ) => {
      const creds = getCredsOrThrow(registryId)
      if (creds.config.kind === 'demo') {
        return demoGetImageDetails(creds.config, repository, tag, platformDigest)
      }
      const knownTags = tagSummaryCache.get(`${registryId}::${repository}`)
      return client.getImageDetails(creds, repository, tag, platformDigest, knownTags)
    }
  )

  ipcMain.handle('registry:deleteImage', async (_event, req: DeleteImageRequest) => {
    const creds = getCredsOrThrow(req.registryId)
    if (creds.config.kind === 'demo') {
      return demoDeleteImage(creds.config, req.repository, req.digest)
    }
    return client.deleteImage(creds, req.repository, req.digest)
  })
}

function loadAppIcon(): Electron.NativeImage | undefined {
  const candidates = [
    path.join(app.getAppPath(), 'assets', 'icon.png'),
    path.join(__dirname, '../../assets/icon.png'),
  ]
  for (const p of candidates) {
    if (fs.existsSync(p)) {
      const img = nativeImage.createFromPath(p)
      if (!img.isEmpty()) return img
    }
  }
  return undefined
}

function createWindow(appIcon?: Electron.NativeImage): void {
  const isMac = process.platform === 'darwin'
  const displays = screen.getAllDisplays().map((d) => d.workArea)
  const initial = resolveWindowBounds(windowBoundsStore.load(), displays)

  mainWindow = new BrowserWindow({
    width: initial.width,
    height: initial.height,
    x: initial.x,
    y: initial.y,
    minWidth: MIN_WINDOW_WIDTH,
    minHeight: MIN_WINDOW_HEIGHT,
    title: 'Registry Desktop',
    icon: appIcon,
    backgroundColor: '#161b22',
    titleBarStyle: isMac ? 'hiddenInset' : 'default',
    trafficLightPosition: isMac ? { x: 14, y: 18 } : undefined,
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  })

  if (initial.isMaximized) {
    mainWindow.maximize()
  }

  let saveTimer: NodeJS.Timeout | null = null
  const persistBounds = () => {
    if (!mainWindow || mainWindow.isDestroyed()) return
    const isMaximized = mainWindow.isMaximized()
    const bounds = mainWindow.getNormalBounds()
    windowBoundsStore.save({
      width: bounds.width,
      height: bounds.height,
      x: bounds.x,
      y: bounds.y,
      isMaximized,
    })
  }

  const schedulePersistBounds = () => {
    if (saveTimer) clearTimeout(saveTimer)
    saveTimer = setTimeout(() => {
      saveTimer = null
      persistBounds()
    }, 250)
  }

  mainWindow.on('resize', schedulePersistBounds)
  mainWindow.on('move', schedulePersistBounds)
  mainWindow.on('maximize', persistBounds)
  mainWindow.on('unmaximize', persistBounds)
  mainWindow.on('close', () => {
    if (saveTimer) {
      clearTimeout(saveTimer)
      saveTimer = null
    }
    persistBounds()
  })

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://') || url.startsWith('http://')) {
      shell.openExternal(url)
    }
    return { action: 'deny' }
  })

  const devServerUrl = process.env.VITE_DEV_SERVER_URL
  if (devServerUrl) {
    mainWindow.loadURL(devServerUrl)
  } else {
    mainWindow.loadFile(path.join(__dirname, '../../dist/index.html'))
  }

  mainWindow.on('closed', () => {
    mainWindow = null
  })
}

function createApplicationMenu(): void {
  const isMac = process.platform === 'darwin'
  const template: Electron.MenuItemConstructorOptions[] = [
    ...(isMac
      ? [
          {
            label: 'Registry Desktop',
            submenu: [
              { role: 'about' as const, label: 'About Registry Desktop' },
              { type: 'separator' as const },
              { role: 'services' as const },
              { type: 'separator' as const },
              { role: 'hide' as const, label: 'Hide Registry Desktop' },
              { role: 'hideOthers' as const },
              { role: 'unhide' as const },
              { type: 'separator' as const },
              { role: 'quit' as const, label: 'Quit Registry Desktop' },
            ],
          },
        ]
      : []),
    {
      label: 'File',
      submenu: [isMac ? { role: 'close' as const } : { role: 'quit' as const }],
    },
    {
      label: 'Edit',
      submenu: [
        { role: 'undo' as const },
        { role: 'redo' as const },
        { type: 'separator' as const },
        { role: 'cut' as const },
        { role: 'copy' as const },
        { role: 'paste' as const },
        { role: 'selectAll' as const },
      ],
    },
    {
      label: 'View',
      submenu: [
        { role: 'reload' as const },
        { role: 'forceReload' as const },
        { role: 'toggleDevTools' as const },
        { type: 'separator' as const },
        { role: 'resetZoom' as const },
        { role: 'zoomIn' as const },
        { role: 'zoomOut' as const },
        { type: 'separator' as const },
        { role: 'togglefullscreen' as const },
      ],
    },
    {
      label: 'Window',
      submenu: [
        { role: 'minimize' as const },
        { role: 'zoom' as const },
        ...(isMac ? [{ role: 'front' as const }] : []),
      ],
    },
  ]

  Menu.setApplicationMenu(Menu.buildFromTemplate(template))
}

app.whenReady().then(() => {
  app.setName('Registry Desktop')
  if (process.platform === 'darwin') {
    app.setAboutPanelOptions({
      applicationName: 'Registry Desktop',
      applicationVersion: app.getVersion(),
    })
  }
  const appIcon = loadAppIcon()
  if (process.platform === 'darwin' && appIcon && app.dock) {
    app.dock.setIcon(appIcon)
  }

  const userDataDir = app.getPath('userData')
  // In unpackaged macOS runs (npm run dev / npm start), use 0600 local AES-256-GCM
  // encryption so unsigned Electron binaries never trigger repeated macOS Keychain prompts.
  const preferLocalAes = process.platform === 'darwin' && !app.isPackaged
  client = new DockerRegistryClient(createElectronTransport())
  store = new RegistryStore(userDataDir, createElectronCipher(), { preferLocalAes })
  windowBoundsStore = new WindowBoundsStore(userDataDir)
  registerIpcHandlers()
  createApplicationMenu()
  createWindow(appIcon)

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow(appIcon)
    }
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
  }
})
