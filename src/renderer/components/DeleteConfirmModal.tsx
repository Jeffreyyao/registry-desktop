import React from 'react'
import { AlertTriangle, Loader2, Trash2, X } from 'lucide-react'
import { formatShortDigest } from '@shared/format'

export interface PendingDeletionItem {
  repository: string
  digest: string
  tags: string[]
  coTaggedWarnings: string[]
}

interface DeleteConfirmModalProps {
  items: PendingDeletionItem[]
  deleting: boolean
  error: string | null
  onCancel: () => void
  onConfirm: () => Promise<void>
}

export const DeleteConfirmModal: React.FC<DeleteConfirmModalProps> = ({
  items,
  deleting,
  error,
  onCancel,
  onConfirm,
}) => {
  if (items.length === 0) return null

  const allCoTags = Array.from(new Set(items.flatMap((i) => i.coTaggedWarnings)))

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-[1px] px-6 py-12">
      <div className="flex max-h-[calc(100vh-96px)] w-full max-w-[490px] flex-col overflow-hidden rounded-lg border border-gh-border bg-gh-bg text-gh-fg shadow-2xl">
        <div className="flex shrink-0 items-center justify-between border-b border-gh-border bg-gh-bg-subtle px-4 py-3">
          <div className="flex items-center gap-2">
            <Trash2 className="h-4 w-4 text-gh-danger" />
            <h2 className="text-sm font-semibold text-gh-fg">
              Delete {items.length === 1 ? 'Image Manifest' : `${items.length} Image Manifests`}
            </h2>
          </div>
          <button
            type="button"
            disabled={deleting}
            onClick={onCancel}
            className="rounded p-1 text-gh-fg-muted hover:bg-gh-bg-hover hover:text-gh-fg"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4 text-xs">
          <p className="text-gh-fg-muted">
            Docker Registry v2 deletes images by canonical manifest digest. This action cannot be
            undone unless the image is pushed again.
          </p>

          <div className="max-h-44 space-y-1.5 overflow-y-auto rounded border border-gh-border bg-gh-bg-subtle p-2.5">
            {items.map((item) => (
              <div
                key={item.digest}
                className="flex items-center justify-between gap-2 rounded bg-gh-bg px-2.5 py-1.5 border border-gh-border-muted"
              >
                <div className="min-w-0">
                  <div className="truncate font-mono font-semibold text-gh-fg">
                    {item.repository}:{item.tags.join(', ')}
                  </div>
                  <div className="truncate font-mono text-[11px] text-gh-fg-muted">
                    {formatShortDigest(item.digest)}
                  </div>
                </div>
              </div>
            ))}
          </div>

          {allCoTags.length > 0 && (
            <div className="flex items-start gap-2 rounded-md border border-gh-attention/40 bg-gh-attention-subtle p-3 text-gh-fg">
              <AlertTriangle className="h-4 w-4 text-gh-attention shrink-0 mt-0.5" />
              <div className="space-y-0.5">
                <div className="font-semibold">Shared Digest Warning</div>
                <p className="text-[11.5px] text-gh-fg-muted">
                  The following additional tag(s) point to the exact same manifest digest and will
                  also be removed:{' '}
                  <span className="font-mono font-semibold text-gh-fg">
                    {allCoTags.join(', ')}
                  </span>
                </p>
              </div>
            </div>
          )}

          {error && (
            <div className="rounded-md border border-gh-danger/40 bg-gh-danger-subtle p-3 text-gh-danger">
              {error}
            </div>
          )}
        </div>

        <div className="flex shrink-0 items-center justify-end gap-2 border-t border-gh-border bg-gh-bg-subtle px-4 py-3">
          <button
            type="button"
            disabled={deleting}
            onClick={onCancel}
            className="inline-flex h-8 items-center justify-center whitespace-nowrap rounded border border-gh-border bg-gh-bg px-3 text-xs font-medium text-gh-fg hover:bg-gh-bg-hover disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={deleting}
            onClick={onConfirm}
            className="inline-flex h-8 items-center justify-center gap-1.5 whitespace-nowrap rounded border border-transparent bg-gh-danger px-3.5 text-xs font-semibold text-white hover:bg-gh-danger-hover disabled:opacity-50 transition-colors"
          >
            {deleting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
            Delete Permanently
          </button>
        </div>
      </div>
    </div>
  )
}
