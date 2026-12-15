import React, { useEffect, useMemo, useRef, useState } from 'react'
import {
  Box,
  Check,
  ChevronDown,
  Globe,
  KeyRound,
  Lock,
  Moon,
  Plus,
  RefreshCw,
  Search,
  Server,
  Settings,
  ShieldAlert,
  ShieldCheck,
  ShieldOff,
  Sun,
  Trash2,
} from 'lucide-react'
import { DeleteCapability, RegistryConfig, RepositoryInfo } from '@shared/types'
import { formatHostFromUrl, formatRelativeTime } from '@shared/format'

interface TopToolbarProps {
  isMac: boolean
  registries: RegistryConfig[]
  activeRegistry: RegistryConfig | null
  repositories: RepositoryInfo[]
  activeRepository: string | null
  isRefreshing: boolean
  lastSyncedAt: string | null
  deleteCapability: DeleteCapability
  theme: 'dark' | 'light'
  onSelectRegistry: (id: string) => void
  onAddRegistry: () => void
  onEditRegistry: (registry: RegistryConfig) => void
  onDeleteRegistry: (registry: RegistryConfig) => void
  onSelectRepository: (repo: string) => void
  onRefresh: () => void
  onToggleTheme: () => void
}

export const TopToolbar: React.FC<TopToolbarProps> = ({
  isMac,
  registries,
  activeRegistry,
  repositories,
  activeRepository,
  isRefreshing,
  lastSyncedAt,
  deleteCapability,
  theme,
  onSelectRegistry,
  onAddRegistry,
  onEditRegistry,
  onDeleteRegistry,
  onSelectRepository,
  onRefresh,
  onToggleTheme,
}) => {
  const [openMenu, setOpenMenu] = useState<'registry' | 'repo' | null>(null)
  const [registryFilter, setRegistryFilter] = useState('')
  const [repoFilter, setRepoFilter] = useState('')
  const containerRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const onPointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpenMenu(null)
      }
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenMenu(null)
    }
    document.addEventListener('mousedown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('mousedown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [])

  const filteredRegistries = useMemo(() => {
    const q = registryFilter.trim().toLowerCase()
    if (!q) return registries
    return registries.filter(
      (r) => r.name.toLowerCase().includes(q) || r.url.toLowerCase().includes(q)
    )
  }, [registries, registryFilter])

  const liveRegistries = filteredRegistries.filter((r) => r.kind === 'live')
  const demoRegistries = filteredRegistries.filter((r) => r.kind === 'demo')

  const filteredRepos = useMemo(() => {
    const q = repoFilter.trim().toLowerCase()
    if (!q) return repositories
    return repositories.filter((r) => r.name.toLowerCase().includes(q))
  }, [repositories, repoFilter])

  const renderAuthIcon = (r: RegistryConfig) => {
    if (r.authType === 'basic') return <Lock className="h-3.5 w-3.5 text-gh-fg-muted shrink-0" />
    if (r.authType === 'bearer') return <KeyRound className="h-3.5 w-3.5 text-gh-fg-muted shrink-0" />
    return <Globe className="h-3.5 w-3.5 text-gh-fg-muted shrink-0" />
  }

  const renderDeleteBadge = () => {
    if (!activeRegistry) return null
    if (deleteCapability === 'supported') {
      return (
        <span
          title="Image deletion is enabled for this registry"
          className="inline-flex h-7 shrink-0 items-center gap-1 whitespace-nowrap rounded px-2 text-[11px] font-medium bg-emerald-500/15 text-emerald-300 border border-emerald-500/30"
        >
          <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
          <span>Deletes on</span>
        </span>
      )
    }
    if (deleteCapability === 'unsupported') {
      return (
        <span
          title="Registry server rejected DELETE (REGISTRY_STORAGE_DELETE_ENABLED=false)"
          className="inline-flex h-7 shrink-0 items-center gap-1 whitespace-nowrap rounded px-2 text-[11px] font-medium bg-amber-500/15 text-amber-300 border border-amber-500/30"
        >
          <ShieldOff className="h-3.5 w-3.5 shrink-0" />
          <span>Read-only</span>
        </span>
      )
    }
    if (deleteCapability === 'locked') {
      return (
        <span
          title="Deletion is locked in this registry's local profile settings"
          className="inline-flex h-7 shrink-0 items-center gap-1 whitespace-nowrap rounded px-2 text-[11px] font-medium bg-slate-500/20 text-slate-300 border border-slate-500/30"
        >
          <Lock className="h-3.5 w-3.5 shrink-0" />
          <span>Locked</span>
        </span>
      )
    }
    return (
      <span
        title="Delete support will be verified against the registry when requested"
        className="inline-flex h-7 shrink-0 items-center gap-1 whitespace-nowrap rounded px-2 text-[11px] font-medium bg-white/10 text-slate-300 border border-white/10"
      >
        <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
        <span>Delete: auto</span>
      </span>
    )
  }

  return (
    <header
      ref={containerRef}
      className="app-drag relative z-30 flex h-[52px] shrink-0 items-stretch bg-gh-toolbar text-white border-b border-gh-toolbar-border"
    >
      {/* macOS native traffic light safe area (seamless, no divider next to buttons) */}
      {isMac && <div className="w-[78px] shrink-0" />}

      {/* 1. Current Registry Dropdown (GitHub Desktop primary slot) */}
      <div className="app-no-drag relative flex min-w-[115px] max-w-[240px] flex-1 items-stretch border-r border-gh-toolbar-border">
        <button
          type="button"
          onClick={() => {
            setOpenMenu(openMenu === 'registry' ? null : 'registry')
            setRegistryFilter('')
          }}
          className={`flex min-w-0 w-full items-center gap-2 px-2.5 text-left transition-colors ${
            openMenu === 'registry' ? 'bg-gh-toolbar-active' : 'hover:bg-gh-toolbar-hover'
          }`}
        >
          <Server className="h-4 w-4 text-slate-300 shrink-0" />
          <div className="min-w-0 flex-1 leading-tight">
            <div className="truncate text-[10.5px] text-slate-400">Current registry</div>
            <div className="truncate text-[12.5px] font-semibold text-white">
              {activeRegistry ? activeRegistry.name : 'Select a registry'}
            </div>
          </div>
          <ChevronDown
            className={`h-3.5 w-3.5 text-slate-400 shrink-0 transition-transform ${
              openMenu === 'registry' ? 'rotate-180' : ''
            }`}
          />
        </button>

        {openMenu === 'registry' && (
          <div className="absolute left-0 top-full z-50 w-[360px] rounded-b-md border border-gh-border bg-gh-bg text-gh-fg shadow-2xl">
            <div className="flex items-center gap-2 border-b border-gh-border p-2.5 bg-gh-bg-subtle">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-gh-fg-muted" />
                <input
                  type="text"
                  autoFocus
                  value={registryFilter}
                  onChange={(e) => setRegistryFilter(e.target.value)}
                  placeholder="Filter registries..."
                  className="h-7 w-full rounded border border-gh-border bg-gh-bg pl-8 pr-2 text-xs text-gh-fg placeholder:text-gh-fg-subtle focus:border-gh-accent focus:outline-none"
                />
              </div>
              <button
                type="button"
                onClick={() => {
                  setOpenMenu(null)
                  onAddRegistry()
                }}
                className="inline-flex h-7 shrink-0 items-center gap-1 whitespace-nowrap rounded bg-gh-accent px-2.5 text-xs font-medium text-white hover:bg-gh-accent-hover transition-colors"
              >
                <Plus className="h-3.5 w-3.5" />
                Add
              </button>
            </div>

            <div className="max-h-[min(360px,calc(100vh-148px))] overflow-y-auto py-1">
              {liveRegistries.length > 0 && (
                <div>
                  <div className="px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wide text-gh-fg-muted">
                    Registries ({liveRegistries.length})
                  </div>
                  {liveRegistries.map((reg) => {
                    const isActive = reg.id === activeRegistry?.id
                    return (
                      <div
                        key={reg.id}
                        className={`group flex items-center gap-2 px-3 py-2 cursor-pointer transition-colors ${
                          isActive ? 'bg-gh-bg-selected' : 'hover:bg-gh-bg-hover'
                        }`}
                        onClick={() => {
                          onSelectRegistry(reg.id)
                          setOpenMenu(null)
                        }}
                      >
                        <div className="w-4 shrink-0 flex items-center justify-center">
                          {isActive ? (
                            <Check className="h-3.5 w-3.5 text-gh-accent" />
                          ) : (
                            renderAuthIcon(reg)
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex min-w-0 items-center gap-1.5">
                            <span className="min-w-0 truncate font-medium text-gh-fg">{reg.name}</span>
                            {reg.deletePolicy === 'disabled' && (
                              <span className="shrink-0 whitespace-nowrap rounded bg-gh-bg-inset px-1.5 py-0.5 text-[10px] font-medium text-gh-fg-muted border border-gh-border">
                                Locked
                              </span>
                            )}
                          </div>
                          <div className="truncate text-[11px] font-mono text-gh-fg-muted">
                            {formatHostFromUrl(reg.url)}
                            {reg.username ? ` · ${reg.username}` : ''}
                          </div>
                        </div>
                        <div className="flex shrink-0 items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity">
                          <button
                            type="button"
                            title="Edit registry & credentials"
                            onClick={(e) => {
                              e.stopPropagation()
                              setOpenMenu(null)
                              onEditRegistry(reg)
                            }}
                            className="rounded p-1 text-gh-fg-muted hover:bg-gh-bg-inset hover:text-gh-fg"
                          >
                            <Settings className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            title="Remove registry"
                            onClick={(e) => {
                              e.stopPropagation()
                              setOpenMenu(null)
                              onDeleteRegistry(reg)
                            }}
                            className="rounded p-1 text-gh-fg-muted hover:bg-gh-danger-subtle hover:text-gh-danger"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}

              {demoRegistries.length > 0 && (
                <div className={liveRegistries.length > 0 ? 'mt-1 border-t border-gh-border pt-1' : ''}>
                  <div className="px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wide text-gh-fg-muted">
                    Built-in Demo Registries
                  </div>
                  {demoRegistries.map((reg) => {
                    const isActive = reg.id === activeRegistry?.id
                    return (
                      <div
                        key={reg.id}
                        className={`group flex items-center gap-2 px-3 py-2 cursor-pointer transition-colors ${
                          isActive ? 'bg-gh-bg-selected' : 'hover:bg-gh-bg-hover'
                        }`}
                        onClick={() => {
                          onSelectRegistry(reg.id)
                          setOpenMenu(null)
                        }}
                      >
                        <div className="w-4 shrink-0 flex items-center justify-center">
                          {isActive ? (
                            <Check className="h-3.5 w-3.5 text-gh-accent" />
                          ) : (
                            <Server className="h-3.5 w-3.5 text-gh-fg-muted" />
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex min-w-0 items-center gap-1.5">
                            <span className="min-w-0 truncate font-medium text-gh-fg">{reg.name}</span>
                            <span
                              className={`shrink-0 whitespace-nowrap rounded px-1.5 py-0.5 text-[10px] font-medium ${
                                reg.demoDeleteEnabled === false
                                  ? 'bg-gh-attention-subtle text-gh-attention'
                                  : 'bg-gh-success-subtle text-gh-success'
                              }`}
                            >
                              {reg.demoDeleteEnabled === false ? 'Read-only' : 'Deletable'}
                            </span>
                          </div>
                          <div className="truncate text-[11px] font-mono text-gh-fg-muted">
                            {formatHostFromUrl(reg.url)}
                            {reg.username ? ` · ${reg.username}` : ''}
                          </div>
                        </div>
                        <div className="flex shrink-0 items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity">
                          <button
                            type="button"
                            title="Edit settings"
                            onClick={(e) => {
                              e.stopPropagation()
                              setOpenMenu(null)
                              onEditRegistry(reg)
                            }}
                            className="rounded p-1 text-gh-fg-muted hover:bg-gh-bg-inset hover:text-gh-fg"
                          >
                            <Settings className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            title="Remove registry"
                            onClick={(e) => {
                              e.stopPropagation()
                              setOpenMenu(null)
                              onDeleteRegistry(reg)
                            }}
                            className="rounded p-1 text-gh-fg-muted hover:bg-gh-danger-subtle hover:text-gh-danger"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}

              {filteredRegistries.length === 0 && (
                <div className="px-4 py-6 text-center text-xs text-gh-fg-muted">
                  No registries match &ldquo;{registryFilter}&rdquo;
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* 2. Current Repository Dropdown (GitHub Desktop middle slot) */}
      <div className="app-no-drag relative flex min-w-[115px] max-w-[235px] flex-1 items-stretch border-r border-gh-toolbar-border">
        <button
          type="button"
          disabled={!activeRegistry}
          onClick={() => {
            setOpenMenu(openMenu === 'repo' ? null : 'repo')
            setRepoFilter('')
          }}
          className={`flex min-w-0 w-full items-center gap-2 px-2.5 text-left transition-colors disabled:opacity-50 ${
            openMenu === 'repo' ? 'bg-gh-toolbar-active' : 'hover:bg-gh-toolbar-hover'
          }`}
        >
          <Box className="h-4 w-4 text-slate-300 shrink-0" />
          <div className="min-w-0 flex-1 leading-tight">
            <div className="truncate text-[10.5px] text-slate-400">Current repository</div>
            <div className="truncate text-[12.5px] font-semibold text-white">
              {activeRepository ?? (repositories.length > 0 ? 'Select repository' : 'No repositories')}
            </div>
          </div>
          <ChevronDown
            className={`h-3.5 w-3.5 text-slate-400 shrink-0 transition-transform ${
              openMenu === 'repo' ? 'rotate-180' : ''
            }`}
          />
        </button>

        {openMenu === 'repo' && (
          <div className="absolute left-0 top-full z-50 w-[320px] rounded-b-md border border-gh-border bg-gh-bg text-gh-fg shadow-2xl">
            <div className="border-b border-gh-border p-2.5 bg-gh-bg-subtle">
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-gh-fg-muted" />
                <input
                  type="text"
                  autoFocus
                  value={repoFilter}
                  onChange={(e) => setRepoFilter(e.target.value)}
                  placeholder="Jump to repository..."
                  className="w-full rounded border border-gh-border bg-gh-bg py-1 pl-8 pr-2 text-xs text-gh-fg placeholder:text-gh-fg-subtle focus:border-gh-accent focus:outline-none"
                />
              </div>
            </div>
            <div className="max-h-[min(320px,calc(100vh-148px))] overflow-y-auto py-1">
              {filteredRepos.map((repo) => {
                const isSelected = repo.name === activeRepository
                return (
                  <button
                    key={repo.name}
                    type="button"
                    onClick={() => {
                      onSelectRepository(repo.name)
                      setOpenMenu(null)
                    }}
                    className={`flex w-full items-center gap-2 px-3 py-1.5 text-left text-xs transition-colors ${
                      isSelected ? 'bg-gh-bg-selected font-medium text-gh-fg' : 'hover:bg-gh-bg-hover text-gh-fg'
                    }`}
                  >
                    <div className="w-4 shrink-0">
                      {isSelected && <Check className="h-3.5 w-3.5 text-gh-accent" />}
                    </div>
                    <span className="truncate font-mono">{repo.name}</span>
                  </button>
                )
              })}
              {filteredRepos.length === 0 && (
                <div className="px-4 py-5 text-center text-xs text-gh-fg-muted">
                  No repositories found
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* 3. Refresh Catalog Button (GitHub Desktop "Fetch origin" slot) */}
      <div className="app-no-drag flex shrink-0 items-stretch border-r border-gh-toolbar-border">
        <button
          type="button"
          disabled={!activeRegistry || isRefreshing}
          onClick={onRefresh}
          className="flex min-w-[148px] items-center gap-2.5 px-3.5 text-left whitespace-nowrap transition-colors hover:bg-gh-toolbar-hover disabled:opacity-50"
        >
          <RefreshCw
            className={`h-4 w-4 text-slate-300 shrink-0 ${isRefreshing ? 'animate-spin text-blue-400' : ''}`}
          />
          <div className="leading-tight whitespace-nowrap">
            <div className="text-[10.5px] text-slate-400">
              {lastSyncedAt ? `Synced ${formatRelativeTime(lastSyncedAt)}` : 'Not synced yet'}
            </div>
            <div className="text-[12.5px] font-semibold text-white">
              {isRefreshing ? 'Fetching repo...' : 'Fetch repo'}
            </div>
          </div>
        </button>
      </div>

      {/* Draggable Spacer */}
      <div className="min-w-[8px] flex-1" />

      {/* Right-hand Status & Utility Actions */}
      <div className="app-no-drag flex shrink-0 items-center gap-1.5 px-2.5">
        <button
          type="button"
          title="Add registry domain"
          onClick={onAddRegistry}
          className="inline-flex h-7 shrink-0 items-center gap-1 whitespace-nowrap rounded border border-white/15 bg-white/5 px-2 text-[11.5px] font-medium text-white hover:bg-white/15 transition-colors"
        >
          <Plus className="h-3.5 w-3.5 shrink-0" />
          <span>Add Registry</span>
        </button>

        {renderDeleteBadge()}

        {activeRegistry && (
          <button
            type="button"
            title="Edit current registry settings & credentials"
            onClick={() => onEditRegistry(activeRegistry)}
            className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded border border-transparent text-slate-300 hover:border-white/10 hover:bg-gh-toolbar-hover hover:text-white transition-colors"
          >
            <Settings className="h-4 w-4" />
          </button>
        )}

        <button
          type="button"
          title={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
          onClick={onToggleTheme}
          className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded border border-transparent text-slate-300 hover:border-white/10 hover:bg-gh-toolbar-hover hover:text-white transition-colors"
        >
          {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
        </button>
      </div>
    </header>
  )
}
