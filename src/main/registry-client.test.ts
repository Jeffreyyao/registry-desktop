import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import http from 'node:http'
import { AddressInfo } from 'node:net'
import {
  DockerRegistryClient,
  HttpTransport,
  parseImageConfig,
  parseNextLink,
  parseWwwAuthenticate,
} from './registry-client'
import { RegistryConfig } from '../shared/types'

describe('DockerRegistryClient protocol helpers', () => {
  it('parses WWW-Authenticate Bearer challenges accurately', () => {
    const ch = parseWwwAuthenticate(
      'Bearer realm="https://auth.docker.io/token",service="registry.docker.io",scope="repository:library/nginx:pull"'
    )
    expect(ch).toEqual({
      scheme: 'bearer',
      realm: 'https://auth.docker.io/token',
      service: 'registry.docker.io',
      scope: 'repository:library/nginx:pull',
      raw: 'Bearer realm="https://auth.docker.io/token",service="registry.docker.io",scope="repository:library/nginx:pull"',
    })
  })

  it('parses Link pagination next headers', () => {
    const next = parseNextLink(
      '</v2/_catalog?last=acme%2Fapi&n=100>; rel="next"',
      'https://registry.example.com/v2/_catalog?n=100'
    )
    expect(next).toBe('https://registry.example.com/v2/_catalog?last=acme%2Fapi&n=100')
  })

  it('parses OCI image config env, ports, labels, and history', () => {
    const parsed = parseImageConfig({
      os: 'linux',
      architecture: 'amd64',
      created: '2026-10-01T12:00:00Z',
      config: {
        User: '1000',
        WorkingDir: '/app',
        Entrypoint: ['/bin/server'],
        Cmd: ['--port=8080'],
        Env: ['NODE_ENV=production', 'API_KEY=secret=123'],
        ExposedPorts: { '8080/tcp': {} },
        Labels: { 'org.opencontainers.image.version': '1.2.3' },
      },
      history: [
        { created_by: '/bin/sh -c #(nop) ADD file:abc /', empty_layer: false },
        { created_by: '/bin/sh -c #(nop) WORKDIR /app', empty_layer: true },
      ],
    })
    expect(parsed?.os).toBe('linux')
    expect(parsed?.env).toEqual([
      { key: 'NODE_ENV', value: 'production' },
      { key: 'API_KEY', value: 'secret=123' },
    ])
    expect(parsed?.exposedPorts).toEqual(['8080/tcp'])
    expect(parsed?.labels['org.opencontainers.image.version']).toBe('1.2.3')
    expect(parsed?.history[0].createdBy).toBe('ADD file:abc /')
  })

  it('supports paged catalog & tag pulls via Link cursor, uses HEAD for tags, and reuses Bearer tokens', async () => {
    const seenRequests: Array<{ method: string; url: string; auth?: string }> = []
    let tokenFetches = 0

    const mockTransport: HttpTransport = async (url, opts) => {
      seenRequests.push({ method: opts.method, url, auth: opts.headers.Authorization })
      const u = new URL(url)

      if (u.pathname === '/token') {
        tokenFetches += 1
        return {
          status: 200,
          headers: { 'content-type': 'application/json' },
          body: Buffer.from(JSON.stringify({ token: 'tok-abc', expires_in: 300 })),
        }
      }

      if (opts.headers.Authorization !== 'Bearer tok-abc') {
        return {
          status: 401,
          headers: {
            'www-authenticate':
              'Bearer realm="https://auth.example.com/token",service="registry.example.com",scope="repository:library/nginx:pull"',
          },
          body: Buffer.from('{}'),
        }
      }

      if (u.pathname === '/v2/_catalog') {
        const last = u.searchParams.get('last')
        if (!last) {
          return {
            status: 200,
            headers: {
              'content-type': 'application/json',
              link: '</v2/_catalog?last=library%2Fnginx&n=2>; rel="next"',
            },
            body: Buffer.from(JSON.stringify({ repositories: ['library/alpine', 'library/nginx'] })),
          }
        }
        return {
          status: 200,
          headers: { 'content-type': 'application/json' },
          body: Buffer.from(JSON.stringify({ repositories: ['library/postgres'] })),
        }
      }

      if (u.pathname === '/v2/library/nginx/tags/list') {
        const last = u.searchParams.get('last')
        if (!last) {
          return {
            status: 200,
            headers: {
              'content-type': 'application/json',
              link: '</v2/library/nginx/tags/list?last=1.26&n=2>; rel="next"',
            },
            body: Buffer.from(JSON.stringify({ name: 'library/nginx', tags: ['1.25', '1.26'] })),
          }
        }
        return {
          status: 200,
          headers: { 'content-type': 'application/json' },
          body: Buffer.from(JSON.stringify({ name: 'library/nginx', tags: ['latest'] })),
        }
      }

      if (u.pathname.startsWith('/v2/library/nginx/manifests/')) {
        if (opts.method === 'OPTIONS') {
          return { status: 405, headers: {}, body: Buffer.alloc(0) }
        }
        expect(opts.method).toBe('HEAD')
        return {
          status: 200,
          headers: {
            'content-type': 'application/vnd.oci.image.index.v1+json',
            'docker-content-digest': 'sha256:9999999999999999999999999999999999999999999999999999999999999999',
          },
          body: Buffer.alloc(0),
        }
      }

      return { status: 404, headers: {}, body: Buffer.alloc(0) }
    }

    const client = new DockerRegistryClient(mockTransport)
    const creds = {
      config: {
        id: 'paged-hub',
        name: 'Docker Hub',
        url: 'https://registry-1.docker.io',
        authType: 'none' as const,
        hasSecret: false,
        insecureTls: false,
        deletePolicy: 'auto' as const,
        pinnedRepositories: [],
        kind: 'live' as const,
        createdAt: new Date().toISOString(),
      },
    }

    // Catalog Page 1 & Page 2
    const cat1 = await client.listRepositories(creds, { pageSize: 2 })
    expect(cat1.repositories.map((r) => r.name)).toEqual(['library/alpine', 'library/nginx'])
    expect(cat1.hasMore).toBe(true)
    expect(cat1.nextCursor).toBe('https://registry-1.docker.io/v2/_catalog?last=library%2Fnginx&n=2')

    const cat2 = await client.listRepositories(creds, { cursor: cat1.nextCursor, pageSize: 2 })
    expect(cat2.repositories.map((r) => r.name)).toEqual(['library/postgres'])
    expect(cat2.hasMore).toBe(false)

    // Tags Page 1 & Page 2 (uses HEAD, reuses cached Bearer token!)
    const tags1 = await client.listTags(creds, 'library/nginx', { pageSize: 2 })
    expect(tags1.tags.map((t) => t.name)).toEqual(['1.25', '1.26'])
    expect(tags1.tags[0].isMultiArch).toBe(true)
    expect(tags1.hasMore).toBe(true)
    expect(tags1.nextCursor).toBe('https://registry-1.docker.io/v2/library/nginx/tags/list?last=1.26&n=2')

    const tags2 = await client.listTags(creds, 'library/nginx', { cursor: tags1.nextCursor, pageSize: 2 })
    expect(tags2.tags.map((t) => t.name)).toEqual(['latest'])
    expect(tags2.hasMore).toBe(false)

    // Token was fetched only once per distinct scope (catalog + repo:library/nginx) and reused across pages & HEADs
    expect(tokenFetches).toBe(1)
    const manifestCalls = seenRequests.filter(
      (r) => r.url.includes('/manifests/') && r.method !== 'OPTIONS'
    )
    expect(manifestCalls.length).toBe(3)
    expect(manifestCalls.every((r) => r.method === 'HEAD')).toBe(true)
  })
})

