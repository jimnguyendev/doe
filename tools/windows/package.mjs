#!/usr/bin/env node
// Makes build/doe-<version>-windows-x86_64.zip, on Windows. docs/windows.md says what it needs.
import { execFileSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

if (process.platform !== 'win32' || process.arch !== 'x64') throw new Error('Run this on Windows on x86-64: node tools/windows/package.mjs')
const root = join(dirname(fileURLToPath(import.meta.url)), '../..')
if (!existsSync(join(root, 'wire/windows/vcpkg'))) throw new Error('The C libraries are missing. Run: node tools/windows/setup.mjs')
const version = readFileSync(join(root, 'VERSION'), 'utf8').trim()
const name = `doe-${version}-windows-x86_64`, out = join(root, 'build', name)
const run = (cmd, args) => execFileSync(cmd, args, { cwd: root, env: { ...process.env, BLOOD_TOOLCHAIN: '0.0.30' }, stdio: ['ignore', 'inherit', 'inherit'] })
const put = (from, to) => { mkdirSync(dirname(join(out, to)), { recursive: true }); copyFileSync(join(root, from), join(out, to)) }

rmSync(out, { recursive: true, force: true })
rmSync(`${out}.zip`, { force: true })
mkdirSync(join(out, 'bin'), { recursive: true })
run('blood', ['build', 'doe.cli.main', '-o', join(out, 'bin/doe.exe'), '--release'])
run('blood', ['build', 'doe.app.main', '-o', join(out, 'bin/doe-app.exe'), '--release'])
for (const face of ['Regular', 'Bold', 'Italic']) put(`app/fonts/OpenMono-${face}.ttf`, `share/doe/fonts/OpenMono-${face}.ttf`)
for (const [from, to] of Object.entries({
  LICENSE: 'doe', 'app/fonts/OpenMono-OFL.txt': 'openmono', 'art/icons/LICENSE': 'lucide', 'script/quickjs/LICENSE': 'quickjs', 'tools/linux/licenses/blood.txt': 'blood',
})) put(from, `share/licenses/doe/${to}.txt`)
for (const file of readdirSync(join(root, 'wire/windows/vcpkg/licenses'))) put(`wire/windows/vcpkg/licenses/${file}`, `share/licenses/doe/${file}`)
put('tools/windows/install.ps1', 'install.ps1')
// The tar of Windows writes zip files. The one that comes with Git does not.
run(join(process.env.SystemRoot, 'System32/tar.exe'), ['-a', '-cf', `${out}.zip`, '-C', join(root, 'build'), name])
console.log(`build/${name}.zip`)
