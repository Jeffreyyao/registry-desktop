import {
  CatalogResult,
  ConnectionTestResult,
  DeleteCapability,
  DeleteImageResult,
  ImageConfigDetails,
  ImageDetails,
  LayerInfo,
  PlatformSummary,
  RegistryConfig,
  TagsResult,
  TagSummary,
} from '../shared/types'
import { buildPullCommand, splitRepositoryName } from '../shared/format'

interface DemoPlatformManifest {
  os: string
  architecture: string
  variant?: string
  digest: string
  mediaType: string
  configDigest: string
  configSize: number
  config: ImageConfigDetails
  layers: LayerInfo[]
}

interface DemoImageRecord {
  tag: string
  digest: string
  mediaType: string
  created: string
  isMultiArch: boolean
  platforms: DemoPlatformManifest[]
}

interface DemoRegistryState {
  repos: Map<string, DemoImageRecord[]>
}

const demoStates = new Map<string, DemoRegistryState>()

function makeHash(seed: string): string {
  let h1 = 0xdeadbeef ^ seed.length
  let h2 = 0x41c6ce57 ^ seed.length
  for (let i = 0; i < seed.length; i++) {
    const ch = seed.charCodeAt(i)
    h1 = Math.imul(h1 ^ ch, 2654435761)
    h2 = Math.imul(h2 ^ ch, 1597334677)
  }
  const part = (n: number) => (n >>> 0).toString(16).padStart(8, '0')
  let out = ''
  for (let i = 0; i < 4; i++) {
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507)
    h2 = Math.imul(h2 ^ (h2 >>> 13), 3266489909)
    out += part(h1) + part(h2)
  }
  return `sha256:${out.slice(0, 64)}`
}

function createPlatformManifest(params: {
  seed: string
  os: string
  arch: string
  variant?: string
  created: string
  entrypoint: string[]
  cmd: string[]
  workingDir: string
  user: string
  ports: string[]
  env: Array<{ key: string; value: string }>
  labels: Record<string, string>
  layers: Array<{ size: number; createdBy: string }>
}): DemoPlatformManifest {
  const manifestDigest = makeHash(`${params.seed}:manifest:${params.os}:${params.arch}`)
  const configDigest = makeHash(`${params.seed}:config:${params.os}:${params.arch}`)
  const layerInfos: LayerInfo[] = params.layers.map((l, idx) => ({
    index: idx,
    digest: makeHash(`${params.seed}:layer:${idx}:${params.arch}`),
    size: l.size,
    mediaType: 'application/vnd.oci.image.layer.v1.tar+gzip',
    createdBy: l.createdBy,
    created: params.created,
    emptyLayer: false,
  }))

  const history = [
    ...params.layers.map((l) => ({
      created: params.created,
      createdBy: l.createdBy,
      emptyLayer: false,
    })),
    {
      created: params.created,
      createdBy: `WORKDIR ${params.workingDir}`,
      emptyLayer: true,
    },
    {
      created: params.created,
      createdBy: `USER ${params.user}`,
      emptyLayer: true,
    },
    {
      created: params.created,
      createdBy: `ENTRYPOINT ${JSON.stringify(params.entrypoint)}`,
      emptyLayer: true,
    },
  ]

  return {
    os: params.os,
    architecture: params.arch,
    variant: params.variant,
    digest: manifestDigest,
    mediaType: 'application/vnd.oci.image.manifest.v1+json',
    configDigest,
    configSize: 4120,
    config: {
      os: params.os,
      architecture: params.arch,
      variant: params.variant,
      created: params.created,
      author: 'Acme Release Bot <release@acme.internal>',
      dockerVersion: '27.3.1',
      user: params.user,
      workingDir: params.workingDir,
      entrypoint: params.entrypoint,
      cmd: params.cmd,
      env: params.env,
      exposedPorts: params.ports,
      volumes: ['/var/cache/app'],
      labels: params.labels,
      history,
    },
    layers: layerInfos,
  }
}

