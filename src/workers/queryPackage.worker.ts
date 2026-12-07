/// <reference lib="webworker" />

import { zipSync } from 'fflate'
import { serveWorkerRpc } from '@dajiaohuang/orbcraft/render/worker'

/** `{id, files}` from the page's WorkerRpc; the archive is transferred back. */
export interface QueryPackageRequest { files: Record<string, Uint8Array> }

serveWorkerRpc<QueryPackageRequest, Uint8Array>(({ files }) => zipSync(files, { level: 6 }), {
  transfer: bytes => [(bytes as Uint8Array).buffer],
})
