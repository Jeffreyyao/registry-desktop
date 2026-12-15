export type AuthType = 'none' | 'basic' | 'bearer'

export type DeletePolicy = 'auto' | 'enabled' | 'disabled'

export type DeleteCapability = 'supported' | 'unsupported' | 'unknown' | 'locked'

export type RegistryKind = 'live' | 'demo'

export interface RegistryConfig {
  id: string
  name: string
  url: string
  authType: AuthType
  username?: string
  hasSecret: boolean
  insecureTls: boolean
  deletePolicy: DeletePolicy
  pinnedRepositories: string[]
  kind: RegistryKind
  demoDeleteEnabled?: boolean
  createdAt: string
  lastUsedAt?: string
}

export interface RegistryInput {
  id?: string
  name: string
  url: string
  authType: AuthType
  username?: string
  secret?: string
  keepExistingSecret?: boolean
  insecureTls: boolean
  deletePolicy: DeletePolicy
  pinnedRepositories: string[]
  kind?: RegistryKind
  demoDeleteEnabled?: boolean
}

export interface ConnectionTestResult {
  ok: boolean
  latencyMs: number
  apiVersion?: string
  catalogSupported: boolean
  deleteCapability: DeleteCapability
  authModeDetected?: string
  error?: string
}

export interface RepositoryInfo {
  name: string
  namespace: string
  shortName: string
  pinned: boolean
  source: 'catalog' | 'pinned'
}

export interface PageOptions {
  cursor?: string
  pageSize?: number
}

export interface CatalogResult {
  repositories: RepositoryInfo[]
  catalogSupported: boolean
  warning?: string
  deleteCapability: DeleteCapability
  nextCursor?: string
  hasMore: boolean
}

export interface PlatformSummary {
  os: string
  architecture: string
  variant?: string
  digest: string
  size: number
  mediaType: string
}

export interface TagSummary {
  name: string
  digest?: string
  mediaType?: string
  totalSize?: number
  created?: string
  platforms?: PlatformSummary[]
  isMultiArch?: boolean
  inspectError?: string
}

export interface TagsResult {
  repository: string
  tags: TagSummary[]
  deleteCapability: DeleteCapability
  nextCursor?: string
  hasMore: boolean
}

export interface LayerInfo {
  index: number
  digest: string
  size: number
  mediaType: string
  createdBy?: string
  created?: string
  emptyLayer?: boolean
}

export interface ImageHistoryEntry {
  created?: string
  createdBy: string
  emptyLayer: boolean
  comment?: string
}

export interface ImageConfigDetails {
  architecture?: string
  os?: string
  variant?: string
  created?: string
  author?: string
  dockerVersion?: string
  user?: string
  workingDir?: string
  entrypoint?: string[]
  cmd?: string[]
  env: Array<{ key: string; value: string }>
  exposedPorts: string[]
  volumes: string[]
  labels: Record<string, string>
  history: ImageHistoryEntry[]
}

export interface ImageDetails {
  registryId: string
  repository: string
  tag: string
  digest: string
  mediaType: string
  isMultiArch: boolean
  platforms: PlatformSummary[]
  selectedPlatformDigest?: string
  selectedManifestDigest: string
  selectedManifestMediaType: string
  totalSize: number
  configDigest?: string
  configSize?: number
  config?: ImageConfigDetails
  layers: LayerInfo[]
  rawIndex?: unknown
  rawManifest: unknown
  rawConfig?: unknown
  deleteCapability: DeleteCapability
  sharedTags: string[]
  pullCommand: string
}

export interface DeleteImageRequest {
  registryId: string
  repository: string
  digest: string
  tag?: string
}

export interface DeleteImageResult {
  ok: boolean
  deletedDigest?: string
  deleteCapability: DeleteCapability
  error?: string
  unsupportedByServer?: boolean
}

export interface RegistryDesktopAPI {
  listRegistries: () => Promise<RegistryConfig[]>
  saveRegistry: (input: RegistryInput) => Promise<RegistryConfig>
  deleteRegistry: (id: string) => Promise<void>
  markRegistryUsed: (id: string) => Promise<RegistryConfig | null>
  testConnection: (input: RegistryInput) => Promise<ConnectionTestResult>
  listRepositories: (registryId: string, options?: PageOptions) => Promise<CatalogResult>
  pinRepository: (registryId: string, repository: string) => Promise<RegistryConfig>
  unpinRepository: (registryId: string, repository: string) => Promise<RegistryConfig>
  listTags: (registryId: string, repository: string, options?: PageOptions) => Promise<TagsResult>
  getImageDetails: (
    registryId: string,
    repository: string,
    tag: string,
    platformDigest?: string
  ) => Promise<ImageDetails>
  deleteImage: (req: DeleteImageRequest) => Promise<DeleteImageResult>
  getAppInfo: () => Promise<{ version: string; platform: string; encryptionAvailable: boolean }>
}
