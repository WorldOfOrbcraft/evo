/// <reference lib="webworker" />

import * as arrow from 'apache-arrow'
import { BROWSER_RUNTIME, ConsoleLogger, LogLevel, ResultStreamIterator, createDuckDB, getJsDelivrBundles, type DuckDBBindings, type DuckDBConnection } from '@duckdb/duckdb-wasm/browser-blocking'
import { serveWorkerRpc } from '@dajiaohuang/orbcraft/render/worker'

type JsonRow = Record<string, unknown>

/** Tables a query reads. Omitted fields keep the worker's current table. */
interface SqlTables {
  occurrences?: { json: string } | { empty: true }
  userData?: string
}
export type SqlRequest =
  | { kind: 'init'; mainModule?: string }
  | ({ kind: 'query'; sql: string; limit: number } & SqlTables)
  | ({ kind: 'parquet'; sql: string; extensionUrl?: string } & SqlTables)
  /** Answers once every earlier request, including a cancelled query, has stopped. */
  | { kind: 'ping' }
export interface SqlQueryResult { columns: string[]; rows: JsonRow[] }
export type SqlResponse = SqlQueryResult | Uint8Array | null

const OCCURRENCE_COLUMNS = `occurrence_id VARCHAR, accepted_name VARCHAR, identified_name VARCHAR, taxon_id VARCHAR,
  interval VARCHAR, period VARCHAR, early_age_ma DOUBLE, late_age_ma DOUBLE,
  country VARCHAR, state_or_region VARCHAR, collection_id VARCHAR, formation VARCHAR,
  member VARCHAR, environment VARCHAR, package_id VARCHAR, modern_lng DOUBLE,
  modern_lat DOUBLE, paleo_lng DOUBLE, paleo_lat DOUBLE, reference_id VARCHAR`

let bindings: DuckDBBindings | undefined
let connection: DuckDBConnection | undefined
let parquetLoaded = false

function cancelled(signal: AbortSignal): never {
  throw signal.reason ?? new DOMException('SQL cancelled.', 'AbortError')
}

// DuckDB runs a pending query in slices of its polling interval. Yielding a
// macrotask between slices lets the cancel message arrive; the query is then
// interrupted inside the engine instead of running on unobserved.
async function run(sql: string, signal: AbortSignal): Promise<arrow.Table> {
  const db = bindings!
  return connection!.useUnsafe(async (_, conn) => {
    let header = db.startPendingQuery(conn, sql, false)
    while (header === null) {
      await new Promise(resolve => setTimeout(resolve, 0))
      if (signal.aborted) {
        db.cancelPendingQuery(conn)
        cancelled(signal)
      }
      header = db.pollPendingQuery(conn)
    }
    return new arrow.Table(arrow.RecordBatchReader.from(new ResultStreamIterator(db, conn, header)))
  })
}

async function importRows(name: string, json: string, signal: AbortSignal) {
  const file = `${name}-${crypto.randomUUID()}.json`
  bindings!.registerFileText(file, json)
  try {
    await run(`DROP TABLE IF EXISTS ${name}`, signal)
    connection!.insertJSONFromPath(file, { name, schema: 'main' })
  } finally {
    bindings!.dropFile(file)
  }
}

async function prepareTables(tables: SqlTables, signal: AbortSignal) {
  if (tables.occurrences) {
    if ('json' in tables.occurrences) await importRows('occurrences', tables.occurrences.json, signal)
    else {
      await run('DROP TABLE IF EXISTS occurrences', signal)
      await run(`CREATE TABLE occurrences (${OCCURRENCE_COLUMNS})`, signal)
    }
  }
  if (tables.userData !== undefined) {
    if (tables.userData !== '[]') await importRows('user_data', tables.userData, signal)
    else {
      await run('DROP TABLE IF EXISTS user_data', signal)
      await run('CREATE TABLE user_data (entity_id VARCHAR, note VARCHAR)', signal)
    }
  }
}

function jsonValue(value: unknown): unknown {
  if (typeof value === 'bigint') return value <= BigInt(Number.MAX_SAFE_INTEGER) && value >= BigInt(Number.MIN_SAFE_INTEGER) ? Number(value) : value.toString()
  if (Array.isArray(value)) return value.map(jsonValue)
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([key, child]) => [key, jsonValue(child)]))
  return value
}

async function init(mainModule: string | undefined) {
  if (bindings) return
  // Native builds pass the bundled MVP module; hosted builds use the pinned CDN modules.
  const bundles = mainModule ? { mvp: { mainModule, mainWorker: '' } } : getJsDelivrBundles()
  const db = await createDuckDB(bundles, new ConsoleLogger(LogLevel.WARNING), BROWSER_RUNTIME)
  await db.instantiate(() => undefined)
  connection = db.connect()
  bindings = db
}

async function handle(request: SqlRequest, signal: AbortSignal): Promise<SqlResponse> {
  if (request.kind === 'ping') return null
  if (request.kind === 'init') return init(request.mainModule).then(() => null)
  if (!bindings) throw new Error('SQL engine is not initialised.')
  if (signal.aborted) cancelled(signal)
  await prepareTables(request, signal)
  if (request.kind === 'query') {
    const table = await run(`SELECT * FROM (${request.sql}) AS evo_user_query LIMIT ${request.limit}`, signal)
    return {
      columns: table.schema.fields.map(field => field.name),
      rows: table.toArray().map(row => jsonValue(row.toJSON()) as JsonRow),
    }
  }
  if (request.extensionUrl && !parquetLoaded) {
    // DuckDB derives the extension entry point from the final path name.
    // The fragment preserves that name while fetching the same blob bytes.
    await run(`LOAD '${request.extensionUrl}#/parquet.duckdb_extension.wasm'`, signal)
    parquetLoaded = true
  }
  const output = `evo-sql-${crypto.randomUUID()}.parquet`
  try {
    await run(`COPY (${request.sql}) TO '${output}' (FORMAT parquet, COMPRESSION zstd)`, signal)
    return bindings.copyFileToBuffer(output)
  } finally {
    bindings.dropFile(output)
  }
}

// Requests run one at a time, so a ping settles only after a cancelled query
// has actually left the engine.
let queue: Promise<unknown> = Promise.resolve()
serveWorkerRpc<SqlRequest, SqlResponse>((request, { signal }) => {
  const result = queue.then(() => handle(request, signal))
  queue = result.catch(() => undefined)
  return result
}, { transfer: result => result instanceof Uint8Array ? [result.buffer] : [] })
