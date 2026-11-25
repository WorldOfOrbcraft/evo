import { readFile } from 'node:fs/promises'

const productionProof = 'https://evo-lovat.vercel.app/evo/deployment.json'

function artifactIdentity({ sha256, packagedAt }) {
  const time = Date.parse(packagedAt)
  if (!/^[a-f0-9]{64}$/.test(sha256) || !Number.isFinite(time)) {
    throw new Error('Invalid artifact digest or packaging timestamp')
  }
  return { sha256, time }
}

try {
  const candidate = artifactIdentity(JSON.parse(await readFile('deployment-artifact.json', 'utf8')))
  const response = await fetch(productionProof, { cache: 'no-store', signal: AbortSignal.timeout(10_000) })
  if (!response.ok) throw new Error(`Production deployment descriptor returned HTTP ${response.status}`)
  const production = artifactIdentity(await response.json())
  if (candidate.sha256 !== production.sha256 && candidate.time > production.time) {
    console.log('Build a newer Evo artifact')
    process.exitCode = 1
  } else {
    console.log('Skip unchanged or older Evo artifact')
  }
} catch (error) {
  console.error(`Skip Evo build until the artifact can be verified: ${error.message}`)
}
