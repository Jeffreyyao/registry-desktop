export function formatBytes(bytes: number | undefined | null): string {
  if (bytes === undefined || bytes === null || Number.isNaN(bytes)) {
    return '—'
  }
  if (bytes === 0) return '0 B'
  const units = ['B', 'KB', 'MB', 'GB', 'TB']
  const i = Math.min(Math.floor(Math.log(Math.abs(bytes)) / Math.log(1024)), units.length - 1)
  const val = bytes / Math.pow(1024, i)
  return `${val >= 100 || i === 0 ? val.toFixed(0) : val >= 10 ? val.toFixed(1) : val.toFixed(2)} ${units[i]}`
}

export function formatShortDigest(digest: string | undefined): string {
  if (!digest) return '—'
  const clean = digest.startsWith('sha256:') ? digest.slice(7) : digest
  return `sha256:${clean.slice(0, 12)}`
}

export function formatRelativeTime(isoDate: string | undefined): string {
  if (!isoDate) return 'Unknown'
  const timestamp = Date.parse(isoDate)
  if (Number.isNaN(timestamp)) return isoDate
  const diffMs = Date.now() - timestamp
  const diffSec = Math.floor(diffMs / 1000)
  if (diffSec < 0) return 'just now'
  if (diffSec < 60) return `${diffSec}s ago`
  const diffMin = Math.floor(diffSec / 60)
  if (diffMin < 60) return `${diffMin}m ago`
  const diffHour = Math.floor(diffMin / 60)
  if (diffHour < 24) return `${diffHour}h ago`
  const diffDay = Math.floor(diffHour / 24)
  if (diffDay < 30) return `${diffDay}d ago`
  const diffMonth = Math.floor(diffDay / 30)
  if (diffMonth < 12) return `${diffMonth}mo ago`
  const diffYear = Math.floor(diffDay / 365)
  return `${diffYear}y ago`
}

export function formatAbsoluteDate(isoDate: string | undefined): string {
  if (!isoDate) return 'Unknown'
  const d = new Date(isoDate)
  if (Number.isNaN(d.getTime())) return isoDate
  return d.toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

export function formatHostFromUrl(rawUrl: string): string {
  try {
    const u = new URL(normalizeRegistryUrl(rawUrl))
    return u.host
  } catch {
    return rawUrl.replace(/^https?:\/\//, '').replace(/\/+$/, '')
  }
}

export function normalizeRegistryUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim().replace(/\/+$/, '')
  if (!trimmed) return ''
  if (/^https?:\/\//i.test(trimmed)) {
    return trimmed
  }
  const isLocal =
    trimmed.startsWith('localhost') ||
    trimmed.startsWith('127.0.0.1') ||
    trimmed.startsWith('[::1]')
  return `${isLocal ? 'http' : 'https'}://${trimmed}`
}

export function buildPullCommand(registryUrl: string, repository: string, tag: string): string {
  const host = formatHostFromUrl(registryUrl)
  if (host === 'registry-1.docker.io' || host === 'index.docker.io' || host === 'docker.io') {
    const cleanRepo = repository.startsWith('library/') ? repository.slice('library/'.length) : repository
    return `docker pull ${cleanRepo}:${tag}`
  }
  return `docker pull ${host}/${repository}:${tag}`
}

export function splitRepositoryName(name: string): { namespace: string; shortName: string } {
  const idx = name.lastIndexOf('/')
  if (idx === -1) {
    return { namespace: '_root', shortName: name }
  }
  return {
    namespace: name.slice(0, idx),
    shortName: name.slice(idx + 1),
  }
}

export function formatPlatform(os?: string, arch?: string, variant?: string): string {
  if (!os && !arch) return 'unknown'
  const base = `${os || 'linux'}/${arch || 'amd64'}`
  return variant ? `${base}/${variant}` : base
}

export function isSensitiveEnvKey(key: string): boolean {
  return /(secret|token|password|passwd|pwd|api[_-]?key|private[_-]?key|credential|auth)/i.test(key)
}
