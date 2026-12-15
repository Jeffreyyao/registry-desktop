import { afterEach, describe, expect, it } from 'vitest'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { RegistryStore, SecretCipher } from './store'

const mockCipher: SecretCipher = {
  isAvailable: () => true,
  encrypt: (plain: string) => Buffer.from(`ENC:${plain}`, 'utf8').toString('base64'),
  decrypt: (cipherText: string) => {
    const decoded = Buffer.from(cipherText, 'base64').toString('utf8')
    return decoded.replace(/^ENC:/, '')
  },
}

describe('RegistryStore', () => {
  const tempDirs: string[] = []

  const makeTempDir = () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'registry-desktop-test-'))
    tempDirs.push(dir)
    return dir
  }

  afterEach(() => {
    while (tempDirs.length > 0) {
      const dir = tempDirs.pop()!
      fs.rmSync(dir, { recursive: true, force: true })
    }
  })

  it('encrypts secrets at rest and preserves them when editing with keepExistingSecret', () => {
    const dir = makeTempDir()
    const store = new RegistryStore(dir, mockCipher)

    const saved = store.save({
      name: 'Internal Harbor',
      url: 'registry.internal.io',
      authType: 'basic',
      username: 'ci-user',
      secret: 'super-secret-pass',
      insecureTls: true,
      deletePolicy: 'auto',
      pinnedRepositories: ['core/api'],
    })

    expect(saved.url).toBe('https://registry.internal.io')
    expect(saved.hasSecret).toBe(true)

    // Verify raw file on disk does not contain plaintext password
    const diskRaw = fs.readFileSync(path.join(dir, 'registries.json'), 'utf8')
    expect(diskRaw).not.toContain('super-secret-pass')

    // Re-open store and decrypt
    const reloaded = new RegistryStore(dir, mockCipher)
    const entry = reloaded.getWithSecret(saved.id)
    expect(entry?.secret).toBe('super-secret-pass')

    // Update name without changing secret
    reloaded.save({
      id: saved.id,
      name: 'Internal Harbor Prod',
      url: 'https://registry.internal.io',
      authType: 'basic',
      username: 'ci-user',
      keepExistingSecret: true,
      insecureTls: false,
      deletePolicy: 'disabled',
      pinnedRepositories: ['core/api', 'core/web'],
    })

    const updated = reloaded.getWithSecret(saved.id)
    expect(updated?.config.name).toBe('Internal Harbor Prod')
    expect(updated?.config.deletePolicy).toBe('disabled')
    expect(updated?.secret).toBe('super-secret-pass')
  })

  it('pins and unpins manual repositories', () => {
    const dir = makeTempDir()
    const store = new RegistryStore(dir, mockCipher)
    const saved = store.save({
      name: 'Docker Hub',
      url: 'https://registry-1.docker.io',
      authType: 'none',
      insecureTls: false,
      deletePolicy: 'disabled',
      pinnedRepositories: [],
    })

    const pinned = store.pinRepository(saved.id, 'library/nginx')
    expect(pinned.pinnedRepositories).toEqual(['library/nginx'])

    const unpinned = store.unpinRepository(saved.id, 'library/nginx')
    expect(unpinned.pinnedRepositories).toEqual([])
  })

  it('encrypts with local AES-256-GCM without touching Keychain and migrates legacy safeStorage secrets', () => {
    const dir = makeTempDir()
    let safeStorageDecryptCalls = 0
    const spyCipher: SecretCipher = {
      isAvailable: () => true,
      encrypt: (plain) => mockCipher.encrypt(plain),
      decrypt: (ct) => {
        safeStorageDecryptCalls += 1
        return mockCipher.decrypt(ct)
      },
    }

    // First save using legacy safeStorage mode
    const legacyStore = new RegistryStore(dir, spyCipher, { preferLocalAes: false })
    const saved = legacyStore.save({
      name: 'Legacy Keychain Reg',
      url: 'https://reg.example.com',
      authType: 'basic',
      username: 'user',
      secret: 'my-token-123',
      insecureTls: false,
      deletePolicy: 'auto',
      pinnedRepositories: [],
    })

    // Reopen with preferLocalAes: true -> decrypts once, migrates to AES, caches in memory
    const devStore = new RegistryStore(dir, spyCipher, { preferLocalAes: true })
    expect(devStore.getWithSecret(saved.id)?.secret).toBe('my-token-123')
    expect(devStore.getWithSecret(saved.id)?.secret).toBe('my-token-123')
    expect(safeStorageDecryptCalls).toBe(1)

    // Verify migrated file on disk uses AES and does not contain plaintext
    const diskRaw = fs.readFileSync(path.join(dir, 'registries.json'), 'utf8')
    expect(diskRaw).not.toContain('my-token-123')
    expect(diskRaw).toContain('"secretEncoding": "aes"')

    // Reopen again -> never touches safeStorage anymore!
    const nextLaunch = new RegistryStore(dir, spyCipher, { preferLocalAes: true })
    expect(nextLaunch.getWithSecret(saved.id)?.secret).toBe('my-token-123')
    expect(safeStorageDecryptCalls).toBe(1)
  })
})