describe('DockerRegistryClient live HTTP v2 integration', () => {
  let server: http.Server
  let baseUrl: string
  let deleteEnabled = true
  const deletedDigests: string[] = []

  const MANIFEST_DIGEST = 'sha256:1111111111111111111111111111111111111111111111111111111111111111'
  const CONFIG_DIGEST = 'sha256:2222222222222222222222222222222222222222222222222222222222222222'

  beforeAll(async () => {
    server = http.createServer((req, res) => {
      const url = new URL(req.url || '/', `http://127.0.0.1`)

      // Token endpoint for Bearer auth challenge
      if (url.pathname === '/auth/token') {
        const auth = req.headers.authorization
        const expected = `Basic ${Buffer.from('admin:s3cr3t').toString('base64')}`
        if (auth !== expected) {
          res.writeHead(401, { 'Content-Type': 'application/json' })
          res.end(JSON.stringify({ error: 'invalid credentials' }))
          return
        }
        res.writeHead(200, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ token: 'valid-jwt-token', expires_in: 300 }))
        return
      }

      // Require Bearer token for all /v2/* endpoints
      if (req.headers.authorization !== 'Bearer valid-jwt-token') {
        res.writeHead(401, {
          'WWW-Authenticate': `Bearer realm="${baseUrl}/auth/token",service="mock-registry",scope="registry:catalog:*"`,
          'Docker-Distribution-Api-Version': 'registry/2.0',
        })
        res.end(JSON.stringify({ errors: [{ code: 'UNAUTHORIZED', message: 'authentication required' }] }))
        return
      }

      if (url.pathname === '/v2/') {
        res.writeHead(200, { 'Docker-Distribution-Api-Version': 'registry/2.0' })
        res.end('{}')
        return
      }

      if (url.pathname === '/v2/_catalog') {
        res.writeHead(200, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ repositories: ['team/service-a', 'team/service-b'] }))
        return
      }

      if (url.pathname === '/v2/team/service-a/tags/list') {
        res.writeHead(200, { 'Content-Type': 'application/json' })
        res.end(
          JSON.stringify({
            name: 'team/service-a',
            tags: deletedDigests.includes(MANIFEST_DIGEST) ? [] : ['latest', 'v1.0.0'],
          })
        )
        return
      }

      if (
        url.pathname === '/v2/team/service-a/manifests/latest' ||
        url.pathname === '/v2/team/service-a/manifests/v1.0.0'
      ) {
        if (req.method === 'OPTIONS') {
          res.writeHead(200, { Allow: deleteEnabled ? 'GET, HEAD, DELETE' : 'GET, HEAD' })
          res.end()
          return
        }
        res.writeHead(200, {
          'Content-Type': 'application/vnd.docker.distribution.manifest.v2+json',
          'Docker-Content-Digest': MANIFEST_DIGEST,
        })
        res.end(
          JSON.stringify({
            schemaVersion: 2,
            mediaType: 'application/vnd.docker.distribution.manifest.v2+json',
            config: {
              mediaType: 'application/vnd.docker.container.image.v1+json',
              size: 1024,
              digest: CONFIG_DIGEST,
            },
            layers: [
              {
                mediaType: 'application/vnd.docker.image.rootfs.diff.tar.gzip',
                size: 5_000_000,
                digest: 'sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
              },
            ],
          })
        )
        return
      }

      if (url.pathname === `/v2/team/service-a/blobs/${encodeURIComponent(CONFIG_DIGEST)}` || url.pathname === `/v2/team/service-a/blobs/${CONFIG_DIGEST}`) {
        res.writeHead(200, { 'Content-Type': 'application/json' })
        res.end(
          JSON.stringify({
            os: 'linux',
            architecture: 'amd64',
            created: '2026-12-01T10:00:00Z',
            config: {
              Entrypoint: ['/app/start'],
              Env: ['APP_ENV=prod'],
              Labels: { 'org.opencontainers.image.version': '1.0.0' },
            },
            history: [{ created_by: 'COPY . /app', empty_layer: false }],
          })
        )
        return
      }

      if (
        req.method === 'DELETE' &&
        (url.pathname === `/v2/team/service-a/manifests/${encodeURIComponent(MANIFEST_DIGEST)}` ||
          url.pathname === `/v2/team/service-a/manifests/${MANIFEST_DIGEST}`)
      ) {
        if (!deleteEnabled) {
          res.writeHead(405, { 'Content-Type': 'application/json' })
          res.end(
            JSON.stringify({
              errors: [{ code: 'UNSUPPORTED', message: 'The operation is unsupported.' }],
            })
          )
          return
        }
        deletedDigests.push(MANIFEST_DIGEST)
        res.writeHead(202)
        res.end()
        return
      }

      res.writeHead(404)
      res.end()
    })

    await new Promise<void>((resolve) => {
      server.listen(0, '127.0.0.1', () => {
        const addr = server.address() as AddressInfo
        baseUrl = `http://127.0.0.1:${addr.port}`
        resolve()
      })
    })
  })

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()))
  })

  const makeConfig = (overrides?: Partial<RegistryConfig>): RegistryConfig => ({
    id: 'test-live-1',
    name: 'Mock Live Registry',
    url: baseUrl,
    authType: 'basic',
    username: 'admin',
    hasSecret: true,
    insecureTls: false,
    deletePolicy: 'auto',
    pinnedRepositories: [],
    kind: 'live',
    createdAt: new Date().toISOString(),
    ...overrides,
  })

  it('authenticates via Bearer challenge, lists catalog, inspects image & detects shared tags', async () => {
    const client = new DockerRegistryClient()
    const creds = { config: makeConfig(), secret: 's3cr3t' }

    const testRes = await client.testConnection(creds)
    expect(testRes.ok).toBe(true)
    expect(testRes.catalogSupported).toBe(true)
    expect(testRes.authModeDetected).toBe('Bearer Token')

    const catalog = await client.listRepositories(creds)
    expect(catalog.repositories.map((r) => r.name)).toEqual(['team/service-a', 'team/service-b'])

    const tags = await client.listTags(creds, 'team/service-a')
    expect(tags.tags.map((t) => t.name)).toEqual(['latest', 'v1.0.0'])
    expect(tags.deleteCapability).toBe('supported')

    const details = await client.getImageDetails(creds, 'team/service-a', 'latest', undefined, tags.tags)
    expect(details.digest).toBe(MANIFEST_DIGEST)
    expect(details.sharedTags).toEqual(['v1.0.0'])
    expect(details.layers).toHaveLength(1)
    expect(details.layers[0].createdBy).toBe('COPY . /app')
    expect(details.totalSize).toBe(5_001_024)
  })

  it('handles 405 UNSUPPORTED gracefully when repo disables deletion', async () => {
    deleteEnabled = false
    const client = new DockerRegistryClient()
    const creds = { config: makeConfig({ id: 'test-ro' }), secret: 's3cr3t' }

    const delRes = await client.deleteImage(creds, 'team/service-a', MANIFEST_DIGEST)
    expect(delRes.ok).toBe(false)
    expect(delRes.unsupportedByServer).toBe(true)
    expect(delRes.deleteCapability).toBe('unsupported')
    expect(client.getEffectiveDeleteCapability(creds.config)).toBe('unsupported')
  })

  it('blocks deletion when profile deletePolicy is disabled (locked)', async () => {
    deleteEnabled = true
    const client = new DockerRegistryClient()
    const creds = {
      config: makeConfig({ id: 'test-locked', deletePolicy: 'disabled' }),
      secret: 's3cr3t',
    }

    const delRes = await client.deleteImage(creds, 'team/service-a', MANIFEST_DIGEST)
    expect(delRes.ok).toBe(false)
    expect(delRes.deleteCapability).toBe('locked')
  })

  it('deletes manifest when server supports DELETE', async () => {
    deleteEnabled = true
    const client = new DockerRegistryClient()
    const creds = { config: makeConfig({ id: 'test-rw' }), secret: 's3cr3t' }

    const delRes = await client.deleteImage(creds, 'team/service-a', MANIFEST_DIGEST)
    expect(delRes.ok).toBe(true)
    expect(delRes.deletedDigest).toBe(MANIFEST_DIGEST)
    expect(deletedDigests).toContain(MANIFEST_DIGEST)
  })
})
