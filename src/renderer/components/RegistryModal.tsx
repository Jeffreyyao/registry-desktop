import React, { useEffect, useState } from 'react'
import {
  CheckCircle2,
  Eye,
  EyeOff,
  Globe,
  KeyRound,
  Loader2,
  Lock,
  ShieldAlert,
  X,
  XCircle,
} from 'lucide-react'
import {
  AuthType,
  ConnectionTestResult,
  DeletePolicy,
  RegistryConfig,
  RegistryInput,
} from '@shared/types'

interface RegistryModalProps {
  isOpen: boolean
  editingRegistry: RegistryConfig | null
  encryptionAvailable: boolean
  onClose: () => void
  onSave: (input: RegistryInput) => Promise<void>
  onTestConnection: (input: RegistryInput) => Promise<ConnectionTestResult>
}

const PRESETS: Array<{
  label: string
  name: string
  url: string
  authType: AuthType
  pinned: string
  insecureTls?: boolean
}> = [
  {
    label: 'Local (:5000)',
    name: 'Local Docker Registry',
    url: 'http://localhost:5000',
    authType: 'none',
    pinned: '',
  },
  {
    label: 'Docker Hub',
    name: 'Docker Hub',
    url: 'https://registry-1.docker.io',
    authType: 'basic',
    pinned: 'library/nginx\nlibrary/alpine\nlibrary/postgres',
  },
  {
    label: 'GitHub (GHCR)',
    name: 'GitHub Container Registry',
    url: 'https://ghcr.io',
    authType: 'basic',
    pinned: '',
  },
  {
    label: 'Private Registry',
    name: 'Private Registry',
    url: 'https://registry.example.com',
    authType: 'basic',
    pinned: '',
  },
]

