import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { RegistryConfig, RegistryInput } from '../shared/types'
import { normalizeRegistryUrl } from '../shared/format'

export interface SecretCipher {
  isAvailable: () => boolean
  encrypt: (plain: string) => string
  decrypt: (cipherText: string) => string
}

export type SecretEncoding = 'safeStorage' | 'aes' | 'plain'

interface StoredRegistryRecord extends Omit<RegistryConfig, 'hasSecret'> {
  encryptedSecret?: string
  secretEncoding?: SecretEncoding
}

interface PersistedFile {
  version: 1
  seeded: boolean
  registries: StoredRegistryRecord[]
}

const DEFAULT_DEMO_REGISTRIES: StoredRegistryRecord[] = [
  {
    id: 'demo-staging',
    name: 'Acme Staging (Demo)',
    url: 'https://registry.acme-staging.local',
    authType: 'basic',
    username: 'devops-bot',
    encryptedSecret: undefined,
    insecureTls: false,
    deletePolicy: 'auto',
    pinnedRepositories: [],
    kind: 'demo',
    demoDeleteEnabled: true,
    createdAt: new Date().toISOString(),
  },
  {
    id: 'demo-production',
    name: 'Acme Production (Read-only Demo)',
    url: 'https://registry.acme-prod.local',
    authType: 'basic',
    username: 'release-auditor',
    encryptedSecret: undefined,
    insecureTls: false,
    deletePolicy: 'auto',
    pinnedRepositories: [],
    kind: 'demo',
    demoDeleteEnabled: false,
    createdAt: new Date().toISOString(),
  },
]

export class LocalAesCipher {
  private readonly keyPath: string
  private cachedKey: Buffer | null = null

  constructor(storageDir: string) {
    this.keyPath = path.join(storageDir, '.registry-desktop.key')
  }

  private getKey(): Buffer {
    if (this.cachedKey) return this.cachedKey
    const dir = path.dirname(this.keyPath)
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true, mode: 0o700 })
    }
    if (fs.existsSync(this.keyPath)) {
      const hex = fs.readFileSync(this.keyPath, 'utf8').trim()
      if (/^[0-9a-fA-F]{64}$/.test(hex)) {
        this.cachedKey = Buffer.from(hex, 'hex')
        return this.cachedKey
      }
    }
    const key = crypto.randomBytes(32)
    fs.writeFileSync(this.keyPath, key.toString('hex'), { mode: 0o600 })
    this.cachedKey = key
    return key
  }

  public encrypt(plain: string): string {
    const key = this.getKey()
    const iv = crypto.randomBytes(12)
    const cipher = crypto.createCipheriv('aes-256-gcm', key, iv)
    const enc = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()])
    const tag = cipher.getAuthTag()
    return Buffer.concat([iv, tag, enc]).toString('base64')
  }

  public decrypt(cipherText: string): string {
    const key = this.getKey()
    const buf = Buffer.from(cipherText, 'base64')
    const iv = buf.subarray(0, 12)
    const tag = buf.subarray(12, 28)
    const enc = buf.subarray(28)
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv)
    decipher.setAuthTag(tag)
    return Buffer.concat([decipher.update(enc), decipher.final()]).toString('utf8')
  }
}

export interface RegistryStoreOptions {
  /** Prefer local 0600 AES-256-GCM key over OS Keychain (e.g. unsigned macOS dev runs) */
  preferLocalAes?: boolean
}

export class RegistryStore {
  private readonly filePath: string
  private readonly safeStorageCipher: SecretCipher
  private readonly localAes: LocalAesCipher
  private readonly preferLocalAes: boolean
  private readonly secretCache = new Map<string, string | undefined>()
  private data: PersistedFile

  constructor(storageDir: string, cipher: SecretCipher, options?: RegistryStoreOptions) {
    this.filePath = path.join(storageDir, 'registries.json')
    this.safeStorageCipher = cipher
    this.localAes = new LocalAesCipher(storageDir)
    this.preferLocalAes = Boolean(options?.preferLocalAes)
    this.data = this.load()
  }

  private load(): PersistedFile {
    try {
      if (fs.existsSync(this.filePath)) {
        const raw = fs.readFileSync(this.filePath, 'utf8')
        const parsed = JSON.parse(raw) as PersistedFile
        if (parsed && Array.isArray(parsed.registries)) {
          return parsed
        }
      }
    } catch {
      // Fallback to fresh store if corrupted
    }

    const fresh: PersistedFile = {
      version: 1,
      seeded: true,
      registries: DEFAULT_DEMO_REGISTRIES.map((r) => ({ ...r })),
    }
    this.persist(fresh)
    return fresh
  }

