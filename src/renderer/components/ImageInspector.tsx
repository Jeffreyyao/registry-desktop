import React, { useState } from 'react'
import {
  AlertCircle,
  Check,
  Clock,
  Code2,
  Copy,
  Cpu,
  Eye,
  EyeOff,
  HardDrive,
  Info,
  Layers,
  Link2,
  Lock,
  Package,
  ShieldOff,
  Terminal,
  Trash2,
} from 'lucide-react'
import { ImageDetails } from '@shared/types'
import {
  formatAbsoluteDate,
  formatBytes,
  formatPlatform,
  formatRelativeTime,
  formatShortDigest,
  isSensitiveEnvKey,
} from '@shared/format'

interface ImageInspectorProps {
  details: ImageDetails | null
  loading: boolean
  error: string | null
  onSelectPlatform: (platformDigest: string) => void
  onRequestDelete: (details: ImageDetails) => void
  onCopyText: (text: string, label: string) => void
}

type InspectorTab = 'overview' | 'layers' | 'raw'
type RawView = 'manifest' | 'index' | 'config'

export const ImageInspector: React.FC<ImageInspectorProps> = ({
  details,
  loading,
  error,
  onSelectPlatform,
  onRequestDelete,
  onCopyText,
}) => {
  const [activeTab, setActiveTab] = useState<InspectorTab>('overview')
  const [rawView, setRawView] = useState<RawView>('manifest')
  const [revealedEnvKeys, setRevealedEnvKeys] = useState<Set<string>>(new Set())
  const [showEmptyHistory, setShowEmptyHistory] = useState(false)
  const [copiedId, setCopiedId] = useState<string | null>(null)

  const handleCopy = (text: string, id: string, label: string) => {
    onCopyText(text, label)
    setCopiedId(id)
    setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1600)
  }

  const toggleEnvReveal = (key: string) => {
    setRevealedEnvKeys((prev) => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  }

  if (loading && !details) {
    return (
      <main className="flex flex-1 flex-col bg-gh-bg p-6">
        <div className="space-y-4 max-w-4xl">
          <div className="h-8 w-80 animate-pulse rounded bg-gh-bg-subtle" />
          <div className="h-24 animate-pulse rounded border border-gh-border bg-gh-bg-subtle" />
          <div className="h-56 animate-pulse rounded border border-gh-border bg-gh-bg-subtle" />
        </div>
      </main>
    )
  }

  if (error) {
    return (
      <main className="flex flex-1 items-center justify-center bg-gh-bg p-8">
        <div className="max-w-md rounded-md border border-gh-danger/40 bg-gh-danger-subtle p-4 text-center">
          <AlertCircle className="mx-auto mb-2 h-6 w-6 text-gh-danger" />
          <div className="text-sm font-semibold text-gh-fg">Failed to inspect image</div>
          <p className="mt-1 text-xs text-gh-fg-muted">{error}</p>
        </div>
      </main>
    )
  }

  if (!details) {
    return (
      <main className="flex flex-1 flex-col items-center justify-center bg-gh-bg p-8 text-center">
        <div className="mb-3 rounded-full border border-gh-border bg-gh-bg-subtle p-4">
          <Package className="h-8 w-8 text-gh-fg-muted" />
        </div>
        <h3 className="text-sm font-semibold text-gh-fg">No image selected</h3>
        <p className="mt-1 max-w-sm text-xs text-gh-fg-muted">
          Pick a repository and tag from the left panels to inspect multi-arch platforms, layers,
          Dockerfile history, configuration, and manifest JSON.
        </p>
      </main>
    )
  }

  const deleteBlockedReason =
    details.deleteCapability === 'locked'
      ? 'Deletion is locked in this registry profile settings.'
      : details.deleteCapability === 'unsupported'
        ? 'Deletion is disabled on this registry server (REGISTRY_STORAGE_DELETE_ENABLED=false).'
        : null

  const canDelete = !deleteBlockedReason && Boolean(details.digest)

  const totalLayerSize = details.layers.reduce((sum, l) => sum + l.size, 0) || 1
  const layerColors = [
    'bg-blue-500',
    'bg-indigo-500',
    'bg-emerald-500',
    'bg-amber-500',
    'bg-purple-500',
    'bg-cyan-500',
    'bg-rose-500',
  ]

  const currentRawObject =
    rawView === 'index' && details.rawIndex
      ? details.rawIndex
      : rawView === 'config' && details.rawConfig
        ? details.rawConfig
        : details.rawManifest

  const currentRawJson = JSON.stringify(currentRawObject, null, 2)

  return (
    <main className="flex min-w-0 flex-1 flex-col overflow-hidden bg-gh-bg">
      {/* Top Commit-Header Style Summary */}
      <div className="border-b border-gh-border bg-gh-bg-subtle px-4 pt-3.5 pb-0">
        <div className="flex flex-wrap items-start justify-between gap-2.5">
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex flex-wrap items-center gap-2 min-w-0">
              <h1
                title={`${details.repository}:${details.tag}`}
                className="truncate font-mono text-[15.5px] font-bold text-gh-fg max-w-full"
              >
                {details.repository}
                <span className="text-gh-accent">:{details.tag}</span>
              </h1>
              <span className="shrink-0 whitespace-nowrap rounded-full border border-gh-border bg-gh-bg px-2 py-0.5 text-[11px] font-medium text-gh-fg-muted">
                {details.isMultiArch ? 'Multi-arch' : 'Single-arch'}
              </span>
              {loading && (
                <span className="shrink-0 whitespace-nowrap text-[11px] text-gh-accent animate-pulse">
                  Refreshing...
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1 text-[12px] text-gh-fg-muted">
              <button
                type="button"
                title={details.digest}
                onClick={() => handleCopy(details.digest, 'digest', 'Manifest digest')}
                className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap font-mono hover:text-gh-fg transition-colors"
              >
                <span>{formatShortDigest(details.digest)}</span>
                {copiedId === 'digest' ? (
                  <Check className="h-3 w-3 text-gh-success" />
                ) : (
                  <Copy className="h-3 w-3" />
                )}
              </button>

              <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap">
                <HardDrive className="h-3.5 w-3.5 shrink-0" />
                {formatBytes(details.totalSize)} compressed
              </span>

              <span
                className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap"
                title={formatAbsoluteDate(details.config?.created)}
              >
                <Clock className="h-3.5 w-3.5 shrink-0" />
                {details.config?.created
                  ? formatRelativeTime(details.config.created)
                  : 'Unknown date'}
              </span>

              {details.sharedTags.length > 0 && (
                <span className="inline-flex items-center gap-1 text-gh-attention font-medium break-words">
                  <Link2 className="h-3.5 w-3.5 shrink-0" />
                  <span>Also tagged: {details.sharedTags.join(', ')}</span>
                </span>
              )}
            </div>
          </div>

          {/* Primary Actions */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => handleCopy(details.pullCommand, 'pull', 'docker pull command')}
              className="inline-flex h-7 items-center gap-1.5 whitespace-nowrap rounded border border-gh-border bg-gh-bg px-2.5 text-xs font-medium text-gh-fg hover:bg-gh-bg-hover transition-colors"
            >
              {copiedId === 'pull' ? (
                <Check className="h-3.5 w-3.5 text-gh-success" />
              ) : (
                <Terminal className="h-3.5 w-3.5 text-gh-fg-muted" />
              )}
              {copiedId === 'pull' ? 'Copied pull' : 'Copy docker pull'}
            </button>

            <button
              type="button"
              disabled={!canDelete}
              title={deleteBlockedReason ?? 'Delete this image manifest from the registry'}
              onClick={() => onRequestDelete(details)}
              className={`inline-flex h-7 items-center gap-1.5 whitespace-nowrap rounded px-2.5 text-xs font-medium transition-colors ${
                canDelete
                  ? 'border border-gh-danger/40 bg-gh-danger-subtle text-gh-danger hover:bg-gh-danger hover:text-white'
                  : 'border border-gh-border bg-gh-bg-inset text-gh-fg-subtle cursor-not-allowed'
              }`}
            >
              {details.deleteCapability === 'locked' ? (
                <Lock className="h-3.5 w-3.5" />
              ) : details.deleteCapability === 'unsupported' ? (
                <ShieldOff className="h-3.5 w-3.5" />
              ) : (
                <Trash2 className="h-3.5 w-3.5" />
              )}
              Delete image
            </button>
          </div>
        </div>

        {/* Delete Disabled Callout */}
        {deleteBlockedReason && (
          <div className="mt-3 flex items-center gap-2 rounded border border-gh-attention/30 bg-gh-attention-subtle px-3 py-1.5 text-[11.5px] text-gh-fg">
            <Info className="h-3.5 w-3.5 text-gh-attention shrink-0" />
            <span>{deleteBlockedReason}</span>
          </div>
        )}

        {/* Multi-arch Platform Selector Bar */}
        {details.isMultiArch && details.platforms.length > 0 && (
          <div className="mt-3 flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-[11px] font-semibold uppercase tracking-wide text-gh-fg-muted">
              Platform:
            </span>
            {details.platforms.map((p) => {
              const active = p.digest === details.selectedPlatformDigest
              return (
                <button
                  key={p.digest}
                  type="button"
                  onClick={() => onSelectPlatform(p.digest)}
                  className={`inline-flex h-6 items-center gap-1.5 whitespace-nowrap rounded-md border px-2.5 font-mono text-[11px] transition-colors ${
                    active
                      ? 'border-gh-accent bg-gh-accent-subtle font-semibold text-gh-accent'
                      : 'border-gh-border bg-gh-bg text-gh-fg-muted hover:text-gh-fg hover:bg-gh-bg-hover'
                  }`}
                >
                  <Cpu className="h-3 w-3" />
                  <span>{formatPlatform(p.os, p.architecture, p.variant)}</span>
                  {p.size > 0 && (
                    <span className="text-[10px] opacity-75">{formatBytes(p.size)}</span>
                  )}
                </button>
              )
            })}
          </div>
        )}

        {/* GitHub Primer Underline Tabs */}
        <div className="mt-3 flex items-center gap-1 -mb-px overflow-x-auto">
          {(
            [
              { id: 'overview', label: 'Overview', icon: Package },
              {
                id: 'layers',
                label: `Layers (${details.layers.length})`,
                icon: Layers,
              },
              { id: 'raw', label: 'Manifest & JSON', icon: Code2 },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon
            const active = activeTab === tab.id
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap border-b-2 px-3 py-2 text-[12px] font-medium transition-colors ${
                  active
                    ? 'border-gh-accent text-gh-fg font-semibold'
                    : 'border-transparent text-gh-fg-muted hover:text-gh-fg hover:border-gh-border'
                }`}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" />
                {tab.label}
              </button>
            )
          })}
        </div>
      </div>

      {/* Tab Body */}
      <div className="flex-1 overflow-y-auto p-4">
        {activeTab === 'overview' && (
          <div className="space-y-4 max-w-4xl">
            {/* Pull Command Card */}
            <div className="rounded-md border border-gh-border bg-gh-bg-subtle p-3">
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-gh-fg-muted">
                  Pull Command
                </span>
                <button
                  type="button"
                  onClick={() => handleCopy(details.pullCommand, 'pull-box', 'docker pull command')}
                  className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap text-[11px] text-gh-accent hover:underline"
                >
                  {copiedId === 'pull-box' ? (
                    <>
                      <Check className="h-3 w-3" /> Copied
                    </>
                  ) : (
                    <>
                      <Copy className="h-3 w-3" /> Copy
                    </>
                  )}
                </button>
              </div>
              <div className="rounded border border-gh-border bg-gh-bg px-3 py-2 font-mono text-[12px] text-gh-fg select-text overflow-x-auto whitespace-nowrap">
                {details.pullCommand}
              </div>
            </div>

            {/* Runtime Config Grid */}
            <div className="rounded-md border border-gh-border overflow-hidden">
              <div className="border-b border-gh-border bg-gh-bg-subtle px-3.5 py-2 text-[12px] font-semibold text-gh-fg">
                Image Metadata & Runtime Config
              </div>
              <div className="divide-y divide-gh-border-muted bg-gh-bg">
                {[
                  {
                    label: 'Architecture',
                    value: formatPlatform(
                      details.config?.os,
                      details.config?.architecture,
                      details.config?.variant
                    ),
                    mono: true,
                  },
                  {
                    label: 'Media Type',
                    value: details.selectedManifestMediaType || details.mediaType,
                    mono: true,
                  },
                  {
                    label: 'Created',
                    value: details.config?.created
                      ? `${formatAbsoluteDate(details.config.created)} (${formatRelativeTime(details.config.created)})`
                      : '—',
                  },
                  {
                    label: 'Entrypoint',
                    value: details.config?.entrypoint?.length
                      ? JSON.stringify(details.config.entrypoint)
                      : '—',
                    mono: true,
                  },
                  {
                    label: 'Command (CMD)',
                    value: details.config?.cmd?.length ? JSON.stringify(details.config.cmd) : '—',
                    mono: true,
                  },
                  {
                    label: 'Working Directory',
                    value: details.config?.workingDir || '/',
                    mono: true,
                  },
                  {
                    label: 'User',
                    value: details.config?.user || 'root (default)',
                    mono: true,
                  },
                  {
                    label: 'Exposed Ports',
                    value: details.config?.exposedPorts.length
                      ? details.config.exposedPorts.join(', ')
                      : 'None',
                    mono: true,
                  },
                  {
                    label: 'Volumes',
                    value: details.config?.volumes.length
                      ? details.config.volumes.join(', ')
                      : 'None',
                    mono: true,
                  },
                  ...(details.config?.author
                    ? [{ label: 'Author', value: details.config.author, mono: false }]
                    : []),
                ].map((row) => (
                  <div
                    key={row.label}
                    className="grid grid-cols-[minmax(105px,34%)_minmax(0,1fr)] gap-3 px-3.5 py-2 text-[12px]"
                  >
                    <div className="min-w-0 font-medium text-gh-fg-muted break-words">{row.label}</div>
                    <div
                      className={`min-w-0 break-all select-text text-gh-fg ${row.mono ? 'font-mono' : ''}`}
                    >
                      {row.value}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Environment Variables */}
            <div className="rounded-md border border-gh-border overflow-hidden">
              <div className="flex items-center justify-between border-b border-gh-border bg-gh-bg-subtle px-3.5 py-2">
                <span className="text-[12px] font-semibold text-gh-fg">
                  Environment Variables ({details.config?.env.length ?? 0})
                </span>
              </div>
              {details.config && details.config.env.length > 0 ? (
                <div className="divide-y divide-gh-border-muted bg-gh-bg">
                  {details.config.env.map((envItem, idx) => {
                    const sensitive = isSensitiveEnvKey(envItem.key)
                    const revealed = revealedEnvKeys.has(envItem.key)
                    return (
                      <div
                        key={`${envItem.key}-${idx}`}
                        className="grid grid-cols-[minmax(100px,36%)_minmax(0,1fr)_auto] items-center gap-3 px-3.5 py-2 font-mono text-[12px]"
                      >
                        <div className="min-w-0 break-all font-semibold text-gh-fg select-text">
                          {envItem.key}
                        </div>
                        <div className="min-w-0 break-all text-gh-fg-muted select-text">
                          {sensitive && !revealed ? '••••••••••••••••' : envItem.value}
                        </div>
                        {sensitive && (
                          <button
                            type="button"
                            onClick={() => toggleEnvReveal(envItem.key)}
                            className="shrink-0 rounded p-1 text-gh-fg-muted hover:bg-gh-bg-hover hover:text-gh-fg"
                            title={revealed ? 'Hide value' : 'Reveal value'}
                          >
                            {revealed ? (
                              <EyeOff className="h-3.5 w-3.5" />
                            ) : (
                              <Eye className="h-3.5 w-3.5" />
                            )}
                          </button>
                        )}
                      </div>
                    )
                  })}
                </div>
              ) : (
                <div className="px-3.5 py-4 text-[12px] text-gh-fg-muted">
                  No environment variables defined in image config.
                </div>
              )}
            </div>

            {/* OCI / Docker Labels */}
            <div className="rounded-md border border-gh-border overflow-hidden">
              <div className="border-b border-gh-border bg-gh-bg-subtle px-3.5 py-2 text-[12px] font-semibold text-gh-fg">
                Labels ({Object.keys(details.config?.labels ?? {}).length})
              </div>
              {details.config && Object.keys(details.config.labels).length > 0 ? (
                <div className="divide-y divide-gh-border-muted bg-gh-bg">
                  {Object.entries(details.config.labels).map(([k, v]) => (
                    <div
                      key={k}
                      className="grid grid-cols-[minmax(110px,38%)_minmax(0,1fr)] gap-3 px-3.5 py-2 text-[12px]"
                    >
                      <div className="min-w-0 break-all font-mono font-medium text-gh-fg-muted select-text">
                        {k}
                      </div>
                      <div className="min-w-0 break-all font-mono text-gh-fg select-text">{v}</div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="px-3.5 py-4 text-[12px] text-gh-fg-muted">
                  No labels attached to this image.
                </div>
              )}
            </div>
          </div>
        )}

        {activeTab === 'layers' && (
          <div className="space-y-4 max-w-4xl">
            {/* Layer Size Distribution Bar */}
            <div className="rounded-md border border-gh-border bg-gh-bg-subtle p-3.5">
              <div className="mb-2 flex items-center justify-between text-xs">
                <span className="font-semibold text-gh-fg">
                  Layer Breakdown ({details.layers.length} layers · {formatBytes(details.totalSize)})
                </span>
                <span className="text-gh-fg-muted">Compressed blob sizes</span>
              </div>
              <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-gh-bg-inset">
                {details.layers.map((layer, idx) => {
                  const pct = Math.max((layer.size / totalLayerSize) * 100, 1.5)
                  return (
                    <div
                      key={layer.digest + idx}
                      style={{ width: `${pct}%` }}
                      title={`Layer #${idx + 1}: ${formatBytes(layer.size)} (${((layer.size / totalLayerSize) * 100).toFixed(1)}%)`}
                      className={`${layerColors[idx % layerColors.length]} border-r border-gh-bg last:border-r-0`}
                    />
                  )
                })}
              </div>
            </div>

            {/* Layers List */}
            <div className="rounded-md border border-gh-border overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gh-border bg-gh-bg-subtle px-3.5 py-2">
                <span className="text-[12px] font-semibold text-gh-fg">Filesystem Layers</span>
                {details.config && details.config.history.some((h) => h.emptyLayer) && (
                  <label className="flex shrink-0 items-center gap-1.5 whitespace-nowrap text-[11px] text-gh-fg-muted cursor-pointer">
                    <input
                      type="checkbox"
                      checked={showEmptyHistory}
                      onChange={(e) => setShowEmptyHistory(e.target.checked)}
                      className="rounded border-gh-border accent-gh-accent"
                    />
                    Show metadata steps
                  </label>
                )}
              </div>

              <div className="divide-y divide-gh-border-muted bg-gh-bg">
                {details.layers.map((layer, idx) => {
                  const pct = (layer.size / totalLayerSize) * 100
                  return (
                    <div key={layer.digest + idx} className="p-3 space-y-2 hover:bg-gh-bg-hover/40">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className={`h-2.5 w-2.5 shrink-0 rounded-full ${
                              layerColors[idx % layerColors.length]
                            }`}
                          />
                          <span className="shrink-0 whitespace-nowrap text-[12px] font-semibold text-gh-fg">
                            Layer #{idx + 1}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              handleCopy(layer.digest, `layer-${idx}`, `Layer #${idx + 1} digest`)
                            }
                            className="inline-flex min-w-0 items-center gap-1 font-mono text-[11px] text-gh-fg-muted hover:text-gh-fg"
                          >
                            <span className="truncate">{formatShortDigest(layer.digest)}</span>
                            {copiedId === `layer-${idx}` ? (
                              <Check className="h-3 w-3 shrink-0 text-gh-success" />
                            ) : (
                              <Copy className="h-3 w-3 shrink-0" />
                            )}
                          </button>
                        </div>

                        <div className="flex items-center gap-2.5 shrink-0 whitespace-nowrap text-[12px]">
                          <span className="font-mono text-[11px] text-gh-fg-muted">
                            {pct.toFixed(1)}%
                          </span>
                          <span className="min-w-[60px] text-right font-semibold text-gh-fg">
                            {formatBytes(layer.size)}
                          </span>
                        </div>
                      </div>

                      {layer.createdBy && (
                        <div className="rounded border border-gh-border bg-gh-bg-subtle px-2.5 py-1.5 font-mono text-[11.5px] text-gh-fg select-text whitespace-pre-wrap break-words">
                          {layer.createdBy}
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
            </div>

            {/* Optional Metadata History */}
            {showEmptyHistory && details.config && (
              <div className="rounded-md border border-gh-border overflow-hidden">
                <div className="border-b border-gh-border bg-gh-bg-subtle px-3.5 py-2 text-xs font-semibold text-gh-fg">
                  Full Dockerfile Build History ({details.config.history.length} steps)
                </div>
                <div className="divide-y divide-gh-border-muted bg-gh-bg font-mono text-[11.5px]">
                  {details.config.history.map((h, i) => (
                    <div key={i} className="flex items-start gap-3 px-3.5 py-2">
                      <span className="w-6 shrink-0 text-right text-gh-fg-subtle">{i + 1}</span>
                      <span
                        className={`shrink-0 rounded px-1.5 py-0.2 text-[10px] ${
                          h.emptyLayer
                            ? 'bg-gh-bg-subtle text-gh-fg-muted border border-gh-border'
                            : 'bg-gh-accent-subtle text-gh-accent'
                        }`}
                      >
                        {h.emptyLayer ? 'META' : 'LAYER'}
                      </span>
                      <span className="break-all text-gh-fg select-text">{h.createdBy || '—'}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {activeTab === 'raw' && (
          <div className="space-y-3 max-w-4xl">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex h-7 items-center rounded-md border border-gh-border bg-gh-bg-subtle p-0.5 max-w-full overflow-x-auto">
                <button
                  type="button"
                  onClick={() => setRawView('manifest')}
                  className={`inline-flex h-full shrink-0 items-center whitespace-nowrap rounded px-2.5 text-[11.5px] font-medium ${
                    rawView === 'manifest'
                      ? 'bg-gh-bg text-gh-fg shadow-sm'
                      : 'text-gh-fg-muted hover:text-gh-fg'
                  }`}
                >
                  Manifest JSON
                </button>
                {details.rawIndex !== undefined && (
                  <button
                    type="button"
                    onClick={() => setRawView('index')}
                    className={`inline-flex h-full shrink-0 items-center whitespace-nowrap rounded px-2.5 text-[11.5px] font-medium ${
                      rawView === 'index'
                        ? 'bg-gh-bg text-gh-fg shadow-sm'
                        : 'text-gh-fg-muted hover:text-gh-fg'
                    }`}
                  >
                    Multi-Arch Index
                  </button>
                )}
                {details.rawConfig !== undefined && (
                  <button
                    type="button"
                    onClick={() => setRawView('config')}
                    className={`inline-flex h-full shrink-0 items-center whitespace-nowrap rounded px-2.5 text-[11.5px] font-medium ${
                      rawView === 'config'
                        ? 'bg-gh-bg text-gh-fg shadow-sm'
                        : 'text-gh-fg-muted hover:text-gh-fg'
                    }`}
                  >
                    Image Config
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={() => handleCopy(currentRawJson, 'raw-json', 'JSON payload')}
                className="inline-flex h-7 shrink-0 items-center gap-1.5 whitespace-nowrap rounded border border-gh-border bg-gh-bg-subtle px-2.5 text-[11.5px] font-medium text-gh-fg hover:bg-gh-bg-hover"
              >
                {copiedId === 'raw-json' ? (
                  <Check className="h-3.5 w-3.5 text-gh-success" />
                ) : (
                  <Copy className="h-3.5 w-3.5 text-gh-fg-muted" />
                )}
                Copy JSON
              </button>
            </div>

            <pre className="overflow-x-auto rounded-md border border-gh-border bg-gh-bg-inset p-3.5 font-mono text-[11.5px] leading-relaxed text-gh-fg select-text">
              {currentRawJson}
            </pre>
          </div>
        )}
      </div>
    </main>
  )
}