export const RegistryModal: React.FC<RegistryModalProps> = ({
  isOpen,
  editingRegistry,
  encryptionAvailable,
  onClose,
  onSave,
  onTestConnection,
}) => {
  const [name, setName] = useState('')
  const [url, setUrl] = useState('')
  const [authType, setAuthType] = useState<AuthType>('basic')
  const [username, setUsername] = useState('')
  const [secret, setSecret] = useState('')
  const [showSecret, setShowSecret] = useState(false)
  const [insecureTls, setInsecureTls] = useState(false)
  const [deletePolicy, setDeletePolicy] = useState<DeletePolicy>('auto')
  const [pinnedText, setPinnedText] = useState('')
  const [demoDeleteEnabled, setDemoDeleteEnabled] = useState<boolean | undefined>(undefined)

  const [testing, setTesting] = useState(false)
  const [saving, setSaving] = useState(false)
  const [testResult, setTestResult] = useState<ConnectionTestResult | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!isOpen) return
    if (editingRegistry) {
      setName(editingRegistry.name)
      setUrl(editingRegistry.url)
      setAuthType(editingRegistry.authType)
      setUsername(editingRegistry.username ?? '')
      setSecret('')
      setInsecureTls(editingRegistry.insecureTls)
      setDeletePolicy(editingRegistry.deletePolicy)
      setPinnedText(editingRegistry.pinnedRepositories.join('\n'))
      setDemoDeleteEnabled(editingRegistry.demoDeleteEnabled)
    } else {
      setName('')
      setUrl('')
      setAuthType('basic')
      setUsername('')
      setSecret('')
      setInsecureTls(false)
      setDeletePolicy('auto')
      setPinnedText('')
      setDemoDeleteEnabled(undefined)
    }
    setShowSecret(false)
    setTestResult(null)
    setError(null)
  }, [isOpen, editingRegistry])

  if (!isOpen) return null

  const buildPayload = (): RegistryInput => {
    const pinnedRepositories = pinnedText
      .split(/[\n,]/)
      .map((s) => s.trim())
      .filter(Boolean)

    return {
      id: editingRegistry?.id,
      name: name.trim(),
      url: url.trim(),
      authType,
      username: authType === 'basic' ? username.trim() : undefined,
      secret: secret.length > 0 ? secret : undefined,
      keepExistingSecret: Boolean(editingRegistry?.hasSecret && secret.length === 0),
      insecureTls,
      deletePolicy,
      pinnedRepositories,
      kind: editingRegistry?.kind ?? 'live',
      demoDeleteEnabled,
    }
  }

  const handleTest = async () => {
    setError(null)
    setTestResult(null)
    if (!url.trim()) {
      setError('Please enter a registry domain or URL first.')
      return
    }
    setTesting(true)
    try {
      const res = await onTestConnection(buildPayload())
      setTestResult(res)
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setTesting(false)
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    if (!url.trim()) {
      setError('Registry domain or URL is required.')
      return
    }
    setSaving(true)
    try {
      await onSave(buildPayload())
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setSaving(false)
    }
  }

  const isDemo = editingRegistry?.kind === 'demo'

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-[1px] px-6 py-12">
      <div className="flex max-h-[calc(100vh-96px)] w-full max-w-[560px] flex-col overflow-hidden rounded-lg border border-gh-border bg-gh-bg text-gh-fg shadow-2xl">
        {/* Modal Header */}
        <div className="flex shrink-0 items-center justify-between border-b border-gh-border bg-gh-bg-subtle px-4 py-3">
          <div>
            <h2 className="text-sm font-semibold text-gh-fg">
              {editingRegistry ? 'Registry Settings & Credentials' : 'Add Docker Registry'}
            </h2>
            <p className="text-xs text-gh-fg-muted">
              Connect to any Docker Registry v2 or OCI Distribution-compliant domain.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-gh-fg-muted hover:bg-gh-bg-hover hover:text-gh-fg"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4">
            {/* Presets for new registry */}
            {!editingRegistry && (
              <div>
                <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-gh-fg-muted">
                  Quick Presets
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {PRESETS.map((preset) => (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() => {
                        setName(preset.name)
                        setUrl(preset.url)
                        setAuthType(preset.authType)
                        setPinnedText(preset.pinned)
                        setTestResult(null)
                      }}
                      className="rounded border border-gh-border bg-gh-bg-subtle px-2.5 py-1 text-xs font-medium text-gh-fg hover:border-gh-accent hover:text-gh-accent transition-colors"
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Name & URL */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-gh-fg">Display Name</label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Production Registry"
                  className="w-full rounded border border-gh-border bg-gh-bg px-2.5 py-1.5 text-xs text-gh-fg placeholder:text-gh-fg-subtle focus:border-gh-accent focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-gh-fg">
                  Registry Domain / URL <span className="text-gh-danger">*</span>
                </label>
                <input
                  type="text"
                  required
                  disabled={isDemo}
                  value={url}
                  onChange={(e) => setUrl(e.target.value)}
                  placeholder="https://registry.example.com"
                  className="w-full rounded border border-gh-border bg-gh-bg px-2.5 py-1.5 font-mono text-xs text-gh-fg placeholder:text-gh-fg-subtle focus:border-gh-accent focus:outline-none disabled:opacity-60"
                />
              </div>
            </div>

            {/* Auth Type Selector */}
            <div>
              <label className="mb-1.5 block text-xs font-medium text-gh-fg">Authentication</label>
              <div className="grid grid-cols-3 gap-1.5 rounded-md border border-gh-border bg-gh-bg-subtle p-1">
                {(
                  [
                    { id: 'none', label: 'Anonymous', icon: Globe },
                    { id: 'basic', label: 'Username / Pass', icon: Lock },
                    { id: 'bearer', label: 'Bearer Token', icon: KeyRound },
                  ] as const
                ).map((item) => {
                  const Icon = item.icon
                  const active = authType === item.id
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setAuthType(item.id)}
                      className={`flex items-center justify-center gap-1.5 whitespace-nowrap rounded px-2 py-1.5 text-xs font-medium transition-colors ${
                        active
                          ? 'bg-gh-bg text-gh-fg shadow-sm border border-gh-border'
                          : 'text-gh-fg-muted hover:text-gh-fg'
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" />
                      {item.label}
                    </button>
                  )
                })}
              </div>
            </div>

            {/* Credentials Fields */}
            {authType === 'basic' && (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 rounded-md border border-gh-border bg-gh-bg-subtle p-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-gh-fg">Username</label>
                  <input
                    type="text"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="docker-user or _json_key"
                    className="w-full rounded border border-gh-border bg-gh-bg px-2.5 py-1.5 text-xs text-gh-fg placeholder:text-gh-fg-subtle focus:border-gh-accent focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-gh-fg">
                    Password / Access Token
                  </label>
                  <div className="relative">
                    <input
                      type={showSecret ? 'text' : 'password'}
                      value={secret}
                      onChange={(e) => setSecret(e.target.value)}
                      placeholder={
                        editingRegistry?.hasSecret
                          ? 'Saved (leave blank to keep)'
                          : 'Password or PAT'
                      }
                      className="w-full rounded border border-gh-border bg-gh-bg py-1.5 pl-2.5 pr-8 text-xs text-gh-fg placeholder:text-gh-fg-subtle focus:border-gh-accent focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowSecret((s) => !s)}
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-gh-fg-muted hover:text-gh-fg"
                    >
                      {showSecret ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                    </button>
                  </div>
                </div>
                <div className="sm:col-span-2 text-[11px] text-gh-fg-muted">
                  {encryptionAvailable
                    ? 'Credentials are encrypted at rest and never exposed to the renderer.'
                    : 'Credentials are stored locally in your user profile.'}
                </div>
              </div>
            )}

            {authType === 'bearer' && (
              <div className="rounded-md border border-gh-border bg-gh-bg-subtle p-3">
                <label className="mb-1 block text-xs font-medium text-gh-fg">Bearer Token</label>
                <div className="relative">
                  <input
                    type={showSecret ? 'text' : 'password'}
                    value={secret}
                    onChange={(e) => setSecret(e.target.value)}
                    placeholder={
                      editingRegistry?.hasSecret
                        ? 'Saved token (leave blank to keep)'
                        : 'Paste static OAuth / JWT bearer token'
                    }
                    className="w-full rounded border border-gh-border bg-gh-bg py-1.5 pl-2.5 pr-8 font-mono text-xs text-gh-fg placeholder:text-gh-fg-subtle focus:border-gh-accent focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowSecret((s) => !s)}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-gh-fg-muted hover:text-gh-fg"
                  >
                    {showSecret ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                  </button>
                </div>
              </div>
            )}

            {/* Delete Policy & TLS */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-gh-fg">
                  Image Deletion Policy
                </label>
                <select
                  value={deletePolicy}
                  onChange={(e) => setDeletePolicy(e.target.value as DeletePolicy)}
                  className="w-full rounded border border-gh-border bg-gh-bg px-2.5 py-1.5 text-xs text-gh-fg focus:border-gh-accent focus:outline-none"
                >
                  <option value="auto">Auto-detect from registry</option>
                  <option value="enabled">Allow deletion (if server permits)</option>
                  <option value="disabled">Read-only lock (disable delete UI)</option>
                </select>
              </div>

              <div className="flex items-end pb-1">
                {!isDemo ? (
                  <label className="flex items-center gap-2 text-xs text-gh-fg cursor-pointer">
                    <input
                      type="checkbox"
                      checked={insecureTls}
                      onChange={(e) => setInsecureTls(e.target.checked)}
                      className="rounded border-gh-border accent-gh-accent"
                    />
                    <span>Allow insecure / self-signed TLS</span>
                  </label>
                ) : (
                  <label className="flex items-center gap-2 text-xs text-gh-fg cursor-pointer">
                    <input
                      type="checkbox"
                      checked={demoDeleteEnabled !== false}
                      onChange={(e) => setDemoDeleteEnabled(e.target.checked)}
                      className="rounded border-gh-border accent-gh-accent"
                    />
                    <span>Simulate server DELETE enabled</span>
                  </label>
                )}
              </div>
            </div>

            {/* Pinned Repositories */}
            {!isDemo && (
              <div>
                <label className="mb-1 block text-xs font-medium text-gh-fg">
                  Pinned Repositories <span className="font-normal text-gh-fg-muted">(optional)</span>
                </label>
                <textarea
                  rows={3}
                  value={pinnedText}
                  onChange={(e) => setPinnedText(e.target.value)}
                  placeholder={'One per line, e.g.\nlibrary/nginx\nmyorg/backend-api'}
                  className="w-full rounded border border-gh-border bg-gh-bg px-2.5 py-1.5 font-mono text-xs text-gh-fg placeholder:text-gh-fg-subtle focus:border-gh-accent focus:outline-none"
                />
                <p className="mt-1 text-[11px] text-gh-fg-muted">
                  Useful for registries like Docker Hub or GHCR where <code className="font-mono">/v2/_catalog</code> is disabled.
                </p>
              </div>
            )}

            {/* Connection Test Result */}
            {testResult && (
              <div
                className={`flex items-start gap-2.5 rounded-md border p-3 text-xs ${
                  testResult.ok
                    ? 'border-gh-success/40 bg-gh-success-subtle text-gh-fg'
                    : 'border-gh-danger/40 bg-gh-danger-subtle text-gh-fg'
                }`}
              >
                {testResult.ok ? (
                  <CheckCircle2 className="h-4 w-4 text-gh-success shrink-0 mt-0.5" />
                ) : (
                  <XCircle className="h-4 w-4 text-gh-danger shrink-0 mt-0.5" />
                )}
                <div className="space-y-1">
                  <div className="font-semibold">
                    {testResult.ok
                      ? `Connected successfully (${testResult.latencyMs}ms)`
                      : 'Connection failed'}
                  </div>
                  {testResult.ok ? (
                    <div className="text-[11px] text-gh-fg-muted">
                      API: <span className="font-mono">{testResult.apiVersion}</span> · Auth:{' '}
                      {testResult.authModeDetected ?? 'None'} · Catalog:{' '}
                      {testResult.catalogSupported ? 'Available' : 'Restricted (use pinned repos)'}
                    </div>
                  ) : (
                    <div className="text-[11px] text-gh-danger">{testResult.error}</div>
                  )}
                </div>
              </div>
            )}

            {error && (
              <div className="flex items-start gap-2 rounded-md border border-gh-danger/40 bg-gh-danger-subtle p-2.5 text-xs text-gh-danger">
                <ShieldAlert className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}
          </div>

          {/* Modal Footer */}
          <div className="flex shrink-0 items-center justify-between border-t border-gh-border bg-gh-bg-subtle px-4 py-3">
            <button
              type="button"
              disabled={testing || saving}
              onClick={handleTest}
              className="inline-flex h-8 items-center justify-center gap-1.5 whitespace-nowrap rounded border border-gh-border bg-gh-bg px-3 text-xs font-medium text-gh-fg hover:bg-gh-bg-hover disabled:opacity-50 transition-colors"
            >
              {testing && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Test Connection
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="inline-flex h-8 items-center justify-center whitespace-nowrap rounded border border-gh-border bg-gh-bg px-3 text-xs font-medium text-gh-fg hover:bg-gh-bg-hover transition-colors"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex h-8 items-center justify-center gap-1.5 whitespace-nowrap rounded border border-transparent bg-gh-accent px-3.5 text-xs font-semibold text-white hover:bg-gh-accent-hover disabled:opacity-50 transition-colors"
              >
                {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                {editingRegistry ? 'Save Changes' : 'Add Registry'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  )
}