  private persist(state: PersistedFile = this.data): void {
    const dir = path.dirname(this.filePath)
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true, mode: 0o700 })
    }
    fs.writeFileSync(this.filePath, JSON.stringify(state, null, 2), {
      encoding: 'utf8',
      mode: 0o600,
    })
  }

  private toPublic(record: StoredRegistryRecord): RegistryConfig {
    const { encryptedSecret, secretEncoding: _enc, ...rest } = record
    return {
      ...rest,
      hasSecret: Boolean(encryptedSecret),
    }
  }

  private decryptSecret(record: StoredRegistryRecord): string | undefined {
    if (!record.encryptedSecret) return undefined

    if (this.secretCache.has(record.id)) {
      return this.secretCache.get(record.id)
    }

    let plain: string | undefined
    if (record.secretEncoding === 'aes') {
      try {
        plain = this.localAes.decrypt(record.encryptedSecret)
      } catch {
        plain = undefined
      }
    } else if (record.secretEncoding === 'safeStorage') {
      try {
        plain = this.safeStorageCipher.decrypt(record.encryptedSecret)
        // Auto-migrate legacy safeStorage secret to local AES when preferLocalAes is enabled
        // so future launches won't trigger macOS Keychain prompts again
        if (plain !== undefined && this.preferLocalAes) {
          record.encryptedSecret = this.localAes.encrypt(plain)
          record.secretEncoding = 'aes'
          this.persist()
        }
      } catch {
        plain = undefined
      }
    } else {
      plain = record.encryptedSecret
    }

    this.secretCache.set(record.id, plain)
    return plain
  }

  private encryptSecret(secret: string): { encryptedSecret: string; secretEncoding: SecretEncoding } {
    if (!this.preferLocalAes && this.safeStorageCipher.isAvailable()) {
      return {
        encryptedSecret: this.safeStorageCipher.encrypt(secret),
        secretEncoding: 'safeStorage',
      }
    }
    return {
      encryptedSecret: this.localAes.encrypt(secret),
      secretEncoding: 'aes',
    }
  }

  public list(): RegistryConfig[] {
    return this.data.registries.map((r) => this.toPublic(r))
  }

  public getWithSecret(id: string): { config: RegistryConfig; secret?: string } | null {
    const rec = this.data.registries.find((r) => r.id === id)
    if (!rec) return null
    return {
      config: this.toPublic(rec),
      secret: this.decryptSecret(rec),
    }
  }

  public save(input: RegistryInput): RegistryConfig {
    const normalizedUrl = normalizeRegistryUrl(input.url)
    if (!normalizedUrl) {
      throw new Error('Registry domain or URL is required.')
    }
    const name = input.name.trim() || normalizedUrl.replace(/^https?:\/\//, '')
    const pinnedRepositories = Array.from(
      new Set(input.pinnedRepositories.map((r) => r.trim()).filter(Boolean))
    )

    const existingIdx = input.id
      ? this.data.registries.findIndex((r) => r.id === input.id)
      : -1

    if (existingIdx !== -1) {
      const existing = this.data.registries[existingIdx]
      let encryptedSecret = existing.encryptedSecret
      let secretEncoding = existing.secretEncoding

      if (input.authType === 'none') {
        encryptedSecret = undefined
        secretEncoding = undefined
        this.secretCache.delete(existing.id)
      } else if (typeof input.secret === 'string' && input.secret.length > 0) {
        const enc = this.encryptSecret(input.secret)
        encryptedSecret = enc.encryptedSecret
        secretEncoding = enc.secretEncoding
        this.secretCache.set(existing.id, input.secret)
      } else if (!input.keepExistingSecret) {
        encryptedSecret = undefined
        secretEncoding = undefined
        this.secretCache.delete(existing.id)
      }

      const updated: StoredRegistryRecord = {
        ...existing,
        name,
        url: normalizedUrl,
        authType: input.authType,
        username: input.authType === 'basic' ? input.username?.trim() || undefined : undefined,
        encryptedSecret,
        secretEncoding,
        insecureTls: Boolean(input.insecureTls),
        deletePolicy: input.deletePolicy,
        pinnedRepositories,
        kind: input.kind ?? existing.kind,
        demoDeleteEnabled:
          input.demoDeleteEnabled !== undefined ? input.demoDeleteEnabled : existing.demoDeleteEnabled,
      }
      this.data.registries[existingIdx] = updated
      this.persist()
      return this.toPublic(updated)
    }

    const id = input.id || crypto.randomUUID()
    let encryptedSecret: string | undefined
    let secretEncoding: SecretEncoding | undefined

    if (input.authType !== 'none' && input.secret) {
      const enc = this.encryptSecret(input.secret)
      encryptedSecret = enc.encryptedSecret
      secretEncoding = enc.secretEncoding
      this.secretCache.set(id, input.secret)
    }

    const created: StoredRegistryRecord = {
      id,
      name,
      url: normalizedUrl,
      authType: input.authType,
      username: input.authType === 'basic' ? input.username?.trim() || undefined : undefined,
      encryptedSecret,
      secretEncoding,
      insecureTls: Boolean(input.insecureTls),
      deletePolicy: input.deletePolicy,
      pinnedRepositories,
      kind: input.kind ?? 'live',
      demoDeleteEnabled: input.demoDeleteEnabled,
      createdAt: new Date().toISOString(),
    }

    this.data.registries.push(created)
    this.persist()
    return this.toPublic(created)
  }

  public remove(id: string): void {
    this.secretCache.delete(id)
    this.data.registries = this.data.registries.filter((r) => r.id !== id)
    this.persist()
  }

  public markUsed(id: string): RegistryConfig | null {
    const rec = this.data.registries.find((r) => r.id === id)
    if (!rec) return null
    rec.lastUsedAt = new Date().toISOString()
    this.persist()
    return this.toPublic(rec)
  }

  public pinRepository(id: string, repository: string): RegistryConfig {
    const rec = this.data.registries.find((r) => r.id === id)
    if (!rec) throw new Error('Registry not found.')
    const clean = repository.trim().replace(/^\/+|\/+$/g, '')
    if (!clean) throw new Error('Repository name is required.')
    if (!rec.pinnedRepositories.includes(clean)) {
      rec.pinnedRepositories = [...rec.pinnedRepositories, clean]
      this.persist()
    }
    return this.toPublic(rec)
  }

  public unpinRepository(id: string, repository: string): RegistryConfig {
    const rec = this.data.registries.find((r) => r.id === id)
    if (!rec) throw new Error('Registry not found.')
    rec.pinnedRepositories = rec.pinnedRepositories.filter((r) => r !== repository)
    this.persist()
    return this.toPublic(rec)
  }
}
