import http from 'node:http'
import https from 'node:https'
import { URL } from 'node:url'
import {
  CatalogResult,
  ConnectionTestResult,
  DeleteCapability,
  DeleteImageResult,
  ImageConfigDetails,
  ImageDetails,
  ImageHistoryEntry,
  LayerInfo,
  PageOptions,
  PlatformSummary,
  RegistryConfig,
  RepositoryInfo,
  TagsResult,
  TagSummary,
} from '../shared/types'
import { buildPullCommand, normalizeRegistryUrl, splitRepositoryName } from '../shared/format'

export interface RegistryCredentials {
  config: RegistryConfig
  secret?: string
}

export interface WwwAuthenticateChallenge {
  scheme: 'bearer' | 'basic' | 'other'
  realm?: string
  service?: string
  scope?: string
  raw: string
}

const MANIFEST_ACCEPT_HEADER = [
  'application/vnd.oci.image.index.v1+json',
  'application/vnd.docker.distribution.manifest.list.v2+json',
  'application/vnd.oci.image.manifest.v1+json',
  'application/vnd.docker.distribution.manifest.v2+json',
  'application/vnd.docker.distribution.manifest.v1+prettyjws',
  'application/json',
].join(', ')

const INDEX_MEDIA_TYPES = new Set([
  'application/vnd.oci.image.index.v1+json',
  'application/vnd.docker.distribution.manifest.list.v2+json',
])

export interface HttpResponseData {
  status: number
  headers: Record<string, string | string[] | undefined>
  body: Buffer
}

export interface HttpTransportRequest {
  method: string
  headers: Record<string, string>
  insecureTls: boolean
  timeoutMs: number
}

export type HttpTransport = (
  url: string,
  options: HttpTransportRequest
) => Promise<HttpResponseData>

interface CachedToken {
  token: string
  expiresAt: number
}

const DEFAULT_REPO_PAGE_SIZE = 50
const DEFAULT_TAG_PAGE_SIZE = 30
const DEFAULT_TIMEOUT_MS = 25000

export function parseWwwAuthenticate(headerValue: string | undefined): WwwAuthenticateChallenge | null {
  if (!headerValue) return null
  const trimmed = headerValue.trim()
  const spaceIdx = trimmed.indexOf(' ')
  const rawScheme = (spaceIdx === -1 ? trimmed : trimmed.slice(0, spaceIdx)).toLowerCase()
  const rest = spaceIdx === -1 ? '' : trimmed.slice(spaceIdx + 1)

  const params: Record<string, string> = {}
  const regex = /([a-zA-Z0-9_-]+)=(?:"([^"]*)"|([^,\s]*))/g
  let match: RegExpExecArray | null
  while ((match = regex.exec(rest)) !== null) {
    params[match[1].toLowerCase()] = match[2] ?? match[3] ?? ''
  }

  const scheme = rawScheme === 'bearer' ? 'bearer' : rawScheme === 'basic' ? 'basic' : 'other'
  return {
    scheme,
    realm: params.realm,
    service: params.service,
    scope: params.scope,
    raw: headerValue,
  }
}

export function parseNextLink(linkHeader: string | undefined, baseUrl: string): string | null {
  if (!linkHeader) return null
  const parts = linkHeader.split(',')
  for (const part of parts) {
    const m = part.match(/<([^>]+)>\s*;\s*rel="?next"?/i)
    if (m && m[1]) {
      try {
        return new URL(m[1], baseUrl).toString()
      } catch {
        return null
      }
    }
  }
  return null
}

function getHeader(headers: Record<string, string | string[] | undefined>, name: string): string | undefined {
  const val = headers[name.toLowerCase()]
  if (Array.isArray(val)) return val.join(', ')
  return val
}

function encodeRepoPath(repository: string): string {
  return repository
    .split('/')
    .map((segment) => encodeURIComponent(segment))
    .join('/')
}