function buildInitialDemoState(registryId: string, isProd: boolean): DemoRegistryState {
  const now = Date.now()
  const hoursAgo = (h: number) => new Date(now - h * 3600 * 1000).toISOString()

  const apiGatewayV241Digest = makeHash(`${registryId}:api-gateway:v2.4.1`)
  const apiGatewayV241Platforms = [
    createPlatformManifest({
      seed: `${registryId}:api-gateway:v2.4.1`,
      os: 'linux',
      arch: 'amd64',
      created: hoursAgo(3),
      entrypoint: ['/usr/local/bin/gateway'],
      cmd: ['--config', '/etc/gateway/config.yaml', '--port', '8080'],
      workingDir: '/app',
      user: '10001:10001',
      ports: ['8080/tcp', '9090/tcp'],
      env: [
        { key: 'PATH', value: '/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin' },
        { key: 'NODE_ENV', value: isProd ? 'production' : 'staging' },
        { key: 'LOG_LEVEL', value: isProd ? 'info' : 'debug' },
        { key: 'OTEL_EXPORTER_OTLP_ENDPOINT', value: 'http://otel-collector:4317' },
        { key: 'INTERNAL_API_TOKEN', value: 'tok_demo_redacted_9f8a7c6b' },
      ],
      labels: {
        'org.opencontainers.image.title': 'Acme API Gateway',
        'org.opencontainers.image.version': '2.4.1',
        'org.opencontainers.image.revision': '9d8e7f6a5b4c3d2e1f0a',
        'org.opencontainers.image.source': 'https://github.com/acme/api-gateway',
        'org.opencontainers.image.licenses': 'Apache-2.0',
      },
      layers: [
        { size: 3_412_900, createdBy: 'ADD alpine-minirootfs-3.20.3-x86_64.tar.gz / # buildkit' },
        { size: 1_845_200, createdBy: 'RUN apk add --no-cache ca-certificates tzdata' },
        { size: 18_920_400, createdBy: 'COPY --from=builder /out/gateway /usr/local/bin/gateway' },
        { size: 428_100, createdBy: 'COPY ./config/default.yaml /etc/gateway/config.yaml' },
      ],
    }),
    createPlatformManifest({
      seed: `${registryId}:api-gateway:v2.4.1`,
      os: 'linux',
      arch: 'arm64',
      variant: 'v8',
      created: hoursAgo(3),
      entrypoint: ['/usr/local/bin/gateway'],
      cmd: ['--config', '/etc/gateway/config.yaml', '--port', '8080'],
      workingDir: '/app',
      user: '10001:10001',
      ports: ['8080/tcp', '9090/tcp'],
      env: [
        { key: 'PATH', value: '/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin' },
        { key: 'NODE_ENV', value: isProd ? 'production' : 'staging' },
        { key: 'LOG_LEVEL', value: isProd ? 'info' : 'debug' },
        { key: 'OTEL_EXPORTER_OTLP_ENDPOINT', value: 'http://otel-collector:4317' },
        { key: 'INTERNAL_API_TOKEN', value: 'tok_demo_redacted_9f8a7c6b' },
      ],
      labels: {
        'org.opencontainers.image.title': 'Acme API Gateway',
        'org.opencontainers.image.version': '2.4.1',
        'org.opencontainers.image.revision': '9d8e7f6a5b4c3d2e1f0a',
        'org.opencontainers.image.source': 'https://github.com/acme/api-gateway',
      },
      layers: [
        { size: 3_290_100, createdBy: 'ADD alpine-minirootfs-3.20.3-aarch64.tar.gz / # buildkit' },
        { size: 1_790_000, createdBy: 'RUN apk add --no-cache ca-certificates tzdata' },
        { size: 17_650_800, createdBy: 'COPY --from=builder /out/gateway /usr/local/bin/gateway' },
        { size: 428_100, createdBy: 'COPY ./config/default.yaml /etc/gateway/config.yaml' },
      ],
    }),
  ]

  const apiGatewayV240Platforms = [
    createPlatformManifest({
      seed: `${registryId}:api-gateway:v2.4.0`,
      os: 'linux',
      arch: 'amd64',
      created: hoursAgo(52),
      entrypoint: ['/usr/local/bin/gateway'],
      cmd: ['--config', '/etc/gateway/config.yaml'],
      workingDir: '/app',
      user: '10001:10001',
      ports: ['8080/tcp'],
      env: [{ key: 'NODE_ENV', value: isProd ? 'production' : 'staging' }],
      labels: {
        'org.opencontainers.image.version': '2.4.0',
        'org.opencontainers.image.revision': '4a1b2c3d4e5f6a7b8c9d',
      },
      layers: [
        { size: 3_412_900, createdBy: 'ADD alpine-minirootfs-3.20.3-x86_64.tar.gz / # buildkit' },
        { size: 18_402_000, createdBy: 'COPY --from=builder /out/gateway /usr/local/bin/gateway' },
      ],
    }),
  ]

  const webFrontendLatestPlatforms = [
    createPlatformManifest({
      seed: `${registryId}:web-frontend:latest`,
      os: 'linux',
      arch: 'amd64',
      created: hoursAgo(8),
      entrypoint: ['/docker-entrypoint.sh'],
      cmd: ['nginx', '-g', 'daemon off;'],
      workingDir: '/usr/share/nginx/html',
      user: 'nginx',
      ports: ['80/tcp', '443/tcp'],
      env: [
        { key: 'NGINX_VERSION', value: '1.27.2' },
        { key: 'PUBLIC_API_BASE', value: isProd ? 'https://api.acme.io' : 'https://api.staging.acme.io' },
      ],
      labels: {
        'org.opencontainers.image.title': 'Acme Web Console',
        'org.opencontainers.image.version': '1.18.0',
        'maintainer': 'frontend-team@acme.internal',
      },
      layers: [
        { size: 4_120_000, createdBy: 'ADD alpine-minirootfs-3.20.3-x86_64.tar.gz / # buildkit' },
        { size: 12_850_000, createdBy: 'RUN apk add --no-cache nginx=1.27.2-r0' },
        { size: 6_430_000, createdBy: 'COPY --from=ui-build /workspace/dist /usr/share/nginx/html' },
        { size: 18_400, createdBy: 'COPY ./nginx.conf /etc/nginx/conf.d/default.conf' },
      ],
    }),
    createPlatformManifest({
      seed: `${registryId}:web-frontend:latest`,
      os: 'linux',
      arch: 'arm64',
      variant: 'v8',
      created: hoursAgo(8),
      entrypoint: ['/docker-entrypoint.sh'],
      cmd: ['nginx', '-g', 'daemon off;'],
      workingDir: '/usr/share/nginx/html',
      user: 'nginx',
      ports: ['80/tcp', '443/tcp'],
      env: [
        { key: 'NGINX_VERSION', value: '1.27.2' },
        { key: 'PUBLIC_API_BASE', value: isProd ? 'https://api.acme.io' : 'https://api.staging.acme.io' },
      ],
      labels: {
        'org.opencontainers.image.title': 'Acme Web Console',
        'org.opencontainers.image.version': '1.18.0',
      },
      layers: [
        { size: 3_980_000, createdBy: 'ADD alpine-minirootfs-3.20.3-aarch64.tar.gz / # buildkit' },
        { size: 12_110_000, createdBy: 'RUN apk add --no-cache nginx=1.27.2-r0' },
        { size: 6_430_000, createdBy: 'COPY --from=ui-build /workspace/dist /usr/share/nginx/html' },
        { size: 18_400, createdBy: 'COPY ./nginx.conf /etc/nginx/conf.d/default.conf' },
      ],
    }),
  ]

  const mlWorkerPlatforms = [
    createPlatformManifest({
      seed: `${registryId}:ml-worker:cuda-12.4`,
      os: 'linux',
      arch: 'amd64',
      created: hoursAgo(19),
      entrypoint: ['python3', '-m', 'worker.main'],
      cmd: ['--workers', '4', '--batch-size', '32'],
      workingDir: '/srv/worker',
      user: 'appuser',
      ports: ['8000/tcp'],
      env: [
        { key: 'PYTHONUNBUFFERED', value: '1' },
        { key: 'CUDA_VISIBLE_DEVICES', value: '0' },
        { key: 'MODEL_CACHE_DIR', value: '/var/cache/models' },
        { key: 'HF_API_SECRET', value: 'hf_demo_secret_xyz123' },
      ],
      labels: {
        'org.opencontainers.image.title': 'Acme Embedding Worker',
        'org.opencontainers.image.version': '0.9.4',
        'com.acme.gpu': 'nvidia-cuda-12.4',
      },
      layers: [
        { size: 28_900_000, createdBy: 'ADD ubuntu-noble-oci-amd64-root.tar.gz /' },
        { size: 184_500_000, createdBy: 'RUN apt-get update && apt-get install -y python3.12 cuda-cudart-12-4' },
        { size: 312_000_000, createdBy: 'RUN pip install --no-cache-dir torch==2.5.1 transformers==4.46.0' },
        { size: 4_850_000, createdBy: 'COPY ./src /srv/worker' },
      ],
    }),
  ]

  const backupPlatforms = [
    createPlatformManifest({
      seed: `${registryId}:postgres-backup:16-alpine`,
      os: 'linux',
      arch: 'amd64',
      created: hoursAgo(140),
      entrypoint: ['/usr/local/bin/backup.sh'],
      cmd: [],
      workingDir: '/backup',
      user: 'postgres',
      ports: [],
      env: [
        { key: 'PG_MAJOR', value: '16' },
        { key: 'S3_BUCKET', value: isProd ? 'acme-prod-db-backups' : 'acme-staging-db-backups' },
        { key: 'AWS_SECRET_ACCESS_KEY', value: 'demo_aws_secret_placeholder' },
      ],
      labels: {
        'org.opencontainers.image.title': 'PostgreSQL S3 Backup Runner',
        'org.opencontainers.image.version': '16.4',
      },
      layers: [
        { size: 3_412_900, createdBy: 'ADD alpine-minirootfs-3.20.3-x86_64.tar.gz /' },
        { size: 19_200_000, createdBy: 'RUN apk add --no-cache postgresql16-client aws-cli zstd' },
        { size: 12_400, createdBy: 'COPY ./scripts/backup.sh /usr/local/bin/backup.sh' },
      ],
    }),
  ]

  const repos = new Map<string, DemoImageRecord[]>()
  repos.set('acme/api-gateway', [
    {
      tag: 'latest',
      digest: apiGatewayV241Digest,
      mediaType: 'application/vnd.oci.image.index.v1+json',
      created: hoursAgo(3),
      isMultiArch: true,
      platforms: apiGatewayV241Platforms,
    },
    {
      tag: 'v2.4.1',
      digest: apiGatewayV241Digest,
      mediaType: 'application/vnd.oci.image.index.v1+json',
      created: hoursAgo(3),
      isMultiArch: true,
      platforms: apiGatewayV241Platforms,
    },
    {
      tag: 'v2.4.0',
      digest: apiGatewayV240Platforms[0].digest,
      mediaType: 'application/vnd.oci.image.manifest.v1+json',
      created: hoursAgo(52),
      isMultiArch: false,
      platforms: apiGatewayV240Platforms,
    },
    ...(isProd
      ? []
      : [
          {
            tag: 'pr-842-canary',
            digest: makeHash(`${registryId}:api-gateway:pr-842`),
            mediaType: 'application/vnd.oci.image.manifest.v1+json',
            created: hoursAgo(1),
            isMultiArch: false,
            platforms: [
              createPlatformManifest({
                seed: `${registryId}:api-gateway:pr-842`,
                os: 'linux',
                arch: 'amd64',
                created: hoursAgo(1),
                entrypoint: ['/usr/local/bin/gateway'],
                cmd: ['--experimental-http3'],
                workingDir: '/app',
                user: '10001:10001',
                ports: ['8080/tcp', '8443/udp'],
                env: [{ key: 'NODE_ENV', value: 'canary' }],
                labels: { 'org.opencontainers.image.version': '2.5.0-pr.842' },
                layers: [
                  { size: 3_412_900, createdBy: 'ADD alpine-minirootfs-3.20.3-x86_64.tar.gz / # buildkit' },
                  { size: 19_110_000, createdBy: 'COPY --from=builder /out/gateway /usr/local/bin/gateway' },
                ],
              }),
            ],
          },
        ]),
  ])

  repos.set('acme/web-frontend', [
    {
      tag: 'latest',
      digest: makeHash(`${registryId}:web-frontend:latest`),
      mediaType: 'application/vnd.oci.image.index.v1+json',
      created: hoursAgo(8),
      isMultiArch: true,
      platforms: webFrontendLatestPlatforms,
    },
    {
      tag: 'v1.18.0',
      digest: makeHash(`${registryId}:web-frontend:v1.18.0`),
      mediaType: 'application/vnd.oci.image.index.v1+json',
      created: hoursAgo(30),
      isMultiArch: true,
      platforms: webFrontendLatestPlatforms,
    },
  ])

  repos.set('acme/ml-worker', [
    {
      tag: 'cuda-12.4',
      digest: mlWorkerPlatforms[0].digest,
      mediaType: 'application/vnd.oci.image.manifest.v1+json',
      created: hoursAgo(19),
      isMultiArch: false,
      platforms: mlWorkerPlatforms,
    },
  ])

  repos.set('platform/postgres-backup', [
    {
      tag: '16-alpine',
      digest: backupPlatforms[0].digest,
      mediaType: 'application/vnd.oci.image.manifest.v1+json',
      created: hoursAgo(140),
      isMultiArch: false,
      platforms: backupPlatforms,
    },
  ])

  return { repos }
}

