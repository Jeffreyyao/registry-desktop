#!/usr/bin/env node
'use strict'

/**
 * Patches the local macOS dev Electron.app bundle (inside node_modules) so that
 * macOS Dock hover tooltips and the bold top-left Application Menu show
 * "Registry Desktop" and the custom app icon even in unpackaged dev/start runs.
 */

if (process.platform !== 'darwin') {
  process.exit(0)
}

const fs = require('node:fs')
const path = require('node:path')
const { execFileSync } = require('node:child_process')

const rootDir = path.resolve(__dirname, '..')
const electronApp = path.join(rootDir, 'node_modules', 'electron', 'dist', 'Electron.app')
const infoPlist = path.join(electronApp, 'Contents', 'Info.plist')
const targetIcns = path.join(electronApp, 'Contents', 'Resources', 'electron.icns')
const sourceIcns = path.join(rootDir, 'assets', 'icon.icns')

if (!fs.existsSync(infoPlist)) {
  process.exit(0)
}

try {
  // Update CFBundleName & CFBundleDisplayName to "Registry Desktop"
  execFileSync('/usr/libexec/PlistBuddy', ['-c', 'Set :CFBundleName Registry Desktop', infoPlist])
  execFileSync('/usr/libexec/PlistBuddy', [
    '-c',
    'Set :CFBundleDisplayName Registry Desktop',
    infoPlist,
  ])

  // Copy custom .icns into the dev Electron.app bundle
  if (fs.existsSync(sourceIcns)) {
    fs.copyFileSync(sourceIcns, targetIcns)
  }

  // Ad-hoc re-sign Electron.app so Apple Silicon macOS accepts the updated Info.plist cleanly
  execFileSync('/usr/bin/codesign', ['--force', '--sign', '-', electronApp], {
    stdio: 'ignore',
  })

  // Touch bundle mtime so LaunchServices picks up the updated metadata
  const now = new Date()
  fs.utimesSync(electronApp, now, now)
  console.log('[patch-mac-dev-app] Patched dev Electron.app name & icon -> Registry Desktop')
} catch (err) {
  console.warn('[patch-mac-dev-app] Skipped patching dev Electron.app:', err.message)
}
