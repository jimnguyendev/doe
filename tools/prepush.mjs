import { spawn, spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { constants, setPriority, tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const PACKAGES = ['core', 'wire', 'script', 'load', 'graph', 'proto', 'talk', 'cli', 'app']
const NOT_CHECKED = ':(exclude)docs'

const root = fileURLToPath(new URL('..', import.meta.url))
process.chdir(root)
// git sets GIT_DIR for a hook, and then every git that a check starts would work on this repo.
const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith('GIT_')))

const git = (...args) => spawnSync('git', args, { env, encoding: 'utf8' })
const said = (...args) => {
  const { status, stdout, stderr } = git(...args)
  if (status !== 0) refuse(`git ${args[0]}: ${stderr.trim()}`)
  return stdout.trim()
}

function refuse(why) {
  console.error(`pre-push: ${why}\npre-push: nothing was pushed. git push --no-verify pushes without the checks.`)
  process.exit(1)
}

function commitsToCheck(remote) {
  const commits = new Set()
  for (const line of readFileSync(0, 'utf8').split('\n').filter(Boolean)) {
    const pushed = line.split(' ')[1]
    if (/^0+$/.test(pushed)) continue
    const commit = said('rev-parse', `${pushed}^{commit}`)
    const isThere = said('for-each-ref', '--contains', commit, `refs/remotes/${remote}`) !== ''
    const hasCode = git('cat-file', '-e', `${commit}:workspace.blood`).status === 0
    if (!isThere && hasCode) commits.add(commit)
  }
  return commits
}

function refuseOtherFiles(commit) {
  const changed = said('diff', '--name-only', commit, '--', '.', NOT_CHECKED)
  const unknown = said('ls-files', '--others', '--exclude-standard', '--', '.', NOT_CHECKED)
  const files = [changed, unknown].filter(Boolean).join('\n')
  if (files) refuse(`the files in this folder are not those of ${commit.slice(0, 7)}, so a check would say nothing about it:\n${files}`)
}

function run(name, command, ...args) {
  const from = Date.now()
  return new Promise((done) => {
    const child = spawn(command, args, { env, stdio: ['ignore', 'pipe', 'pipe'] })
    let output = ''
    child.stdout.on('data', (part) => { output += part })
    child.stderr.on('data', (part) => { output += part })
    child.on('error', (error) => { output += error.message })
    child.on('close', (code) => {
      const passed = code === 0
      console.error(`${passed ? 'ok    ' : 'FAILED'} ${name}, ${Math.round((Date.now() - from) / 1000)} s`)
      if (!passed) console.error(output.trimEnd().split('\n').slice(-40).join('\n'))
      done(passed)
    })
  })
}

async function inTurn(steps) {
  let passed = true
  for (const step of steps) passed = await run(...step) && passed
  return passed
}

async function commandLine(folder) {
  const doe = join(folder, process.platform === 'win32' ? 'doe.exe' : 'doe')
  return await run('build', 'blood', 'build', 'doe.cli.main', '-o', doe)
    && run('e2e', process.execPath, 'cli/e2e.mjs', doe)
}

const commits = commitsToCheck(process.argv[2])
if (commits.size === 0) process.exit(0)
commits.forEach(refuseOtherFiles)

setPriority(constants.priority.PRIORITY_BELOW_NORMAL)
console.error('pre-push: running every check, which takes about a minute')
const folder = mkdtempSync(join(tmpdir(), 'doe-push-'))
const results = await Promise.all([
  commandLine(folder),
  inTurn([['check', 'blood', 'check'], ...PACKAGES.map((name) => [`test ${name}`, 'blood', 'test', `doe.${name}`])]),
  inTurn([['words', process.execPath, 'tools/words.mjs'], ['layers', process.execPath, 'app/tools/ui.mjs']]),
])
rmSync(folder, { recursive: true, force: true })
if (results.includes(false)) refuse('a check failed')
