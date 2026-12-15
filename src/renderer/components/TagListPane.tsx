import React, { useMemo, useState } from 'react'
import {
  AlertCircle,
  Cpu,
  Layers,
  Link2,
  Loader2,
  Search,
  Tag,
  Trash2,
  X,
} from 'lucide-react'
import { DeleteCapability, TagSummary } from '@shared/types'
import {
  formatBytes,
  formatPlatform,
  formatRelativeTime,
  formatShortDigest,
} from '@shared/format'

interface TagListPaneProps {
  width: number
  repository: string | null
  tags: TagSummary[]
  selectedTag: string | null
  loading: boolean
  loadingMore?: boolean
  hasMore?: boolean
  error: string | null
  deleteCapability: DeleteCapability
  onSelectTag: (tag: string) => void
  onLoadMore?: () => void
  onRequestBatchDelete: (tags: TagSummary[]) => void
}

type SortKey = 'default' | 'name' | 'size'

export const TagListPane: React.FC<TagListPaneProps> = ({
  width,
  repository,
  tags,
  selectedTag,
  loading,
  loadingMore,
  hasMore,
  error,
  deleteCapability,
  onSelectTag,
  onLoadMore,
  onRequestBatchDelete,
}) => {
  const [filter, setFilter] = useState('')
  const [sortBy, setSortBy] = useState<SortKey>('default')
  const [checkedTags, setCheckedTags] = useState<Set<string>>(new Set())

  const canSelectForDelete =
    deleteCapability !== 'locked' && deleteCapability !== 'unsupported'

  // Count how many tags share each digest so we can highlight aliased tags
  const digestCounts = useMemo(() => {
    const map = new Map<string, number>()
    for (const t of tags) {
      if (t.digest) {
        map.set(t.digest, (map.get(t.digest) ?? 0) + 1)
      }
    }
    return map
  }, [tags])

  const filteredTags = useMemo(() => {
    const q = filter.trim().toLowerCase()
    const base = q
      ? tags.filter(
          (t) =>
            t.name.toLowerCase().includes(q) ||
            (t.digest && t.digest.toLowerCase().includes(q))
        )
      : [...tags]

    if (sortBy === 'name') {
      base.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))
    } else if (sortBy === 'size') {
      base.sort((a, b) => (b.totalSize ?? -1) - (a.totalSize ?? -1))
    }
    return base
  }, [tags, filter, sortBy])

  // Clear selection when repository changes
  React.useEffect(() => {
    setCheckedTags(new Set())
    setFilter('')
  }, [repository])

  const toggleCheck = (tagName: string) => {
    setCheckedTags((prev) => {
      const next = new Set(prev)
      if (next.has(tagName)) next.delete(tagName)
      else next.add(tagName)
      return next
    })
  }

  const selectableVisible = filteredTags.filter((t) => Boolean(t.digest))
  const allVisibleChecked =
    selectableVisible.length > 0 && selectableVisible.every((t) => checkedTags.has(t.name))

  const toggleAllVisible = () => {
    if (allVisibleChecked) {
      setCheckedTags(new Set())
    } else {
      setCheckedTags(new Set(selectableVisible.map((t) => t.name)))
    }
  }

  const selectedTagObjects = tags.filter((t) => checkedTags.has(t.name) && Boolean(t.digest))

  return (
    <section
      style={{ width }}
      className="flex shrink-0 flex-col bg-gh-bg overflow-hidden"
    >
      {/* Pane Header */}
      <div className="flex h-9 shrink-0 items-center justify-between gap-1.5 border-b border-gh-border bg-gh-bg-subtle px-2.5">
        <div className="flex min-w-0 items-center gap-1.5">
          <span className="truncate text-[12px] font-semibold text-gh-fg">Tags</span>
          <span className="inline-flex h-5 shrink-0 items-center rounded-full bg-gh-bg-inset px-1.5 text-[10.5px] font-medium text-gh-fg-muted border border-gh-border">
            {tags.length}
          </span>
        </div>
        <select
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value as SortKey)}
          className="h-6 shrink-0 rounded border border-gh-border bg-gh-bg px-1.5 text-[11px] text-gh-fg-muted focus:border-gh-accent focus:outline-none"
        >
          <option value="default">Default</option>
          <option value="name">Name (A-Z)</option>
          <option value="size">Size</option>
        </select>
      </div>

      {/* Filter & Select-All Row */}
      <div className="space-y-2 border-b border-gh-border p-2 bg-gh-bg-subtle/60">
        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-gh-fg-muted" />
          <input
            type="text"
            value={filter}
            disabled={!repository}
            onChange={(e) => setFilter(e.target.value)}
            placeholder="Filter tags or sha256..."
            className="h-7 w-full rounded border border-gh-border bg-gh-bg pl-8 pr-7 text-[12px] text-gh-fg placeholder:text-gh-fg-subtle focus:border-gh-accent focus:outline-none disabled:opacity-50"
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

        {canSelectForDelete && selectableVisible.length > 0 && (
          <label className="flex items-center justify-between gap-2 text-[11px] text-gh-fg-muted cursor-pointer">
            <span className="flex min-w-0 items-center gap-2">
              <input
                type="checkbox"
                checked={allVisibleChecked}
                onChange={toggleAllVisible}
                className="shrink-0 rounded border-gh-border accent-gh-accent"
              />
              <span className="truncate">
                {checkedTags.size > 0
                  ? `${checkedTags.size} selected`
                  : `Select tags (${selectableVisible.length})`}
              </span>
            </span>
            {checkedTags.size > 0 && (
              <button
                type="button"
                onClick={(e) => {
                  e.preventDefault()
                  setCheckedTags(new Set())
                }}
                className="shrink-0 whitespace-nowrap text-gh-accent hover:underline"
              >
                Clear
              </button>
            )}
          </label>
        )}
      </div>

      {/* Error */}
      {error && (
        <div className="m-2.5 flex items-start gap-2 rounded border border-gh-danger/40 bg-gh-danger-subtle p-2.5 text-xs text-gh-danger">
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {/* Tag Rows */}
      <div className="flex-1 overflow-y-auto divide-y divide-gh-border-muted">
        {!repository ? (
          <div className="px-4 py-10 text-center text-xs text-gh-fg-muted">
            Select a repository to view its image tags.
          </div>
        ) : loading && tags.length === 0 ? (
          <div className="space-y-2.5 p-3">
            {[1, 2, 3, 4, 5].map((i) => (
              <div key={i} className="h-14 animate-pulse rounded bg-gh-bg-subtle" />
            ))}
          </div>
        ) : filteredTags.length === 0 ? (
          <div className="px-4 py-10 text-center text-xs text-gh-fg-muted">
            {tags.length === 0
              ? 'No tags found in this repository.'
              : `No tags match "${filter}".`}
          </div>
        ) : (
          filteredTags.map((tag) => {
            const isSelected = tag.name === selectedTag
            const isChecked = checkedTags.has(tag.name)
            const sharedCount = tag.digest ? (digestCounts.get(tag.digest) ?? 1) : 1

            return (
              <div
                key={tag.name}
                onClick={() => onSelectTag(tag.name)}
                className={`relative flex cursor-pointer items-start gap-2.5 px-3 py-2.5 transition-colors ${
                  isSelected ? 'bg-gh-bg-selected' : 'hover:bg-gh-bg-hover'
                }`}
              >
                {isSelected && (
                  <span className="absolute inset-y-0 left-0 w-[3px] bg-gh-accent" />
                )}

                {canSelectForDelete && (
                  <div className="pt-0.5" onClick={(e) => e.stopPropagation()}>
                    <input
                      type="checkbox"
                      disabled={!tag.digest}
                      checked={isChecked}
                      onChange={() => toggleCheck(tag.name)}
                      className="rounded border-gh-border accent-gh-accent disabled:opacity-30"
                    />
                  </div>
                )}

                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <Tag
                        className={`h-3.5 w-3.5 shrink-0 ${
                          isSelected ? 'text-gh-accent' : 'text-gh-fg-muted'
                        }`}
                      />
                      <span
                        title={tag.name}
                        className="truncate font-mono text-[12.5px] font-semibold text-gh-fg"
                      >
                        {tag.name}
                      </span>
                      {tag.name === 'latest' && (
                        <span className="shrink-0 whitespace-nowrap rounded bg-gh-accent-subtle px-1.5 py-0.2 text-[10px] font-semibold text-gh-accent">
                          latest
                        </span>
                      )}
                    </div>
                    {tag.totalSize !== undefined && (
                      <span className="shrink-0 whitespace-nowrap text-[11px] font-medium text-gh-fg-muted">
                        {formatBytes(tag.totalSize)}
                      </span>
                    )}
                  </div>

                  <div className="flex items-center justify-between gap-2 text-[11px] text-gh-fg-muted">
                    <span className="min-w-0 truncate font-mono">{formatShortDigest(tag.digest)}</span>
                    {tag.created && (
                      <span className="shrink-0 whitespace-nowrap">{formatRelativeTime(tag.created)}</span>
                    )}
                  </div>

                  {/* Platform / Multi-arch / Shared Digest Badges */}
                  <div className="flex flex-wrap items-center gap-1 pt-0.5">
                    {tag.isMultiArch ? (
                      <>
                        <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded bg-gh-bg-subtle px-1.5 py-0.5 text-[10px] font-medium text-gh-fg-muted border border-gh-border">
                          <Layers className="h-2.5 w-2.5 shrink-0" />
                          Multi-arch
                        </span>
                        {tag.platforms &&
                          tag.platforms.slice(0, 3).map((p) => (
                            <span
                              key={p.digest || `${p.os}/${p.architecture}`}
                              className="inline-flex shrink-0 items-center gap-0.5 whitespace-nowrap rounded bg-gh-bg-subtle px-1.5 py-0.5 font-mono text-[10px] text-gh-fg-muted border border-gh-border"
                            >
                              <Cpu className="h-2.5 w-2.5 shrink-0" />
                              {formatPlatform(p.os, p.architecture, p.variant)}
                            </span>
                          ))}
                        {tag.platforms && tag.platforms.length > 3 && (
                          <span className="shrink-0 whitespace-nowrap text-[10px] text-gh-fg-subtle">
                            +{tag.platforms.length - 3}
                          </span>
                        )}
                      </>
                    ) : null}

                    {sharedCount > 1 && (
                      <span
                        title={`Digest shared by ${sharedCount} tags in this repository`}
                        className="inline-flex shrink-0 items-center gap-0.5 whitespace-nowrap rounded bg-gh-attention-subtle px-1.5 py-0.5 text-[10px] font-medium text-gh-attention"
                      >
                        <Link2 className="h-2.5 w-2.5 shrink-0" />
                        Shared ({sharedCount})
                      </span>
                    )}
                  </div>
                </div>
              </div>
            )
          })
        )}

        {hasMore && onLoadMore && (
          <div className="p-2.5">
            <button
              type="button"
              disabled={loadingMore}
              onClick={onLoadMore}
              className="flex h-7 w-full items-center justify-center gap-1.5 rounded border border-gh-border bg-gh-bg-subtle text-[11.5px] font-medium text-gh-fg hover:bg-gh-bg-hover disabled:opacity-50 transition-colors"
            >
              {loadingMore && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              {loadingMore ? 'Loading next page...' : 'Load more tags'}
            </button>
          </div>
        )}
      </div>

      {/* Bottom Batch Action Bar (GitHub Desktop Commit-box style!) */}
      {canSelectForDelete && selectedTagObjects.length > 0 && (
        <div className="border-t border-gh-border bg-gh-bg-subtle p-2.5">
          <button
            type="button"
            onClick={() => onRequestBatchDelete(selectedTagObjects)}
            className="flex w-full items-center justify-center gap-1.5 rounded bg-gh-danger px-3 py-1.5 text-xs font-semibold text-white hover:bg-gh-danger-hover transition-colors"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Delete {selectedTagObjects.length}{' '}
            {selectedTagObjects.length === 1 ? 'selected tag' : 'selected tags'}
          </button>
        </div>
      )}
    </section>
  )
}
