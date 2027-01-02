#!/usr/bin/env node
// Makes build/doe-<version>-linux-<arch>.tar.gz, on the system it is for. docs/linux.md says what it needs.
import { execFileSync } from 'node:child_process'
import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

if (process.platform !== 'linux') throw new Error('Run this on Linux: node tools/linux/package.mjs')
if (!process.env.BLOOD_CC) throw new Error('BLOOD_CC is not set. Run: sh tools/linux/setup.sh')
const root = join(dirname(fileURLToPath(import.meta.url)), '../..')
const version = readFileSync(join(root, 'VERSION'), 'utf8').trim()
const arch = { arm64: 'arm64', x64: 'x86_64' }[process.arch]
if (!arch) throw new Error(`Doe is not made for ${process.arch}`)
const name = `doe-${version}-linux-${arch}`, out = join(root, 'build', name)
const run = (cmd, args) => execFileSync(cmd, args, { cwd: root, env: { ...process.env, BLOOD_TOOLCHAIN: '0.0.30' }, stdio: ['ignore', 'inherit', 'inherit'] })
const put = (from, to) => { mkdirSync(dirname(join(out, to)), { recursive: true }); copyFileSync(join(root, from), join(out, to)) }

rmSync(out, { recursive: true, force: true })
mkdirSync(join(out, 'bin'), { recursive: true })
run('blood', ['build', 'doe.cli.main', '-o', join(out, 'bin/doe'), '--release'])
run('blood', ['build', 'doe.app.main', '-o', join(out, 'bin/doe-app'), '--release'])
for (const face of ['Regular', 'Bold', 'Italic']) put(`app/fonts/OpenMono-${face}.ttf`, `share/doe/fonts/OpenMono-${face}.ttf`)
put('install.sh', 'share/doe/update.sh')
put('art/brand/doe-icon.svg', 'share/icons/hicolor/scalable/apps/doe.svg')
put('tools/linux/doe.desktop', 'share/applications/doe.desktop')
for (const [from, to] of Object.entries({
  LICENSE: 'doe', 'app/fonts/OpenMono-OFL.txt': 'openmono', 'art/icons/LICENSE': 'lucide', 'script/quickjs/LICENSE': 'quickjs',
  'tools/linux/licenses/blood.txt': 'blood', 'tools/linux/licenses/wgpu-native.txt': 'wgpu-native',
})) put(from, `share/licenses/doe/${to}.txt`)
writeFileSync(join(out, 'install.sh'), readFileSync(join(root, 'tools/linux/install.sh'), 'utf8').replace('@ARCH@', arch), { mode: 0o755 })
run('tar', ['--sort=name', '--owner=0', '--group=0', '--numeric-owner', '-czf', `${out}.tar.gz`, '-C', join(root, 'build'), name])
console.log(`build/${name}.tar.gz`)
