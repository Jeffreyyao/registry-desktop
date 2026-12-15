<p align="center">
  <img src="./assets/icon.png" alt="Registry Desktop icon" width="96" />
</p>

<h1 align="center">Registry Desktop</h1>

<p align="center">
  A GitHub Desktop-styled Electron app for browsing, inspecting, and managing Docker Registry v2 &amp; OCI container registries across multiple domains.
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Electron-45-47848F?style=flat&logo=electron&logoColor=white" alt="Electron 45" />
  <img src="https://img.shields.io/badge/React-18-61DAFB?style=flat&logo=react&logoColor=black" alt="React 18" />
  <img src="https://img.shields.io/badge/TypeScript-5-3178C6?style=flat&logo=typescript&logoColor=white" alt="TypeScript 5" />
  <img src="https://img.shields.io/badge/Docker%20Registry%20v2%20%2F%20OCI-2496ED?style=flat&logo=docker&logoColor=white" alt="Docker Registry v2 / OCI" />
  <img src="https://img.shields.io/badge/License-MIT-green?style=flat" alt="MIT License" />
</p>

<p align="center">
  <img src="./docs/screenshots/hero-dark.png" alt="Registry Desktop workspace screenshot" width="920" />
</p>

---

## Features

<table>
<tr>
<td width="40%" valign="middle">
<h3>Multi-domain registry switcher</h3>
Switch seamlessly between private self-hosted Docker registries, Docker Hub, GitHub Container Registry (GHCR), and built-in demo sandboxes from a GitHub Desktop-style top bar. Filter registries by name or host, see auth mode &amp; delete capability badges at a glance, and edit or remove domains without leaving the workspace.
</td>
<td width="60%">
<img src="./docs/screenshots/registry-switcher.png" alt="Multi-domain registry switcher" width="100%" />
</td>
</tr>

<tr>
<td width="40%" valign="middle">
<h3>Credential logins, presets &amp; connection diagnostics</h3>
Authenticate with <strong>Anonymous</strong>, <strong>Username / Password / PAT</strong> (Basic + automatic OCI <code>WWW-Authenticate</code> Bearer token exchange), or static <strong>Bearer Token</strong>. Includes one-click presets for Local (<code>:5000</code>), Docker Hub, GHCR, and Private Registries, plus self-signed TLS opt-in, manual <strong>Pinned Repositories</strong> (for registries that restrict <code>/v2/_catalog</code>), and inline <strong>Test Connection</strong> diagnostics.
</td>
<td width="60%">
<img src="./docs/screenshots/add-registry-modal.png" alt="Add Docker Registry modal" width="100%" />
</td>
</tr>

<tr>
<td width="40%" valign="middle">
<h3>Multi-arch image inspector &amp; collapsible repo tree</h3>
Browse repositories grouped into clean, collapsible namespace folders (collapsed by default) with resizable drag-handle panes and persistent window bounds. Inspect multi-architecture OCI Image Indexes and Docker Manifest Lists (<code>linux/amd64</code>, <code>linux/arm64/v8</code>, etc.), copy exact <code>docker pull</code> commands and digests, view runtime config (Entrypoint, CMD, User, WorkingDir, Ports, Volumes), OCI labels, and environment variables with automatic secret masking.
</td>
<td width="60%">
<img src="./docs/screenshots/hero-dark.png" alt="Multi-arch image inspector and collapsible repositories" width="100%" />
</td>
</tr>

<tr>
<td width="40%" valign="middle">
<h3>Visual layer breakdown &amp; Dockerfile history</h3>
Inspect every filesystem layer with a proportional compressed-size breakdown bar, percentage share, copyable <code>sha256</code> layer digests, and mapped Dockerfile build instructions (<code>ADD</code>, <code>RUN</code>, <code>COPY</code>). Toggle metadata-only build steps (<code>WORKDIR</code>, <code>USER</code>, <code>ENTRYPOINT</code>) on demand.
</td>
<td width="60%">
<img src="./docs/screenshots/layers-history.png" alt="Visual layer breakdown and Dockerfile history" width="100%" />
</td>
</tr>

<tr>
<td width="40%" valign="middle">
<h3>Safe image &amp; manifest deletion</h3>
Delete single images or batch-delete multiple selected tags by canonical <code>Docker-Content-Digest</code> when permitted by the repository. Automatically probes server delete support and handles <code>405 Method Not Allowed</code> / <code>UNSUPPORTED</code> (<code>REGISTRY_STORAGE_DELETE_ENABLED=false</code>) plus per-profile Read-Only locks. Displays a prominent <strong>Shared Digest Warning</strong> whenever additional tags point to the same manifest digest.
</td>
<td width="60%">
<img src="./docs/screenshots/delete-confirm.png" alt="Safe delete confirmation with shared digest warning" width="100%" />
</td>
</tr>

