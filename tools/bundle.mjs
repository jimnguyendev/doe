#!/usr/bin/env node
import { execFileSync } from 'node:child_process'
import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..'), out = join(root, 'build/Doe.app/Contents')
const release = process.argv.includes('--debug') ? [] : ['--release']
const env = { ...process.env, BLOOD_TOOLCHAIN: '0.0.30' }
const run = (cmd, args) => execFileSync(cmd, args, { cwd: root, env, stdio: ['ignore', 'inherit', 'inherit'] })
const version = readFileSync(join(root, 'VERSION'), 'utf8').trim()

mkdirSync(join(root, 'build'), { recursive: true })
run('blood', ['build', 'doe.app.main', '-o', 'build/doe-app', ...release])
run('blood', ['build', 'doe.cli.main', '-o', 'build/doe', ...release])
rmSync(join(root, 'build/Doe.app'), { recursive: true, force: true })
mkdirSync(join(out, 'MacOS'), { recursive: true })
mkdirSync(join(out, 'Resources'), { recursive: true })
// macOS volumes ignore case, so the two programs need names that differ by more than that.
copyFileSync(join(root, 'build/doe-app'), join(out, 'MacOS/DoeApp'))
copyFileSync(join(root, 'build/doe'), join(out, 'Resources/doe'))
mkdirSync(join(out, 'Resources/fonts'))
for (const f of ['OpenMono-Regular.ttf', 'OpenMono-Bold.ttf', 'OpenMono-Italic.ttf', 'OpenMono-OFL.txt']) copyFileSync(join(root, 'app/fonts', f), join(out, 'Resources/fonts', f))
copyFileSync(join(root, 'art/brand/Doe.icns'), join(out, 'Resources/Doe.icns'))
copyFileSync(join(root, 'install.sh'), join(out, 'Resources/install.sh'))
mkdirSync(join(out, 'Resources/licenses'))
for (const [from, to] of [['LICENSE', 'doe'], ['tools/linux/licenses/blood.txt', 'blood']]) copyFileSync(join(root, from), join(out, 'Resources/licenses', `${to}.txt`))
writeFileSync(join(out, 'Info.plist'), `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>CFBundleName</key><string>Doe</string>
<key>CFBundleDisplayName</key><string>Doe</string>
<key>CFBundleIdentifier</key><string>dev.doe.app</string>
<key>CFBundleExecutable</key><string>DoeApp</string>
<key>CFBundleIconFile</key><string>Doe</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>CFBundleShortVersionString</key><string>${version}</string>
<key>CFBundleVersion</key><string>${version}</string>
<key>LSMinimumSystemVersion</key><string>15.0</string>
<key>ATSApplicationFontsPath</key><string>fonts</string>
<key>NSHighResolutionCapable</key><true/>
<key>NSSupportsAutomaticGraphicsSwitching</key><true/>
<key>LSEnvironment</key><dict><key>MallocLargeCache</key><string>0</string></dict>
</dict></plist>
`)
run('codesign', ['--force', '--sign', '-', join(root, 'build/Doe.app')])
console.log('build/Doe.app')
if (process.argv.includes('--zip')) {
  const zip = `build/doe-${version}-mac-${{ arm64: 'arm64', x64: 'x86_64' }[process.arch]}.zip`
  rmSync(join(root, zip), { force: true })
  run('ditto', ['-c', '-k', '--norsrc', '--noextattr', '--keepParent', 'build/Doe.app', zip])
  console.log(zip)
}
