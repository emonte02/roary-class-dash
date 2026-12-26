import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

process.chdir(fileURLToPath(new URL('..', import.meta.url)))
const repo = 'emonte02/virtual-fiu'
const name = '@fiu/virtual-campus'
const lock = () => JSON.parse(readFileSync('package-lock.json')).packages['node_modules/' + name]

// Resolve main once so the checksums and npm archive always come from the same commit.
const [revision] = execFileSync(
  'git',
  ['ls-remote', '--exit-code', 'https://github.com/' + repo + '.git', 'refs/heads/main'],
  { encoding: 'utf8' },
).split(/\s/)
if (!/^[a-f0-9]{40}$/.test(revision)) throw Error('Invalid Virtual FIU commit')
const base = `https://raw.githubusercontent.com/${repo}/${revision}`
const response = await fetch(base + '/SHA512SUMS')
if (!response.ok) throw Error('Could not fetch campus checksums: ' + response.status)
const digest = (await response.text()).match(/^([a-f0-9]{128})  campus\.tgz$/m)?.[1]
if (!digest) throw Error('Missing campus checksum')
const integrity = 'sha512-' + Buffer.from(digest, 'hex').toString('base64')

if (lock().integrity === integrity) {
  console.log('Campus package is already current.')
} else {
  const url = base + '/campus.tgz'
  execFileSync(
    'npm',
    ['install', '--package-lock-only', '--ignore-scripts', '--no-audit', '--no-fund', name + '@' + url],
    { stdio: 'inherit' },
  )
  const updated = lock()
  if (updated.resolved !== url || updated.integrity !== integrity)
    throw Error('Campus package does not match release')
  console.log(`Pinned ${name} ${updated.version} from ${revision}`)
}