export function parseImageConfig(raw: Record<string, unknown> | undefined): ImageConfigDetails | undefined {
  if (!raw || typeof raw !== 'object') return undefined
  const cfg = (raw.config && typeof raw.config === 'object' ? raw.config : {}) as Record<string, unknown>

  const envArray = Array.isArray(cfg.Env) ? cfg.Env : []
  const env: Array<{ key: string; value: string }> = envArray
    .filter((item): item is string => typeof item === 'string')
    .map((entry) => {
      const idx = entry.indexOf('=')
      if (idx === -1) return { key: entry, value: '' }
      return { key: entry.slice(0, idx), value: entry.slice(idx + 1) }
    })

  const exposedPortsObj =
    cfg.ExposedPorts && typeof cfg.ExposedPorts === 'object'
      ? (cfg.ExposedPorts as Record<string, unknown>)
      : {}
  const exposedPorts = Object.keys(exposedPortsObj).sort()

  const volumesObj =
    cfg.Volumes && typeof cfg.Volumes === 'object' ? (cfg.Volumes as Record<string, unknown>) : {}
  const volumes = Object.keys(volumesObj).sort()

  const labelsObj =
    cfg.Labels && typeof cfg.Labels === 'object' ? (cfg.Labels as Record<string, unknown>) : {}
  const labels: Record<string, string> = {}
  for (const [k, v] of Object.entries(labelsObj)) {
    labels[k] = typeof v === 'string' ? v : JSON.stringify(v)
  }

  const rawHistory = Array.isArray(raw.history) ? raw.history : []
  const history: ImageHistoryEntry[] = rawHistory
    .filter((h): h is Record<string, unknown> => Boolean(h && typeof h === 'object'))
    .map((h) => ({
      created: typeof h.created === 'string' ? h.created : undefined,
      createdBy:
        typeof h.created_by === 'string'
          ? h.created_by.replace(/^\/bin\/sh -c #\(nop\)\s*/, '').replace(/^\/bin\/sh -c /, 'RUN ')
          : '',
      emptyLayer: Boolean(h.empty_layer),
      comment: typeof h.comment === 'string' ? h.comment : undefined,
    }))

  return {
    architecture: typeof raw.architecture === 'string' ? raw.architecture : undefined,
    os: typeof raw.os === 'string' ? raw.os : undefined,
    variant: typeof raw.variant === 'string' ? raw.variant : undefined,
    created: typeof raw.created === 'string' ? raw.created : undefined,
    author: typeof raw.author === 'string' ? raw.author : undefined,
    dockerVersion: typeof raw.docker_version === 'string' ? raw.docker_version : undefined,
    user: typeof cfg.User === 'string' && cfg.User.length > 0 ? cfg.User : undefined,
    workingDir:
      typeof cfg.WorkingDir === 'string' && cfg.WorkingDir.length > 0 ? cfg.WorkingDir : undefined,
    entrypoint: Array.isArray(cfg.Entrypoint)
      ? cfg.Entrypoint.filter((x): x is string => typeof x === 'string')
      : undefined,
    cmd: Array.isArray(cfg.Cmd) ? cfg.Cmd.filter((x): x is string => typeof x === 'string') : undefined,
    env,
    exposedPorts,
    volumes,
    labels,
    history,
  }
}

export function mapLayersWithHistory(
  rawLayers: Array<{ digest?: string; size?: number; mediaType?: string }>,
  history: ImageHistoryEntry[] | undefined
): LayerInfo[] {
  const nonEmptyHistory = (history ?? []).filter((h) => !h.emptyLayer)
  return rawLayers.map((layer, index) => {
    const matched = nonEmptyHistory[index]
    return {
      index,
      digest: layer.digest ?? 'unknown',
      size: typeof layer.size === 'number' ? layer.size : 0,
      mediaType: layer.mediaType ?? 'application/vnd.docker.image.rootfs.diff.tar.gzip',
      createdBy: matched?.createdBy,
      created: matched?.created,
      emptyLayer: false,
    }
  })
}

export class DockerRegistryClient {
  private tokenCache = new Map<string, CachedToken>()
  private scopeTokenCache = new Map<string, CachedToken>()
  private observedDeleteCap = new Map<string, DeleteCapability>()
  private readonly customTransport?: HttpTransport

  constructor(transport?: HttpTransport) {
    this.customTransport = transport
  }

  public clearCacheForRegistry(registryId: string): void {
    for (const key of this.tokenCache.keys()) {
      if (key.startsWith(`${registryId}::`)) {
        this.tokenCache.delete(key)
      }
    }
    for (const key of this.scopeTokenCache.keys()) {
      if (key.startsWith(`${registryId}::`)) {
        this.scopeTokenCache.delete(key)
      }
    }
    this.observedDeleteCap.delete(registryId)
  }

  private getScopeHint(registryId: string, targetUrl: string, method: string): string {
    try {
      const u = new URL(targetUrl)
      if (u.pathname === '/v2/' || u.pathname === '/v2') return `${registryId}::root`
      if (u.pathname.startsWith('/v2/_catalog')) return `${registryId}::catalog`
      const m = u.pathname.match(/^\/v2\/(.+?)\/(tags\/list|manifests\/.+|blobs\/.+)$/)
      if (m && m[1]) {
        const action = method.toUpperCase() === 'DELETE' ? 'delete' : 'pull'
        return `${registryId}::repo:${m[1]}:${action}`
      }
    } catch {
      // ignore
    }
    return `${registryId}::default`
  }

  public getEffectiveDeleteCapability(config: RegistryConfig): DeleteCapability {
    if (config.deletePolicy === 'disabled') return 'locked'
    if (config.deletePolicy === 'enabled') return 'supported'
    return this.observedDeleteCap.get(config.id) ?? 'unknown'
  }

  private nodeSingleRequest(
    targetUrl: string,
    options: HttpTransportRequest
  ): Promise<HttpResponseData> {
    return new Promise((resolve, reject) => {
      let parsed: URL
      try {
        parsed = new URL(targetUrl)
      } catch {
        reject(new Error(`Invalid URL: ${targetUrl}`))
        return
      }

      const isHttps = parsed.protocol === 'https:'
      const transport = isHttps ? https : http

      const req = transport.request(
        {
          protocol: parsed.protocol,
          hostname: parsed.hostname,
          port: parsed.port || (isHttps ? 443 : 80),
          path: `${parsed.pathname}${parsed.search}`,
          method: options.method,
          headers: options.headers,
          ...(isHttps ? { rejectUnauthorized: !options.insecureTls } : {}),
        },
        (res) => {
          const chunks: Buffer[] = []
          res.on('data', (chunk: Buffer) => chunks.push(chunk))
          res.on('end', () => {
            resolve({
              status: res.statusCode ?? 0,
              headers: res.headers,
              body: Buffer.concat(chunks),
            })
          })
          res.on('error', reject)
        }
      )

      req.setTimeout(options.timeoutMs, () => {
        req.destroy(new Error(`Request timed out after ${options.timeoutMs}ms (${parsed.host})`))
      })
      req.on('error', reject)
      req.end()
    })
  }

  private async rawRequest(
    targetUrl: string,
    options: {
      method?: string
      headers?: Record<string, string>
      insecureTls?: boolean
      timeoutMs?: number
      maxRedirects?: number
    }
  ): Promise<HttpResponseData> {
    const method = options.method ?? 'GET'
    const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS
    const maxRedirects = options.maxRedirects ?? 5
    const insecureTls = Boolean(options.insecureTls)

    let currentUrl = targetUrl
    let currentHeaders: Record<string, string> = {
      'User-Agent': 'Registry-Desktop/1.0',
      ...(options.headers ?? {}),
    }

    for (let redirectCount = 0; redirectCount <= maxRedirects; redirectCount++) {
      const res = this.customTransport
        ? await this.customTransport(currentUrl, {
            method,
            headers: currentHeaders,
            insecureTls,
            timeoutMs,
          })
        : await this.nodeSingleRequest(currentUrl, {
            method,
            headers: currentHeaders,
            insecureTls,
            timeoutMs,
          })

      const location = getHeader(res.headers, 'location')
      if (
        location &&
        [301, 302, 303, 307, 308].includes(res.status) &&
        redirectCount < maxRedirects
      ) {
        const prevOrigin = new URL(currentUrl).origin
        const nextUrl = new URL(location, currentUrl)
        const nextHeaders = { ...currentHeaders }
        // Never forward Authorization headers to a different origin (e.g., S3/CDN blob redirects)
        if (nextUrl.origin !== prevOrigin) {
          delete nextHeaders.Authorization
          delete nextHeaders.authorization
        }
        currentUrl = nextUrl.toString()
        currentHeaders = nextHeaders
        continue
      }

      return res
    }

    throw new Error(`Too many redirects while requesting ${targetUrl}`)
  }

  private buildDirectAuthHeader(creds: RegistryCredentials): string | undefined {
    const { config, secret } = creds
    if (config.authType === 'basic' && (config.username || secret)) {
      const encoded = Buffer.from(`${config.username ?? ''}:${secret ?? ''}`).toString('base64')
      return `Basic ${encoded}`
    }
    if (config.authType === 'bearer' && secret) {
      return `Bearer ${secret}`
    }
    return undefined
  }

  private async fetchBearerToken(
    creds: RegistryCredentials,
    challenge: WwwAuthenticateChallenge
  ): Promise<string> {
    if (!challenge.realm) {
      throw new Error('Registry requested Bearer auth but omitted realm.')
    }

    const cacheKey = `${creds.config.id}::${challenge.realm}::${challenge.service ?? ''}::${challenge.scope ?? ''}`
    const cached = this.tokenCache.get(cacheKey)
    if (cached && cached.expiresAt > Date.now() + 10_000) {
      return cached.token
    }

    const tokenUrl = new URL(challenge.realm)
    if (challenge.service) tokenUrl.searchParams.set('service', challenge.service)
    if (challenge.scope) tokenUrl.searchParams.set('scope', challenge.scope)
    if (creds.config.username) tokenUrl.searchParams.set('account', creds.config.username)

    const headers: Record<string, string> = {
      Accept: 'application/json',
    }
    if (creds.config.authType === 'basic' && (creds.config.username || creds.secret)) {
      const encoded = Buffer.from(`${creds.config.username ?? ''}:${creds.secret ?? ''}`).toString('base64')
      headers.Authorization = `Basic ${encoded}`
    } else if (creds.config.authType === 'bearer' && creds.secret) {
      headers.Authorization = `Bearer ${creds.secret}`
    }

    const res = await this.rawRequest(tokenUrl.toString(), {
      method: 'GET',
      headers,
      insecureTls: creds.config.insecureTls,
      timeoutMs: DEFAULT_TIMEOUT_MS,
    })

    if (res.status < 200 || res.status >= 300) {
      throw new Error(
        `Authentication failed against ${tokenUrl.host} (HTTP ${res.status}). Check your username/password or token.`
      )
    }

    let parsed: Record<string, unknown>
    try {
      parsed = JSON.parse(res.body.toString('utf8')) as Record<string, unknown>
    } catch {
      throw new Error(`Invalid JSON response from auth realm ${tokenUrl.host}`)
    }

    const token =
      (typeof parsed.token === 'string' && parsed.token) ||
      (typeof parsed.access_token === 'string' && parsed.access_token)
    if (!token) {
      throw new Error(`Auth realm ${tokenUrl.host} did not return a token.`)
    }

    const expiresInSec =
      typeof parsed.expires_in === 'number' && parsed.expires_in > 0 ? parsed.expires_in : 240
    this.tokenCache.set(cacheKey, {
      token,
      expiresAt: Date.now() + expiresInSec * 1000,
    })

    return token
  }

  private async registryRequest(
    creds: RegistryCredentials,
    pathOrUrl: string,
    options?: {
      method?: string
      accept?: string
      timeoutMs?: number
    }
  ): Promise<HttpResponseData> {
    const baseUrl = normalizeRegistryUrl(creds.config.url)
    const targetUrl = /^https?:\/\//i.test(pathOrUrl) ? pathOrUrl : `${baseUrl}${pathOrUrl}`
    const method = options?.method ?? 'GET'
    const timeoutMs = options?.timeoutMs ?? DEFAULT_TIMEOUT_MS
    const headers: Record<string, string> = {}
    if (options?.accept) {
      headers.Accept = options.accept
    }

    const directAuth = this.buildDirectAuthHeader(creds)
    const scopeHint = this.getScopeHint(creds.config.id, targetUrl, method)
    const cachedScopeToken = this.scopeTokenCache.get(scopeHint)

    if (directAuth && creds.config.authType === 'bearer') {
      headers.Authorization = directAuth
    } else if (cachedScopeToken && cachedScopeToken.expiresAt > Date.now() + 10_000) {
      // Proactively reuse valid Bearer token for this scope to avoid an extra 401 RTT
      headers.Authorization = `Bearer ${cachedScopeToken.token}`
    }

    let res = await this.rawRequest(targetUrl, {
      method,
      headers,
      insecureTls: creds.config.insecureTls,
      timeoutMs,
    })

    if (res.status === 401) {
      this.scopeTokenCache.delete(scopeHint)
      const challenge = parseWwwAuthenticate(getHeader(res.headers, 'www-authenticate'))
      if (challenge?.scheme === 'bearer' && challenge.realm) {
        const token = await this.fetchBearerToken(creds, challenge)
        const challengeKey = `${creds.config.id}::${challenge.realm}::${challenge.service ?? ''}::${challenge.scope ?? ''}`
        const cached = this.tokenCache.get(challengeKey)
        this.scopeTokenCache.set(scopeHint, {
          token,
          expiresAt: cached?.expiresAt ?? Date.now() + 240_000,
        })
        res = await this.rawRequest(targetUrl, {
          method,
          headers: {
            ...headers,
            Authorization: `Bearer ${token}`,
          },
          insecureTls: creds.config.insecureTls,
          timeoutMs,
        })
      } else if (directAuth) {
        res = await this.rawRequest(targetUrl, {
          method,
          headers: {
            ...headers,
            Authorization: directAuth,
          },
          insecureTls: creds.config.insecureTls,
          timeoutMs,
        })
      }
    }

    return res
  }

  private extractRegistryError(res: HttpResponseData): { message: string; codes: string[] } {
    const codes: string[] = []
    try {
      const parsed = JSON.parse(res.body.toString('utf8')) as {
        errors?: Array<{ code?: string; message?: string }>
      }
      if (Array.isArray(parsed.errors) && parsed.errors.length > 0) {
        const parts = parsed.errors.map((e) => {
          if (e.code) codes.push(e.code)
          return [e.code, e.message].filter(Boolean).join(': ')
        })
        return { message: parts.join('; '), codes }
      }
    } catch {
      // ignore non-json error body
    }
    const text = res.body.toString('utf8').trim().slice(0, 200)
    return {
      message: text || `HTTP ${res.status}`,
      codes,
    }
  }

  public async testConnection(creds: RegistryCredentials): Promise<ConnectionTestResult> {
    const start = Date.now()
    try {
      const baseUrl = normalizeRegistryUrl(creds.config.url)
      if (!baseUrl) {
        return {
          ok: false,
          latencyMs: 0,
          catalogSupported: false,
          deleteCapability: this.getEffectiveDeleteCapability(creds.config),
          error: 'Registry URL is required.',
        }
      }

      // First unauthenticated probe to detect auth mode
      const probe = await this.rawRequest(`${baseUrl}/v2/`, {
        method: 'GET',
        insecureTls: creds.config.insecureTls,
        timeoutMs: 12000,
      })

      let authModeDetected = 'Anonymous'
      const challenge = parseWwwAuthenticate(getHeader(probe.headers, 'www-authenticate'))
      if (probe.status === 401 && challenge) {
        authModeDetected = challenge.scheme === 'bearer' ? 'Bearer Token' : 'Basic Auth'
      }

      const res = probe.status === 200 ? probe : await this.registryRequest(creds, '/v2/')
      const latencyMs = Date.now() - start

      if (res.status < 200 || res.status >= 300) {
        const err = this.extractRegistryError(res)
        return {
          ok: false,
          latencyMs,
          catalogSupported: false,
          deleteCapability: this.getEffectiveDeleteCapability(creds.config),
          authModeDetected,
          error: `Registry returned HTTP ${res.status}: ${err.message}`,
        }
      }

      const apiVersion = getHeader(res.headers, 'docker-distribution-api-version') ?? 'registry/2.0'

      // Quick catalog probe (1 item)
      let catalogSupported = false
      try {
        const catRes = await this.registryRequest(creds, '/v2/_catalog?n=1', { timeoutMs: 6000 })
        catalogSupported = catRes.status >= 200 && catRes.status < 300
      } catch {
        catalogSupported = false
      }

      return {
        ok: true,
        latencyMs,
        apiVersion,
        catalogSupported,
        deleteCapability: this.getEffectiveDeleteCapability(creds.config),
        authModeDetected,
      }
    } catch (err) {
      return {
        ok: false,
        latencyMs: Date.now() - start,
        catalogSupported: false,
        deleteCapability: this.getEffectiveDeleteCapability(creds.config),
        error: err instanceof Error ? err.message : String(err),
      }
    }
  }

  public async listRepositories(
    creds: RegistryCredentials,
    options?: PageOptions
  ): Promise<CatalogResult> {
    const baseUrl = normalizeRegistryUrl(creds.config.url)
    const pageSize = Math.max(1, Math.min(options?.pageSize ?? DEFAULT_REPO_PAGE_SIZE, 200))
    const isFirstPage = !options?.cursor
    const pinnedSet = new Set(creds.config.pinnedRepositories.map((r) => r.trim()).filter(Boolean))
    const catalogNames = new Set<string>()
    let catalogSupported = true
    let warning: string | undefined
    let nextCursor: string | undefined

    const pageUrl = options?.cursor || `${baseUrl}/v2/_catalog?n=${pageSize}`
    const res = await this.registryRequest(creds, pageUrl)

    if (res.status === 401 || res.status === 403 || res.status === 404 || res.status === 405) {
      catalogSupported = false
      warning =
        'This registry does not expose /v2/_catalog. Pin repositories manually using the "+" button (e.g. library/nginx or org/service).'
    } else if (res.status < 200 || res.status >= 300) {
      const err = this.extractRegistryError(res)
      throw new Error(`Failed to list catalog (HTTP ${res.status}): ${err.message}`)
    } else {
      try {
        const body = JSON.parse(res.body.toString('utf8')) as { repositories?: string[] }
        if (Array.isArray(body.repositories)) {
          for (const repo of body.repositories) {
            if (typeof repo === 'string' && repo.trim()) {
              catalogNames.add(repo.trim())
            }
          }
        }
      } catch {
        throw new Error('Registry returned invalid JSON for /v2/_catalog.')
      }

      const nextLink = parseNextLink(getHeader(res.headers, 'link'), pageUrl)
      if (nextLink && catalogNames.size > 0) {
        nextCursor = nextLink
      }
    }

    const allNames = isFirstPage
      ? new Set<string>([...catalogNames, ...pinnedSet])
      : catalogNames

    const repositories: RepositoryInfo[] = Array.from(allNames)
      .sort((a, b) => a.localeCompare(b))
      .map((name) => {
        const { namespace, shortName } = splitRepositoryName(name)
        return {
          name,
          namespace,
          shortName,
          pinned: pinnedSet.has(name),
          source: catalogNames.has(name) ? 'catalog' : 'pinned',
        }
      })

    return {
      repositories,
      catalogSupported,
      warning,
      deleteCapability: this.getEffectiveDeleteCapability(creds.config),
      nextCursor,
      hasMore: Boolean(nextCursor),
    }
  }

  public async listTags(
    creds: RegistryCredentials,
    repository: string,
    options?: PageOptions
  ): Promise<TagsResult> {
    const baseUrl = normalizeRegistryUrl(creds.config.url)
    const encodedRepo = encodeRepoPath(repository)
    const pageSize = Math.max(1, Math.min(options?.pageSize ?? DEFAULT_TAG_PAGE_SIZE, 200))
    const isFirstPage = !options?.cursor
    const pageUrl = options?.cursor || `${baseUrl}/v2/${encodedRepo}/tags/list?n=${pageSize}`

    const res = await this.registryRequest(creds, pageUrl)
    if (res.status === 404) {
      return {
        repository,
        tags: [],
        deleteCapability: this.getEffectiveDeleteCapability(creds.config),
        hasMore: false,
      }
    }
    if (res.status < 200 || res.status >= 300) {
      const err = this.extractRegistryError(res)
      throw new Error(`Failed to list tags for ${repository} (HTTP ${res.status}): ${err.message}`)
    }

    const body = JSON.parse(res.body.toString('utf8')) as { tags?: string[] | null }
    const tagNames: string[] = Array.isArray(body.tags)
      ? body.tags.filter((t): t is string => typeof t === 'string')
      : []

    const nextLink = parseNextLink(getHeader(res.headers, 'link'), pageUrl)
    const nextCursor = nextLink && tagNames.length > 0 ? nextLink : undefined

    if (isFirstPage && !nextCursor) {
      tagNames.sort((a, b) => {
        if (a === 'latest') return -1
        if (b === 'latest') return 1
        return b.localeCompare(a, undefined, { numeric: true })
      })
    }

    // Probe OPTIONS on the first tag if deleteCapability is unknown (non-intrusive capability check)
    if (
      isFirstPage &&
      creds.config.deletePolicy === 'auto' &&
      !this.observedDeleteCap.has(creds.config.id) &&
      tagNames.length > 0
    ) {
      try {
        const optRes = await this.registryRequest(
          creds,
          `/v2/${encodedRepo}/manifests/${encodeURIComponent(tagNames[0])}`,
          { method: 'OPTIONS', accept: MANIFEST_ACCEPT_HEADER, timeoutMs: 4000 }
        )
        const allow = getHeader(optRes.headers, 'allow')
        if (allow) {
          const methods = allow.split(',').map((m) => m.trim().toUpperCase())
          if (methods.includes('DELETE')) {
            this.observedDeleteCap.set(creds.config.id, 'supported')
          } else if (methods.length > 0) {
            this.observedDeleteCap.set(creds.config.id, 'unsupported')
          }
        }
      } catch {
        // Ignore OPTIONS failures; many registries don't implement OPTIONS
      }
    }

    // Lightweight HEAD enrichment for this page only (does NOT count against Docker Hub pull quota!)
    const CONCURRENCY = 6
    const summaries: TagSummary[] = tagNames.map((name) => ({ name }))

    let cursor = 0
    const worker = async () => {
      while (cursor < summaries.length) {
        const idx = cursor++
        const item = summaries[idx]
        try {
          summaries[idx] = await this.fetchTagSummaryHead(creds, repository, item.name)
        } catch (err) {
          summaries[idx] = {
            name: item.name,
            inspectError: err instanceof Error ? err.message : String(err),
          }
        }
      }
    }

    await Promise.all(Array.from({ length: Math.min(CONCURRENCY, summaries.length) }, () => worker()))

    return {
      repository,
      tags: summaries,
      deleteCapability: this.getEffectiveDeleteCapability(creds.config),
      nextCursor,
      hasMore: Boolean(nextCursor),
    }
  }

  private async fetchTagSummaryHead(
    creds: RegistryCredentials,
    repository: string,
    tag: string
  ): Promise<TagSummary> {
    const encodedRepo = encodeRepoPath(repository)
    const res = await this.registryRequest(
      creds,
      `/v2/${encodedRepo}/manifests/${encodeURIComponent(tag)}`,
      { method: 'HEAD', accept: MANIFEST_ACCEPT_HEADER, timeoutMs: 8000 }
    )

    if (res.status < 200 || res.status >= 300) {
      const err = this.extractRegistryError(res)
      return { name: tag, inspectError: `HTTP ${res.status}: ${err.message}` }
    }

    const digest = getHeader(res.headers, 'docker-content-digest')
    const mediaType = getHeader(res.headers, 'content-type')?.split(';')[0]?.trim()
    const isMultiArch = Boolean(mediaType && INDEX_MEDIA_TYPES.has(mediaType))

    return {
      name: tag,
      digest,
      mediaType,
      isMultiArch,
    }
  }

  public async getImageDetails(
    creds: RegistryCredentials,
    repository: string,
    tag: string,
    platformDigest?: string,
    knownTags?: TagSummary[]
  ): Promise<ImageDetails> {
    const encodedRepo = encodeRepoPath(repository)
    const topRes = await this.registryRequest(
      creds,
      `/v2/${encodedRepo}/manifests/${encodeURIComponent(tag)}`,
      { method: 'GET', accept: MANIFEST_ACCEPT_HEADER }
    )

    if (topRes.status < 200 || topRes.status >= 300) {
      const err = this.extractRegistryError(topRes)
      throw new Error(`Failed to fetch manifest for ${repository}:${tag} (HTTP ${topRes.status}): ${err.message}`)
    }

    const topDigest = getHeader(topRes.headers, 'docker-content-digest') ?? ''
    const topContentType = getHeader(topRes.headers, 'content-type')?.split(';')[0]?.trim() ?? ''
    const topJson = JSON.parse(topRes.body.toString('utf8')) as Record<string, unknown>
    const topMediaType =
      (typeof topJson.mediaType === 'string' ? topJson.mediaType : undefined) ?? topContentType

    const isMultiArch =
      Array.isArray(topJson.manifests) || INDEX_MEDIA_TYPES.has(topMediaType)

    let platforms: PlatformSummary[] = []
    let rawIndex: unknown = undefined
    let activeManifestJson: Record<string, unknown> = topJson
    let activeManifestDigest = topDigest
    let activeManifestMediaType = topMediaType
    let selectedPlatformDigest: string | undefined = undefined

    if (isMultiArch) {
      rawIndex = topJson
      const rawManifests = (topJson.manifests as Array<Record<string, unknown>>) ?? []
      platforms = rawManifests
        .filter((m) => {
          const p = m.platform as Record<string, unknown> | undefined
          if (!p) return true
          return !(p.os === 'unknown' && p.architecture === 'unknown')
        })
        .map((m) => {
          const p = (m.platform as Record<string, unknown> | undefined) ?? {}
          return {
            os: typeof p.os === 'string' ? p.os : 'linux',
            architecture: typeof p.architecture === 'string' ? p.architecture : 'amd64',
            variant: typeof p.variant === 'string' ? p.variant : undefined,
            digest: typeof m.digest === 'string' ? m.digest : '',
            size: typeof m.size === 'number' ? m.size : 0,
            mediaType: typeof m.mediaType === 'string' ? m.mediaType : '',
          }
        })

      const chosen =
        (platformDigest ? platforms.find((p) => p.digest === platformDigest) : undefined) ??
        platforms.find((p) => p.os === 'linux' && p.architecture === 'amd64') ??
        platforms[0]

      if (chosen?.digest) {
        selectedPlatformDigest = chosen.digest
        const childRes = await this.registryRequest(
          creds,
          `/v2/${encodedRepo}/manifests/${encodeURIComponent(chosen.digest)}`,
          { method: 'GET', accept: MANIFEST_ACCEPT_HEADER }
        )
        if (childRes.status >= 200 && childRes.status < 300) {
          activeManifestDigest = getHeader(childRes.headers, 'docker-content-digest') ?? chosen.digest
          const childType = getHeader(childRes.headers, 'content-type')?.split(';')[0]?.trim() ?? ''
          activeManifestJson = JSON.parse(childRes.body.toString('utf8')) as Record<string, unknown>
          activeManifestMediaType =
            (typeof activeManifestJson.mediaType === 'string'
              ? activeManifestJson.mediaType
              : undefined) ?? childType
        }
      }
    }

    const configDescriptor = activeManifestJson.config as
      | { digest?: string; size?: number; mediaType?: string }
      | undefined
    const configDigest = configDescriptor?.digest
    const configSize = configDescriptor?.size

    let rawConfig: Record<string, unknown> | undefined
    let config: ImageConfigDetails | undefined
    if (configDigest) {
      try {
        const cfgRes = await this.registryRequest(
          creds,
          `/v2/${encodedRepo}/blobs/${encodeURIComponent(configDigest)}`,
          { method: 'GET', accept: 'application/json' }
        )
        if (cfgRes.status >= 200 && cfgRes.status < 300) {
          rawConfig = JSON.parse(cfgRes.body.toString('utf8')) as Record<string, unknown>
          config = parseImageConfig(rawConfig)
        }
      } catch {
        // Config blob might be unavailable for non-container OCI artifacts (e.g. Helm charts / cosign)
      }
    }

    const rawLayers = Array.isArray(activeManifestJson.layers)
      ? (activeManifestJson.layers as Array<{ digest?: string; size?: number; mediaType?: string }>)
      : []
    const layers = mapLayersWithHistory(rawLayers, config?.history)
    const totalSize =
      layers.reduce((sum, l) => sum + l.size, 0) + (typeof configSize === 'number' ? configSize : 0)

    const sharedTags = (knownTags ?? [])
      .filter((t) => t.digest && topDigest && t.digest === topDigest && t.name !== tag)
      .map((t) => t.name)

    return {
      registryId: creds.config.id,
      repository,
      tag,
      digest: topDigest,
      mediaType: topMediaType,
      isMultiArch,
      platforms,
      selectedPlatformDigest,
      selectedManifestDigest: activeManifestDigest,
      selectedManifestMediaType: activeManifestMediaType,
      totalSize,
      configDigest,
      configSize,
      config,
      layers,
      rawIndex,
      rawManifest: activeManifestJson,
      rawConfig,
      deleteCapability: this.getEffectiveDeleteCapability(creds.config),
      sharedTags,
      pullCommand: buildPullCommand(creds.config.url, repository, tag),
    }
  }

  public async deleteImage(
    creds: RegistryCredentials,
    repository: string,
    digest: string
  ): Promise<DeleteImageResult> {
    if (creds.config.deletePolicy === 'disabled') {
      return {
        ok: false,
        deleteCapability: 'locked',
        error: 'Deletion is locked for this registry profile. Enable it in Registry Settings.',
      }
    }

    if (!digest || !digest.includes(':')) {
      return {
        ok: false,
        deleteCapability: this.getEffectiveDeleteCapability(creds.config),
        error: 'A canonical manifest digest (e.g. sha256:...) is required to delete an image.',
      }
    }

    const encodedRepo = encodeRepoPath(repository)
    try {
      const res = await this.registryRequest(
        creds,
        `/v2/${encodedRepo}/manifests/${encodeURIComponent(digest)}`,
        { method: 'DELETE', accept: MANIFEST_ACCEPT_HEADER }
      )

      if (res.status === 202 || res.status === 200 || res.status === 204) {
        this.observedDeleteCap.set(creds.config.id, 'supported')
        return {
          ok: true,
          deletedDigest: digest,
          deleteCapability: this.getEffectiveDeleteCapability(creds.config),
        }
      }

      const err = this.extractRegistryError(res)
      const isUnsupported =
        res.status === 405 ||
        err.codes.includes('UNSUPPORTED') ||
        /unsupported|delete.*disabled/i.test(err.message)

      if (isUnsupported) {
        this.observedDeleteCap.set(creds.config.id, 'unsupported')
        return {
          ok: false,
          deleteCapability: 'unsupported',
          unsupportedByServer: true,
          error:
            `Deletion is not enabled on this registry (HTTP ${res.status}: ${err.message}). ` +
            'Enable REGISTRY_STORAGE_DELETE_ENABLED=true on the registry server to allow image deletion.',
        }
      }

      return {
        ok: false,
        deleteCapability: this.getEffectiveDeleteCapability(creds.config),
        error: `Failed to delete manifest (HTTP ${res.status}): ${err.message}`,
      }
    } catch (error) {
      return {
        ok: false,
        deleteCapability: this.getEffectiveDeleteCapability(creds.config),
        error: error instanceof Error ? error.message : String(error),
      }
    }
  }
}
