import React, { useCallback, useEffect, useRef, useState } from 'react'
import { AlertCircle, Plus, Server } from 'lucide-react'
import {
  DeleteCapability,
  ImageDetails,
  RegistryConfig,
  RegistryInput,
  RepositoryInfo,
  TagSummary,
} from '@shared/types'
import { TopToolbar } from './components/TopToolbar'
import { RepositorySidebar } from './components/RepositorySidebar'
import { TagListPane } from './components/TagListPane'
import { ImageInspector } from './components/ImageInspector'
import { RegistryModal } from './components/RegistryModal'
import { DeleteConfirmModal, PendingDeletionItem } from './components/DeleteConfirmModal'
import { ResizeHandle } from './components/ResizeHandle'

const DEFAULT_REPO_WIDTH = 230
const MIN_REPO_WIDTH = 185
const MAX_REPO_WIDTH = 480

const DEFAULT_TAG_WIDTH = 280
const MIN_TAG_WIDTH = 200
const MAX_TAG_WIDTH = 560

const MIN_INSPECTOR_WIDTH = 320

function loadSavedWidth(key: string, fallback: number, min: number, max: number): number {
  const raw = Number(localStorage.getItem(key))
  if (Number.isFinite(raw) && raw >= min && raw <= max) {
    return raw
  }
  return fallback
}