function getDemoState(registry: RegistryConfig): DemoRegistryState {
  let state = demoStates.get(registry.id)
  if (!state) {
    state = buildInitialDemoState(registry.id, registry.demoDeleteEnabled === false)
    demoStates.set(registry.id, state)
  }
  return state
}

function getDemoDeleteCapability(registry: RegistryConfig): DeleteCapability {
  if (registry.deletePolicy === 'disabled') return 'locked'
  if (registry.demoDeleteEnabled === false) return 'unsupported'
  return 'supported'
}

export function demoTestConnection(registry: RegistryConfig): ConnectionTestResult {
  return {
    ok: true,
    latencyMs: 14,
    apiVersion: 'registry/2.0 (demo)',
    catalogSupported: true,
    deleteCapability: getDemoDeleteCapability(registry),
    authModeDetected: registry.authType === 'none' ? 'Anonymous' : 'Bearer Token',
  }
}

export function demoListRepositories(registry: RegistryConfig): CatalogResult {
  const state = getDemoState(registry)
  const pinnedSet = new Set(registry.pinnedRepositories)
  const names = Array.from(state.repos.keys()).sort()
  return {
    catalogSupported: true,
    deleteCapability: getDemoDeleteCapability(registry),
    hasMore: false,
    repositories: names.map((name) => {
      const { namespace, shortName } = splitRepositoryName(name)
      return {
        name,
        namespace,
        shortName,
        pinned: pinnedSet.has(name),
        source: 'catalog',
      }
    }),
  }
}

