import fs from 'node:fs'
import path from 'node:path'

const SERVICE_URL_PREFIX =
  'https://github.com/clash-verge-rev/clash-verge-service-ipc/releases/download'

function findInlineVersion(manifest) {
  const dependency = manifest
    .split(/\r?\n/)
    .find((line) => line.trimStart().startsWith('clash_verge_service_ipc ='))
  return dependency?.match(/\bversion\s*=\s*"([^"]+)"/)?.[1]
}

export function resolveServiceRelease(cargoManifest, host, platform) {
  let packageVersion = findInlineVersion(cargoManifest)
  if (!packageVersion) {
    try {
      packageVersion = findInlineVersion(
        fs.readFileSync(path.join(process.cwd(), 'Cargo.toml'), 'utf8'),
      )
    } catch {
      // fall through to the error below
    }
  }
  if (!packageVersion) {
    throw new Error(
      'clash_verge_service_ipc dependency must declare an inline version',
    )
  }

  const version = `v${packageVersion}`
  const archiveExt = platform === 'win32' ? 'zip' : 'tar.gz'
  const archiveFile = `clash-verge-service-ipc-${version}-${host}.${archiveExt}`
  return {
    version,
    archiveFile,
    downloadURL: `${SERVICE_URL_PREFIX}/${version}/${archiveFile}`,
  }
}
