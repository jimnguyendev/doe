#!/usr/bin/env node
// Builds libcurl, zlib and brotli with vcpkg and puts them in wire/windows/vcpkg, where the build looks for them.
import { execFileSync } from 'node:child_process'
import { copyFileSync, cpSync, existsSync, mkdirSync, rmSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

if (process.platform !== 'win32') throw new Error('Run this on Windows: node tools/windows/setup.mjs')
const here = dirname(fileURLToPath(import.meta.url)), root = join(here, '../..')
const vcpkg = process.env.VCPKG_ROOT || process.env.VCPKG_INSTALLATION_ROOT
if (!vcpkg) throw new Error('VCPKG_ROOT is not set. It is the folder of vcpkg.')
const build = join(root, 'build/vcpkg'), triplet = 'x64-windows-doe', to = join(root, 'wire/windows/vcpkg')

execFileSync(join(vcpkg, 'vcpkg.exe'), ['install', `--triplet=${triplet}`, `--host-triplet=${triplet}`, `--overlay-triplets=${join(here, 'triplets')}`,
  `--x-manifest-root=${here}`, `--x-install-root=${build}`], { stdio: 'inherit' })

// zlib gives its static library another name from one version to the next.
const libs = { libcurl: ['libcurl'], nghttp2: ['nghttp2'], zlib: ['zlib', 'zs', 'zlibstatic'], brotlidec: ['brotlidec'], brotlicommon: ['brotlicommon'] }
rmSync(to, { recursive: true, force: true })
mkdirSync(join(to, 'lib'), { recursive: true })
cpSync(join(build, triplet, 'include'), join(to, 'include'), { recursive: true })
for (const [name, known] of Object.entries(libs)) {
  const from = known.map(n => join(build, triplet, 'lib', `${n}.lib`)).find(existsSync)
  if (!from) throw new Error(`vcpkg made no ${name}.lib`)
  copyFileSync(from, join(to, 'lib', `${name}.lib`))
}
mkdirSync(join(to, 'licenses'))
for (const port of ['curl', 'nghttp2', 'zlib', 'brotli']) copyFileSync(join(build, triplet, 'share', port, 'copyright'), join(to, 'licenses', `${port}.txt`))
console.log('wire/windows/vcpkg is ready')
