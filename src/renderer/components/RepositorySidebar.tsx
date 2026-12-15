import React, { useEffect, useMemo, useState } from 'react'
import {
  Box,
  ChevronDown,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  Folder,
  FolderOpen,
  Info,
  Loader2,
  Pin,
  PinOff,
  Plus,
  Search,
  X,
} from 'lucide-react'
import { RepositoryInfo } from '@shared/types'

interface RepositorySidebarProps {
  registryId: string | null
  width: number
  repositories: RepositoryInfo[]
  activeRepository: string | null
  loading: boolean
  loadingMore?: boolean
  hasMore?: boolean
  catalogWarning?: string
  isDemoRegistry: boolean
  onSelectRepository: (name: string) => void
  onLoadMore?: () => void
  onPinRepository: (name: string) => Promise<void>
  onUnpinRepository: (name: string) => Promise<void>
}

export const RepositorySidebar: React.FC<RepositorySidebarProps> = ({
  registryId,
  width,
  repositories,
  activeRepository,
  loading,
  loadingMore,
  hasMore,
  catalogWarning,
  isDemoRegistry,
  onSelectRepository,
  onLoadMore,
  onPinRepository,
  onUnpinRepository,
}) => {
  const [filter, setFilter] = useState('')
  const [addingRepo, setAddingRepo] = useState(false)
  const [newRepoName, setNewRepoName] = useState('')
  const [pinError, setPinError] = useState<string | null>(null)
  // Default: all namespace groups collapsed
  const [expandedNamespaces, setExpandedNamespaces] = useState<Set<string>>(() => new Set())

  // Reset collapsed state & search when switching registry domains
  useEffect(() => {
    setExpandedNamespaces(new Set())
    setFilter('')
    setAddingRepo(false)
    setPinError(null)
  }, [registryId])

  const filtered = useMemo(() => {
    const q = filter.trim().toLowerCase()
    if (!q) return repositories
    return repositories.filter((r) => r.name.toLowerCase().includes(q))
  }, [repositories, filter])

  const grouped = useMemo(() => {
    const map = new Map<string, RepositoryInfo[]>()
    for (const repo of filtered) {
      const list = map.get(repo.namespace) ?? []
      list.push(repo)
      map.set(repo.namespace, list)
    }
    return Array.from(map.entries()).sort(([a], [b]) => {
      if (a === '_root') return 1
      if (b === '_root') return -1
      return a.localeCompare(b)
    })
  }, [filtered])

  const isFiltering = filter.trim().length > 0
  const allExpanded =
    grouped.length > 0 && grouped.every(([ns]) => expandedNamespaces.has(ns))

  const toggleNamespace = (namespace: string) => {
    setExpandedNamespaces((prev) => {
      const next = new Set(prev)
      if (next.has(namespace)) next.delete(namespace)
      else next.add(namespace)
      return next
    })
  }

  const toggleExpandAll = () => {
    if (allExpanded) {
      setExpandedNamespaces(new Set())
    } else {
      setExpandedNamespaces(new Set(grouped.map(([ns]) => ns)))
    }
  }

  const handlePinSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    const clean = newRepoName.trim()
    if (!clean) return
    setPinError(null)
    try {
      await onPinRepository(clean)
      const ns = clean.includes('/') ? clean.slice(0, clean.lastIndexOf('/')) : '_root'
      setExpandedNamespaces((prev) => new Set(prev).add(ns))
      setNewRepoName('')
      setAddingRepo(false)
      onSelectRepository(clean)
    } catch (err) {
      setPinError(err instanceof Error ? err.message : String(err))
    }
  }

  return (
    <aside
      style={{ width }}
      className="flex shrink-0 flex-col bg-gh-bg-subtle overflow-hidden"
    >
      {/* Header */}
      <div className="flex h-9 shrink-0 items-center justify-between gap-1.5 border-b border-gh-border px-2.5">
        <div className="flex min-w-0 items-center gap-1.5">
          <span className="truncate text-[12px] font-semibold text-gh-fg">Repositories</span>
          <span className="inline-flex h-5 shrink-0 items-center rounded-full bg-gh-bg-inset px-1.5 text-[10.5px] font-medium text-gh-fg-muted border border-gh-border">
            {repositories.length}
          </span>
        </div>
        <div className="flex shrink-0 items-center gap-0.5">
          {grouped.length > 0 && (
            <button
              type="button"
              title={allExpanded ? 'Collapse all groups' : 'Expand all groups'}
              onClick={toggleExpandAll}
              className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded text-gh-fg-muted hover:bg-gh-bg-hover hover:text-gh-fg transition-colors"
            >
              {allExpanded ? (
                <ChevronsDownUp className="h-3.5 w-3.5" />
              ) : (
                <ChevronsUpDown className="h-3.5 w-3.5" />
              )}
            </button>
          )}
          {!isDemoRegistry && (
            <button
              type="button"
              title="Pin / add repository manually"
              onClick={() => {
                setAddingRepo((v) => !v)
                setPinError(null)
              }}
              className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded text-gh-fg-muted hover:bg-gh-bg-hover hover:text-gh-fg transition-colors"
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Filter & Inline Add */}
      <div className="space-y-2 border-b border-gh-border p-2">
        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-gh-fg-muted" />
          <input
            type="text"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder="Filter repositories..."
            className="h-7 w-full rounded border border-gh-border bg-gh-bg pl-8 pr-7 text-[12px] text-gh-fg placeholder:text-gh-fg-subtle focus:border-gh-accent focus:outline-none"
          />
          {filter && (
            <button
              type="button"
              onClick={() => setFilter('')}
              className="absolute right-2 top-1/2 -translate-y-1/2 text-gh-fg-muted hover:text-gh-fg"
            >
              <X className="h-3 w-3" />
            </button>
          )}
        </div>

        {addingRepo && (
          <form onSubmit={handlePinSubmit} className="space-y-1.5 rounded border border-gh-border bg-gh-bg p-2">
            <input
              type="text"
              autoFocus
              value={newRepoName}
              onChange={(e) => setNewRepoName(e.target.value)}
              placeholder="e.g. library/nginx"
              className="h-7 w-full rounded border border-gh-border bg-gh-bg-subtle px-2 font-mono text-[12px] text-gh-fg placeholder:text-gh-fg-subtle focus:border-gh-accent focus:outline-none"
            />
            {pinError && <div className="text-[11px] text-gh-danger break-words">{pinError}</div>}
            <div className="flex justify-end gap-1.5">
              <button
                type="button"
                onClick={() => setAddingRepo(false)}
                className="inline-flex h-6 items-center rounded px-2 text-[11px] text-gh-fg-muted hover:text-gh-fg"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="inline-flex h-6 items-center rounded bg-gh-accent px-2.5 text-[11px] font-medium text-white hover:bg-gh-accent-hover"
              >
                Pin repo
              </button>
            </div>
          </form>
        )}
      </div>

      {/* Catalog restriction notice */}
      {catalogWarning && (
        <div className="mx-2 mt-2 flex items-start gap-2 rounded border border-gh-attention/30 bg-gh-attention-subtle p-2 text-[11px] text-gh-fg">
          <Info className="h-3.5 w-3.5 text-gh-attention shrink-0 mt-0.5" />
          <span className="min-w-0 break-words">{catalogWarning}</span>
        </div>
      )}

      {/* Collapsible Namespace & Repository Tree */}
      <div className="flex-1 overflow-y-auto py-1">
        {loading && repositories.length === 0 ? (
          <div className="space-y-1.5 p-2.5">
            {[1, 2, 3, 4].map((n) => (
              <div key={n} className="h-7 animate-pulse rounded bg-gh-bg-hover" />
            ))}
          </div>
        ) : grouped.length === 0 ? (
          <div className="px-4 py-8 text-center text-[12px] text-gh-fg-muted">
            {repositories.length === 0
              ? 'No repositories available in this registry.'
              : `No repositories match "${filter}".`}
          </div>
        ) : (
          grouped.map(([namespace, items]) => {
            const isExpanded = isFiltering || expandedNamespaces.has(namespace)
            const containsActive = items.some((r) => r.name === activeRepository)
            const displayNamespace = namespace === '_root' ? 'root' : namespace

            return (
              <div key={namespace} className="mb-0.5">
                {/* Clear, bold collapsible namespace row */}
                <button
                  type="button"
                  onClick={() => toggleNamespace(namespace)}
                  title={`${displayNamespace} (${items.length} ${items.length === 1 ? 'image' : 'images'})`}
                  className={`flex w-full items-center gap-1.5 px-2.5 py-1.5 text-left transition-colors hover:bg-gh-bg-hover ${
                    containsActive && !isExpanded ? 'bg-gh-bg-selected/50' : ''
                  }`}
                >
                  {isExpanded ? (
                    <ChevronDown className="h-3.5 w-3.5 shrink-0 text-gh-fg-muted" />
                  ) : (
                    <ChevronRight className="h-3.5 w-3.5 shrink-0 text-gh-fg-muted" />
                  )}
                  {isExpanded ? (
                    <FolderOpen className="h-3.5 w-3.5 shrink-0 text-gh-accent" />
                  ) : (
                    <Folder
                      className={`h-3.5 w-3.5 shrink-0 ${
                        containsActive ? 'text-gh-accent' : 'text-gh-fg-muted'
                      }`}
                    />
                  )}
                  <span className="min-w-0 flex-1 truncate text-[12.5px] font-semibold text-gh-fg">
                    {displayNamespace}
                  </span>
                  {containsActive && !isExpanded && (
                    <span
                      title="Active repository inside"
                      className="h-1.5 w-1.5 shrink-0 rounded-full bg-gh-accent"
                    />
                  )}
                  <span className="shrink-0 rounded-full bg-gh-bg-inset px-1.5 py-0.2 text-[10.5px] font-medium text-gh-fg-muted border border-gh-border-muted">
                    {items.length}
                  </span>
                </button>

                {/* Indented Child Repositories */}
                {isExpanded && (
                  <div className="ml-[17px] border-l border-gh-border-muted pl-1.5 py-0.5">
                    {items.map((repo) => {
                      const isSelected = repo.name === activeRepository
                      return (
                        <div
                          key={repo.name}
                          title={repo.name}
                          onClick={() => onSelectRepository(repo.name)}
                          className={`group relative flex cursor-pointer items-center gap-2 rounded-r px-2 py-1 transition-colors ${
                            isSelected
                              ? 'bg-gh-bg-selected font-semibold text-gh-fg'
                              : 'text-gh-fg-muted hover:bg-gh-bg-hover hover:text-gh-fg'
                          }`}
                        >
                          {isSelected && (
                            <span className="absolute inset-y-0 -left-[7px] w-[2px] bg-gh-accent" />
                          )}
                          <Box
                            className={`h-3.5 w-3.5 shrink-0 ${
                              isSelected ? 'text-gh-accent' : 'text-gh-fg-subtle'
                            }`}
                          />
                          <span className="min-w-0 flex-1 truncate font-mono text-[12px]">
                            {repo.shortName}
                          </span>
                          {repo.pinned && (
                            <span className="flex shrink-0 items-center">
                              <Pin className="h-3 w-3 text-gh-fg-subtle group-hover:hidden" />
                              <button
                                type="button"
                                title="Unpin repository"
                                onClick={(e) => {
                                  e.stopPropagation()
                                  onUnpinRepository(repo.name)
                                }}
                                className="hidden rounded p-0.5 text-gh-fg-muted hover:bg-gh-bg-inset hover:text-gh-danger group-hover:inline-flex"
                              >
                                <PinOff className="h-3 w-3" />
                              </button>
                            </span>
                          )}
                        </div>
                      )
                    })}
                  </div>
                )}
              </div>
            )
          })
        )}

        {hasMore && onLoadMore && (
          <div className="p-2">
            <button
              type="button"
              disabled={loadingMore}
              onClick={onLoadMore}
              className="flex h-7 w-full items-center justify-center gap-1.5 rounded border border-gh-border bg-gh-bg text-[11.5px] font-medium text-gh-fg hover:bg-gh-bg-hover disabled:opacity-50 transition-colors"
            >
              {loadingMore && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              {loadingMore ? 'Loading more...' : 'Load more repositories'}
            </button>
          </div>
        )}
      </div>
    </aside>
  )
}