export const App: React.FC = () => {
  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    const saved = localStorage.getItem('registry-desktop:theme')
    return saved === 'light' ? 'light' : 'dark'
  })
  const [repoPaneWidth, setRepoPaneWidth] = useState<number>(() =>
    loadSavedWidth('registry-desktop:repoWidth', DEFAULT_REPO_WIDTH, MIN_REPO_WIDTH, MAX_REPO_WIDTH)
  )
  const [tagPaneWidth, setTagPaneWidth] = useState<number>(() =>
    loadSavedWidth('registry-desktop:tagWidth', DEFAULT_TAG_WIDTH, MIN_TAG_WIDTH, MAX_TAG_WIDTH)
  )
  const [appInfo, setAppInfo] = useState<{
    version: string
    platform: string
    encryptionAvailable: boolean
  }>({ version: '1.0.0', platform: 'darwin', encryptionAvailable: true })

  const [registries, setRegistries] = useState<RegistryConfig[]>([])
  const [activeRegistryId, setActiveRegistryId] = useState<string | null>(null)

  const [repositories, setRepositories] = useState<RepositoryInfo[]>([])
  const [repoNextCursor, setRepoNextCursor] = useState<string | undefined>()
  const [loadingMoreRepos, setLoadingMoreRepos] = useState(false)
  const [catalogWarning, setCatalogWarning] = useState<string | undefined>()
  const [catalogError, setCatalogError] = useState<string | null>(null)
  const [loadingRepos, setLoadingRepos] = useState(false)
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null)
  const [deleteCapability, setDeleteCapability] = useState<DeleteCapability>('unknown')

  const [activeRepository, setActiveRepository] = useState<string | null>(null)
  const [tags, setTags] = useState<TagSummary[]>([])
  const [tagNextCursor, setTagNextCursor] = useState<string | undefined>()
  const [loadingMoreTags, setLoadingMoreTags] = useState(false)
  const [loadingTags, setLoadingTags] = useState(false)
  const [tagsError, setTagsError] = useState<string | null>(null)

  const [selectedTag, setSelectedTag] = useState<{ repository: string; tag: string } | null>(null)
  const [imageDetails, setImageDetails] = useState<ImageDetails | null>(null)
  const [loadingDetails, setLoadingDetails] = useState(false)
  const [detailsError, setDetailsError] = useState<string | null>(null)

  const reposReqRef = useRef(0)
  const tagsReqRef = useRef(0)
  const detailsReqRef = useRef(0)

  const activeSelectedTagName =
    selectedTag && selectedTag.repository === activeRepository ? selectedTag.tag : null

  const [registryModalOpen, setRegistryModalOpen] = useState(false)
  const [editingRegistry, setEditingRegistry] = useState<RegistryConfig | null>(null)

  const [pendingDeletes, setPendingDeletes] = useState<PendingDeletionItem[]>([])
  const [deleting, setDeleting] = useState(false)
  const [deleteError, setDeleteError] = useState<string | null>(null)

  const [toast, setToast] = useState<string | null>(null)

  const activeRegistry = registries.find((r) => r.id === activeRegistryId) ?? null

  const showToast = useCallback((msg: string) => {
    setToast(msg)
    setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev))
    }, 2800)
  }, [])

  // Apply theme class
  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark')
    localStorage.setItem('registry-desktop:theme', theme)
  }, [theme])

  // Persist pane widths
  useEffect(() => {
    localStorage.setItem('registry-desktop:repoWidth', String(Math.round(repoPaneWidth)))
  }, [repoPaneWidth])

  useEffect(() => {
    localStorage.setItem('registry-desktop:tagWidth', String(Math.round(tagPaneWidth)))
  }, [tagPaneWidth])

  // Auto-clamp pane widths when the window itself is resized narrower
  useEffect(() => {
    const handleWindowResize = () => {
      const available = window.innerWidth - MIN_INSPECTOR_WIDTH
      if (repoPaneWidth + tagPaneWidth > available) {
        const nextRepo = Math.max(
          MIN_REPO_WIDTH,
          Math.min(repoPaneWidth, available - MIN_TAG_WIDTH)
        )
        const nextTag = Math.max(MIN_TAG_WIDTH, Math.min(tagPaneWidth, available - nextRepo))
        if (nextRepo !== repoPaneWidth) setRepoPaneWidth(nextRepo)
        if (nextTag !== tagPaneWidth) setTagPaneWidth(nextTag)
      }
    }
    window.addEventListener('resize', handleWindowResize)
    return () => window.removeEventListener('resize', handleWindowResize)
  }, [repoPaneWidth, tagPaneWidth])

  const handleResizeRepoPane = useCallback(
    (deltaX: number) => {
      setRepoPaneWidth((prev) => {
        const maxAllowed = Math.min(
          MAX_REPO_WIDTH,
          Math.max(MIN_REPO_WIDTH, window.innerWidth - tagPaneWidth - MIN_INSPECTOR_WIDTH)
        )
        return Math.min(maxAllowed, Math.max(MIN_REPO_WIDTH, prev + deltaX))
      })
    },
    [tagPaneWidth]
  )

  const handleResizeTagPane = useCallback(
    (deltaX: number) => {
      setTagPaneWidth((prev) => {
        const maxAllowed = Math.min(
          MAX_TAG_WIDTH,
          Math.max(MIN_TAG_WIDTH, window.innerWidth - repoPaneWidth - MIN_INSPECTOR_WIDTH)
        )
        return Math.min(maxAllowed, Math.max(MIN_TAG_WIDTH, prev + deltaX))
      })
    },
    [repoPaneWidth]
  )

  // Initial load
  useEffect(() => {
    const boot = async () => {
      try {
        const [info, list] = await Promise.all([
          window.registryAPI.getAppInfo(),
          window.registryAPI.listRegistries(),
        ])
        setAppInfo(info)
        setRegistries(list)
        if (list.length > 0) {
          const lastId = localStorage.getItem('registry-desktop:lastRegistry')
          const chosen = list.find((r) => r.id === lastId) ?? list[0]
          setActiveRegistryId(chosen.id)
        }
      } catch (err) {
        setCatalogError(err instanceof Error ? err.message : String(err))
      }
    }
    boot()
  }, [])

  // Load repositories when active registry changes (page 1)
  const loadRepositories = useCallback(
    async (registryId: string, preserveSelection = false) => {
      const reqId = ++reposReqRef.current
      setLoadingRepos(true)
      setCatalogError(null)
      setCatalogWarning(undefined)
      setRepoNextCursor(undefined)
      try {
        const result = await window.registryAPI.listRepositories(registryId, { pageSize: 50 })
        if (reqId !== reposReqRef.current) return
        setRepositories(result.repositories)
        setRepoNextCursor(result.hasMore ? result.nextCursor : undefined)
        setCatalogWarning(result.warning)
        setDeleteCapability(result.deleteCapability)
        setLastSyncedAt(new Date().toISOString())

        setActiveRepository((prev) => {
          if (preserveSelection && prev && result.repositories.some((r) => r.name === prev)) {
            return prev
          }
          return result.repositories[0]?.name ?? null
        })
      } catch (err) {
        if (reqId !== reposReqRef.current) return
        setRepositories([])
        setActiveRepository(null)
        setCatalogError(err instanceof Error ? err.message : String(err))
      } finally {
        if (reqId === reposReqRef.current) {
          setLoadingRepos(false)
        }
      }
    },
    []
  )

  const handleLoadMoreRepos = useCallback(async () => {
    if (!activeRegistryId || !repoNextCursor || loadingMoreRepos) return
    setLoadingMoreRepos(true)
    try {
      const result = await window.registryAPI.listRepositories(activeRegistryId, {
        cursor: repoNextCursor,
        pageSize: 50,
      })
      setRepositories((prev) => {
        const seen = new Set(prev.map((r) => r.name))
        const added = result.repositories.filter((r) => !seen.has(r.name))
        return [...prev, ...added].sort((a, b) => a.name.localeCompare(b.name))
      })
      setRepoNextCursor(result.hasMore ? result.nextCursor : undefined)
    } catch (err) {
      setCatalogError(err instanceof Error ? err.message : String(err))
    } finally {
      setLoadingMoreRepos(false)
    }
  }, [activeRegistryId, repoNextCursor, loadingMoreRepos])

  useEffect(() => {
    reposReqRef.current++
    tagsReqRef.current++
    detailsReqRef.current++
    if (!activeRegistryId) {
      setRepositories([])
      setActiveRepository(null)
      setTags([])
      setSelectedTag(null)
      setImageDetails(null)
      setDetailsError(null)
      return
    }
    localStorage.setItem('registry-desktop:lastRegistry', activeRegistryId)
    window.registryAPI.markRegistryUsed(activeRegistryId).catch(() => {})
    setActiveRepository(null)
    setTags([])
    setSelectedTag(null)
    setImageDetails(null)
    setDetailsError(null)
    loadRepositories(activeRegistryId, false)
  }, [activeRegistryId, loadRepositories])

  // Load tags when active repository changes (page 1)
  const loadTags = useCallback(
    async (registryId: string, repository: string, preserveTag = false) => {
      const reqId = ++tagsReqRef.current
      setLoadingTags(true)
      setTagsError(null)
      setTagNextCursor(undefined)
      try {
        const res = await window.registryAPI.listTags(registryId, repository, { pageSize: 30 })
        if (reqId !== tagsReqRef.current) return
        setTags(res.tags)
        setTagNextCursor(res.hasMore ? res.nextCursor : undefined)
        setDeleteCapability(res.deleteCapability)
        setSelectedTag((prev) => {
          if (
            preserveTag &&
            prev &&
            prev.repository === repository &&
            res.tags.some((t) => t.name === prev.tag)
          ) {
            return prev
          }
          return res.tags[0] ? { repository, tag: res.tags[0].name } : null
        })
      } catch (err) {
        if (reqId !== tagsReqRef.current) return
        setTags([])
        setSelectedTag(null)
        setTagsError(err instanceof Error ? err.message : String(err))
      } finally {
        if (reqId === tagsReqRef.current) {
          setLoadingTags(false)
        }
      }
    },
    []
  )

  const handleLoadMoreTags = useCallback(async () => {
    if (!activeRegistryId || !activeRepository || !tagNextCursor || loadingMoreTags) return
    setLoadingMoreTags(true)
    setTagsError(null)
    try {
      const res = await window.registryAPI.listTags(activeRegistryId, activeRepository, {
        cursor: tagNextCursor,
        pageSize: 30,
      })
      setTags((prev) => {
        const seen = new Set(prev.map((t) => t.name))
        return [...prev, ...res.tags.filter((t) => !seen.has(t.name))]
      })
      setTagNextCursor(res.hasMore ? res.nextCursor : undefined)
    } catch (err) {
      setTagsError(err instanceof Error ? err.message : String(err))
    } finally {
      setLoadingMoreTags(false)
    }
  }, [activeRegistryId, activeRepository, tagNextCursor, loadingMoreTags])

  useEffect(() => {
    tagsReqRef.current++
    detailsReqRef.current++
    setSelectedTag(null)
    setImageDetails(null)
    setDetailsError(null)
    setLoadingDetails(false)
    if (!activeRegistryId || !activeRepository) {
      setTags([])
      return
    }
    setTags([])
    loadTags(activeRegistryId, activeRepository, false)
  }, [activeRegistryId, activeRepository, loadTags])

  // Load image details when tag changes
  const loadImageDetails = useCallback(
    async (registryId: string, repository: string, tag: string, platformDigest?: string) => {
      const reqId = ++detailsReqRef.current
      setLoadingDetails(true)
      setDetailsError(null)
      try {
        const details = await window.registryAPI.getImageDetails(
          registryId,
          repository,
          tag,
          platformDigest
        )
        if (reqId !== detailsReqRef.current) return
        setImageDetails(details)
        setDeleteCapability(details.deleteCapability)
      } catch (err) {
        if (reqId !== detailsReqRef.current) return
        setDetailsError(err instanceof Error ? err.message : String(err))
      } finally {
        if (reqId === detailsReqRef.current) {
          setLoadingDetails(false)
        }
      }
    },
    []
  )

  useEffect(() => {
    if (!activeRegistryId || !activeRepository || !activeSelectedTagName) {
      detailsReqRef.current++
      setImageDetails(null)
      setDetailsError(null)
      setLoadingDetails(false)
      return
    }
    loadImageDetails(activeRegistryId, activeRepository, activeSelectedTagName)
  }, [activeRegistryId, activeRepository, activeSelectedTagName, loadImageDetails])

  // Full refresh
  const handleRefresh = useCallback(async () => {
    if (!activeRegistryId) return
    await loadRepositories(activeRegistryId, true)
    if (activeRepository) {
      await loadTags(activeRegistryId, activeRepository, true)
      if (activeSelectedTagName) {
        await loadImageDetails(activeRegistryId, activeRepository, activeSelectedTagName)
      }
    }
    showToast('Registry synced')
  }, [
    activeRegistryId,
    activeRepository,
    activeSelectedTagName,
    loadRepositories,
    loadTags,
    loadImageDetails,
    showToast,
  ])

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'r') {
        e.preventDefault()
        handleRefresh()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [handleRefresh])

  // Registry CRUD
  const handleSaveRegistry = async (input: RegistryInput) => {
    const saved = await window.registryAPI.saveRegistry(input)
    const updatedList = await window.registryAPI.listRegistries()
    setRegistries(updatedList)
    setActiveRegistryId(saved.id)
    if (saved.id === activeRegistryId) {
      await loadRepositories(saved.id, true)
    }
    showToast(input.id ? `Updated "${saved.name}"` : `Added "${saved.name}"`)
  }

  const handleDeleteRegistry = async (reg: RegistryConfig) => {
    await window.registryAPI.deleteRegistry(reg.id)
    const updatedList = await window.registryAPI.listRegistries()
    setRegistries(updatedList)
    if (activeRegistryId === reg.id) {
      setActiveRegistryId(updatedList[0]?.id ?? null)
    }
    showToast(`Removed "${reg.name}"`)
  }

  const handlePinRepository = async (repoName: string) => {
    if (!activeRegistryId) return
    await window.registryAPI.pinRepository(activeRegistryId, repoName)
    const updatedList = await window.registryAPI.listRegistries()
    setRegistries(updatedList)
    await loadRepositories(activeRegistryId, true)
    showToast(`Pinned ${repoName}`)
  }

  const handleUnpinRepository = async (repoName: string) => {
    if (!activeRegistryId) return
    await window.registryAPI.unpinRepository(activeRegistryId, repoName)
    const updatedList = await window.registryAPI.listRegistries()
    setRegistries(updatedList)
    await loadRepositories(activeRegistryId, true)
    showToast(`Unpinned ${repoName}`)
  }

  // Deletion flows
  const handleRequestSingleDelete = (details: ImageDetails) => {
    setDeleteError(null)
    setPendingDeletes([
      {
        repository: details.repository,
        digest: details.digest,
        tags: [details.tag],
        coTaggedWarnings: details.sharedTags,
      },
    ])
  }

  const handleRequestBatchDelete = (selectedTags: TagSummary[]) => {
    if (!activeRepository) return
    setDeleteError(null)

    // Group selected tags by canonical digest so we delete each unique manifest once
    const byDigest = new Map<string, string[]>()
    for (const t of selectedTags) {
      if (!t.digest) continue
      const arr = byDigest.get(t.digest) ?? []
      arr.push(t.name)
      byDigest.set(t.digest, arr)
    }

    const items: PendingDeletionItem[] = Array.from(byDigest.entries()).map(
      ([digest, chosenNames]) => {
        const chosenSet = new Set(chosenNames)
        const coTaggedWarnings = tags
          .filter((t) => t.digest === digest && !chosenSet.has(t.name))
          .map((t) => t.name)
        return {
          repository: activeRepository,
          digest,
          tags: chosenNames,
          coTaggedWarnings,
        }
      }
    )

    setPendingDeletes(items)
  }

  const handleConfirmDelete = async () => {
    if (!activeRegistryId || pendingDeletes.length === 0) return
    setDeleting(true)
    setDeleteError(null)

    let deletedCount = 0
    for (const item of pendingDeletes) {
      const res = await window.registryAPI.deleteImage({
        registryId: activeRegistryId,
        repository: item.repository,
        digest: item.digest,
        tag: item.tags[0],
      })
      setDeleteCapability(res.deleteCapability)
      if (!res.ok) {
        setDeleteError(res.error ?? 'Failed to delete image manifest.')
        setDeleting(false)
        if (imageDetails) {
          setImageDetails({ ...imageDetails, deleteCapability: res.deleteCapability })
        }
        return
      }
      deletedCount += 1
    }

    setDeleting(false)
    setPendingDeletes([])
    showToast(
      `Deleted ${deletedCount} ${deletedCount === 1 ? 'manifest' : 'manifests'} from registry`
    )

    if (activeRepository) {
      await loadTags(activeRegistryId, activeRepository, false)
    }
  }

  const handleCopyText = (text: string, label: string) => {
    navigator.clipboard.writeText(text).catch(() => {})
    showToast(`Copied ${label}`)
  }

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-gh-bg text-gh-fg">
      {/* Top GitHub Desktop Chrome Bar */}
      <TopToolbar
        isMac={appInfo.platform === 'darwin'}
        registries={registries}
        activeRegistry={activeRegistry}
        repositories={repositories}
        activeRepository={activeRepository}
        isRefreshing={loadingRepos || loadingTags}
        lastSyncedAt={lastSyncedAt}
        deleteCapability={deleteCapability}
        theme={theme}
        onSelectRegistry={(id) => setActiveRegistryId(id)}
        onAddRegistry={() => {
          setEditingRegistry(null)
          setRegistryModalOpen(true)
        }}
        onEditRegistry={(reg) => {
          setEditingRegistry(reg)
          setRegistryModalOpen(true)
        }}
        onDeleteRegistry={handleDeleteRegistry}
        onSelectRepository={(repo) => setActiveRepository(repo)}
        onRefresh={handleRefresh}
        onToggleTheme={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
      />

      {/* Error Banner for Connection / Catalog Failure */}
      {catalogError && (
        <div className="flex items-center justify-between gap-3 border-b border-gh-danger/40 bg-gh-danger-subtle px-4 py-2 text-xs text-gh-danger">
          <div className="flex items-center gap-2 min-w-0">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span className="truncate">{catalogError}</span>
          </div>
          {activeRegistry && (
            <button
              type="button"
              onClick={() => {
                setEditingRegistry(activeRegistry)
                setRegistryModalOpen(true)
              }}
              className="shrink-0 rounded border border-gh-danger/40 bg-gh-bg px-2.5 py-0.5 text-[11px] font-medium text-gh-danger hover:bg-gh-danger hover:text-white transition-colors"
            >
              Check credentials
            </button>
          )}
        </div>
      )}

      {/* Main Split Workspace */}
      {registries.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center p-8 text-center">
          <div className="mb-4 rounded-full border border-gh-border bg-gh-bg-subtle p-5">
            <Server className="h-10 w-10 text-gh-accent" />
          </div>
          <h2 className="text-base font-semibold text-gh-fg">Welcome to Registry Desktop</h2>
          <p className="mt-1.5 max-w-md text-xs text-gh-fg-muted">
            Connect to your private Docker Registry v2, Docker Hub, or GHCR domains to inspect
            multi-architecture images, layers, configurations, and manage tags safely.
          </p>
          <button
            type="button"
            onClick={() => {
              setEditingRegistry(null)
              setRegistryModalOpen(true)
            }}
            className="mt-5 inline-flex items-center gap-1.5 rounded bg-gh-accent px-4 py-2 text-xs font-semibold text-white hover:bg-gh-accent-hover transition-colors"
          >
            <Plus className="h-4 w-4" />
            Add Your First Registry
          </button>
        </div>
      ) : (
        <div className="flex flex-1 overflow-hidden">
          <RepositorySidebar
            registryId={activeRegistryId}
            width={repoPaneWidth}
            repositories={repositories}
            activeRepository={activeRepository}
            loading={loadingRepos}
            loadingMore={loadingMoreRepos}
            hasMore={Boolean(repoNextCursor)}
            catalogWarning={catalogWarning}
            isDemoRegistry={activeRegistry?.kind === 'demo'}
            onSelectRepository={(repo) => setActiveRepository(repo)}
            onLoadMore={handleLoadMoreRepos}
            onPinRepository={handlePinRepository}
            onUnpinRepository={handleUnpinRepository}
          />

          <ResizeHandle
            ariaLabel="Resize repositories sidebar"
            onResizeDelta={handleResizeRepoPane}
            onReset={() => setRepoPaneWidth(DEFAULT_REPO_WIDTH)}
          />

          <TagListPane
            width={tagPaneWidth}
            repository={activeRepository}
            tags={tags}
            selectedTag={activeSelectedTagName}
            loading={loadingTags}
            loadingMore={loadingMoreTags}
            hasMore={Boolean(tagNextCursor)}
            error={tagsError}
            deleteCapability={deleteCapability}
            onSelectTag={(tag) => {
              if (activeRepository) {
                setSelectedTag({ repository: activeRepository, tag })
              }
            }}
            onLoadMore={handleLoadMoreTags}
            onRequestBatchDelete={handleRequestBatchDelete}
          />

          <ResizeHandle
            ariaLabel="Resize tags list pane"
            onResizeDelta={handleResizeTagPane}
            onReset={() => setTagPaneWidth(DEFAULT_TAG_WIDTH)}
          />

          <ImageInspector
            details={imageDetails}
            loading={loadingDetails || loadingTags}
            error={detailsError}
            onSelectPlatform={(platformDigest) => {
              if (activeRegistryId && activeRepository && activeSelectedTagName) {
                loadImageDetails(
                  activeRegistryId,
                  activeRepository,
                  activeSelectedTagName,
                  platformDigest
                )
              }
            }}
            onRequestDelete={handleRequestSingleDelete}
            onCopyText={handleCopyText}
          />
        </div>
      )}

      {/* Registry Add/Edit Modal */}
      <RegistryModal
        isOpen={registryModalOpen}
        editingRegistry={editingRegistry}
        encryptionAvailable={appInfo.encryptionAvailable}
        onClose={() => setRegistryModalOpen(false)}
        onSave={handleSaveRegistry}
        onTestConnection={(input) => window.registryAPI.testConnection(input)}
      />

      {/* Delete Confirmation Modal */}
      <DeleteConfirmModal
        items={pendingDeletes}
        deleting={deleting}
        error={deleteError}
        onCancel={() => {
          setPendingDeletes([])
          setDeleteError(null)
        }}
        onConfirm={handleConfirmDelete}
      />

      {/* Subtle Bottom-Right Toast */}
      {toast && (
        <div className="pointer-events-none fixed bottom-4 right-4 z-50 rounded-md border border-gh-border bg-gh-toolbar px-3.5 py-2 text-xs font-medium text-white shadow-xl">
          {toast}
        </div>
      )}
    </div>
  )
}

export default App