export function demoListTags(registry: RegistryConfig, repository: string): TagsResult {
  const state = getDemoState(registry)
  const records = state.repos.get(repository) ?? []
  const tags: TagSummary[] = records.map((rec) => {
    const primary = rec.platforms[0]
    const totalSize = primary
      ? primary.layers.reduce((sum, l) => sum + l.size, 0) + primary.configSize
      : 0
    const platforms: PlatformSummary[] = rec.platforms.map((p) => ({
      os: p.os,
      architecture: p.architecture,
      variant: p.variant,
      digest: p.digest,
      size: p.layers.reduce((sum, l) => sum + l.size, 0) + p.configSize,
      mediaType: p.mediaType,
    }))
    return {
      name: rec.tag,
      digest: rec.digest,
      mediaType: rec.mediaType,
      totalSize,
      created: rec.created,
      platforms,
      isMultiArch: rec.isMultiArch,
    }
  })

  return {
    repository,
    tags,
    deleteCapability: getDemoDeleteCapability(registry),
    hasMore: false,
  }
}

export function demoGetImageDetails(
  registry: RegistryConfig,
  repository: string,
  tag: string,
  platformDigest?: string
): ImageDetails {
  const state = getDemoState(registry)
  const records = state.repos.get(repository) ?? []
  const rec = records.find((r) => r.tag === tag)
  if (!rec) {
    throw new Error(`Tag "${tag}" not found in repository "${repository}".`)
  }

  const chosen =
    (platformDigest ? rec.platforms.find((p) => p.digest === platformDigest) : undefined) ??
    rec.platforms[0]

  const sharedTags = records
    .filter((r) => r.digest === rec.digest && r.tag !== rec.tag)
    .map((r) => r.tag)

  const totalSize = chosen.layers.reduce((sum, l) => sum + l.size, 0) + chosen.configSize

  const platforms: PlatformSummary[] = rec.platforms.map((p) => ({
    os: p.os,
    architecture: p.architecture,
    variant: p.variant,
    digest: p.digest,
    size: p.layers.reduce((sum, l) => sum + l.size, 0) + p.configSize,
    mediaType: p.mediaType,
  }))

  const rawManifest = {
    schemaVersion: 2,
    mediaType: chosen.mediaType,
    config: {
      mediaType: 'application/vnd.oci.image.config.v1+json',
      size: chosen.configSize,
      digest: chosen.configDigest,
    },
    layers: chosen.layers.map((l) => ({
      mediaType: l.mediaType,
      size: l.size,
      digest: l.digest,
    })),
  }

  const rawIndex = rec.isMultiArch
    ? {
        schemaVersion: 2,
        mediaType: rec.mediaType,
        manifests: rec.platforms.map((p) => ({
          mediaType: p.mediaType,
          digest: p.digest,
          size: p.layers.reduce((sum, l) => sum + l.size, 0) + p.configSize,
          platform: {
            os: p.os,
            architecture: p.architecture,
            ...(p.variant ? { variant: p.variant } : {}),
          },
        })),
      }
    : undefined

  return {
    registryId: registry.id,
    repository,
    tag: rec.tag,
    digest: rec.digest,
    mediaType: rec.mediaType,
    isMultiArch: rec.isMultiArch,
    platforms,
    selectedPlatformDigest: rec.isMultiArch ? chosen.digest : undefined,
    selectedManifestDigest: chosen.digest,
    selectedManifestMediaType: chosen.mediaType,
    totalSize,
    configDigest: chosen.configDigest,
    configSize: chosen.configSize,
    config: chosen.config,
    layers: chosen.layers,
    rawIndex,
    rawManifest,
    rawConfig: chosen.config,
    deleteCapability: getDemoDeleteCapability(registry),
    sharedTags,
    pullCommand: buildPullCommand(registry.url, repository, tag),
  }
}

export function demoDeleteImage(
  registry: RegistryConfig,
  repository: string,
  digest: string
): DeleteImageResult {
  const cap = getDemoDeleteCapability(registry)
  if (cap === 'locked') {
    return {
      ok: false,
      deleteCapability: 'locked',
      error: 'Deletion is locked for this registry profile. Enable it in Registry Settings.',
    }
  }
  if (cap === 'unsupported') {
    return {
      ok: false,
      deleteCapability: 'unsupported',
      unsupportedByServer: true,
      error:
        'HTTP 405 Method Not Allowed (UNSUPPORTED): This registry has image deletion disabled (REGISTRY_STORAGE_DELETE_ENABLED=false).',
    }
  }

  const state = getDemoState(registry)
  const records = state.repos.get(repository) ?? []
  const remaining = records.filter((r) => r.digest !== digest)
  if (remaining.length === records.length) {
    return {
      ok: false,
      deleteCapability: 'supported',
      error: `Manifest ${digest} was not found in ${repository}.`,
    }
  }
  state.repos.set(repository, remaining)
  return {
    ok: true,
    deletedDigest: digest,
    deleteCapability: 'supported',
  }
}