<tr>
<td width="40%" valign="middle">
<h3>Light &amp; Dark themes + raw Manifest &amp; JSON viewer</h3>
Switch between authentic GitHub Desktop <strong>Light</strong> (dark charcoal top toolbar with crisp light panes) and <strong>Dark</strong> Primer themes. Inspect and copy formatted raw JSON payloads for the active Manifest, Multi-Arch Image Index, and Image Config blob.
</td>
<td width="60%">
<img src="./docs/screenshots/light-theme.png" alt="Light theme and raw Manifest JSON viewer" width="100%" />
</td>
</tr>
</table>

---

## Performance, Pagination & Networking

- **Cursor-based Paged Pulls**: Fetches repositories (`50/page`) and tags (`30/page`) incrementally using OCI Distribution Spec pagination (`?n=...` + `Link: rel="next"`) with **Load more** controls — keeping large registries like Docker Hub and GHCR responsive.
- **Rate-Limit-Safe `HEAD` Tag Summaries**: Uses lightweight `HEAD /v2/<repo>/manifests/<tag>` requests to enrich tag lists without consuming Docker Hub `GET` pull rate limits; full manifests, layers, and configs are fetched on demand when inspecting a tag.
- **Proactive Bearer Token Caching**: Reuses scoped Bearer tokens across requests to avoid redundant `401` challenge round-trips.
- **Native System Proxy & HTTP/2**: Routes live registry traffic through Electron's Chromium `session.fetch` stack so macOS/Windows system proxies, PAC files, VPNs, and HTTP/2 multiplexing work automatically.

## Security & Credential Storage

- **Strict Electron Isolation**: Renderer runs with `contextIsolation: true`, `nodeIntegration: false`, and `sandbox: true`, communicating exclusively through a typed preload IPC bridge (`window.registryAPI`).
- **Encrypted Credentials at Rest**: Packaged builds encrypt registry passwords and tokens via OS Keychain / DPAPI / Secret Service (`safeStorage`). Unpackaged macOS development runs use an owner-only (`0600`) local **AES-256-GCM** key with in-memory session caching to avoid repeated unsigned-binary macOS Keychain prompts.
- **Cross-Origin Redirect Protection**: Automatically strips `Authorization` headers when following cross-origin blob/manifest redirects (such as S3, Cloudflare R2, or Azure Blob Storage).

## Getting Started

### Prerequisites

- **Node.js** 20+ (tested on Node 22)
- **npm** 10+

### Install & Run

```bash
# Clone the repository
git clone https://github.com/Jeffreyyao/registry-desktop.git
cd registry-desktop

# Install dependencies
npm install

# Start in development mode (Vite HMR + Electron)
npm run dev
```

### Build & Test

```bash
# Run unit and integration tests (Vitest)
npm test

# Type-check and compile production bundles
npm run build

# Launch the built Electron app
npm start
```

> **Built-in Demo Sandboxes**: On first launch, Registry Desktop includes two local demo registries — **Acme Staging (Deletable)** and **Acme Production (Read-only)** — so you can explore multi-arch inspection, domain switching, and delete protection immediately without needing a live private registry.

## Architecture

```text
registry-desktop/
├── assets/                   # macOS .icns & 1024px transparent PNG app icon
├── docs/screenshots/         # Native macOS screenshots used in README
├── src/
│   ├── main/
│   │   ├── index.ts          # Electron main process, session.fetch transport & IPC
│   │   ├── registry-client.ts# Docker Registry v2 / OCI client (auth, pagination, delete)
│   │   ├── store.ts          # Encrypted registry & credential store (safeStorage + AES-256-GCM)
│   │   ├── window-state.ts   # Persistent window bounds & multi-display clamping
│   │   └── demo-registry.ts  # Built-in interactive demo registries
│   ├── preload/
│   │   └── index.ts          # Sandboxed contextBridge API (window.registryAPI)
│   ├── shared/
│   │   ├── types.ts          # Shared TypeScript contracts
│   │   └── format.ts         # Digest, byte, platform & pull-command formatters
│   └── renderer/
│       ├── App.tsx           # Workspace state, pane resize persistence & race-free loaders
│       └── components/       # TopToolbar, RepositorySidebar, TagListPane, ImageInspector, Modals
└── package.json
```

## License

MIT © [Zhixing Jeffrey Yao](https://github.com/Jeffreyyao) — see [LICENSE](./LICENSE) for details.
