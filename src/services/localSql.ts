import { IdleResource } from '@dajiaohuang/orbcraft/data/cache'
import { Admission, deadlineSignal, raceAbort } from '@dajiaohuang/orbcraft/data/concurrency'
import { fetchVerified } from '@dajiaohuang/orbcraft/data/verified'
import { WorkerRpc } from '@dajiaohuang/orbcraft/render/worker'
import type { FossilOccurrence } from '../types'
import { resolvePeriodInfo } from './geology'
import { sqlTextAndCode } from '../utils/sqlText'
import type { SqlQueryResult, SqlRequest, SqlResponse } from '../workers/sql.worker'

type JsonRow = Record<string, unknown>

export interface LocalSqlResult {
  columns: string[]
  rows: JsonRow[]
  elapsedMs: number
  truncated: boolean
}

const MAX_SQL_LENGTH = 20_000
const MAX_PREVIEW_ROWS = 500
// Bounds the bundled engine files of native builds (the wasm is about 40 MB).
const BUNDLED_SQL_MAX_BYTES = 128 * 1024 * 1024
// How long a cancelled query may take to leave the engine before its worker is terminated.
const CANCEL_GRACE_MS = 2_000
const nativeApp = import.meta.env.VITE_NATIVE_APP === 'true'
// The worker owns DuckDB and runs it in-thread, so a cancel message interrupts
// the running query and the engine keeps its tables for the next one.
interface SqlRuntime {
  rpc: WorkerRpc<SqlRequest, SqlResponse>
  records?: readonly FossilOccurrence[]
  userJson?: string
  parquetLoaded?: boolean
}
export interface LocalSqlOptions {
  signal?: AbortSignal
  timeoutMs?: number
}
// One SQL operation at a time, in call order.
const operations = new Admission(1)
const EMPTY_ROWS: JsonRow[] = []

export function validateReadOnlySql(sql: string): string {
  if (sql.length > MAX_SQL_LENGTH) throw new Error(`SQL is limited to ${MAX_SQL_LENGTH.toLocaleString()} characters.`)
  const { text, code } = sqlTextAndCode(sql)
  const trailingSemicolon = text.search(/;\s*$/)
  const executable = trailingSemicolon < 0 ? code : code.slice(0, trailingSemicolon)
  if (!/^\s*(select|with)\b/i.test(executable)) throw new Error('Only SELECT or WITH queries are allowed in the local workspace.')
  if (executable.includes(';')) throw new Error('Run one read-only SQL statement at a time.')
  if (/\b(insert|update|delete|drop|alter|create|copy|export|import|install|load|attach|detach|call|pragma|vacuum)\b/i.test(executable)) {
    throw new Error('Mutating, file-writing and extension-management SQL is disabled.')
  }
  return (trailingSemicolon < 0 ? text : text.slice(0, trailingSemicolon)).trim()
}

function finiteNumber(value: unknown): number | null {
  if (typeof value !== 'number' && typeof value !== 'string') return null
  if (typeof value === 'string' && !value.trim()) return null
  const number = Number(value)
  return Number.isFinite(number) ? number : null
}

export function fossilsForSql(records: readonly FossilOccurrence[]): JsonRow[] {
  return records.map((record) => {
    const early = finiteNumber(record.eag)
    const late = finiteNumber(record.lag)
    return {
    occurrence_id: record.oid,
    accepted_name: record.tna || null,
    identified_name: record.idn || null,
    taxon_id: record.tid || null,
    interval: record.oei || null,
    period: early === null || late === null ? null : resolvePeriodInfo((early + late) / 2)?.name ?? null,
    early_age_ma: early,
    late_age_ma: late,
    country: record.cc2 || null,
    state_or_region: record.stp || null,
    collection_id: record.cid || null,
    formation: record.formation || null,
    member: record.member || null,
    environment: record.paleoenvironment || null,
    package_id: record.packageId || null,
    modern_lng: finiteNumber(record.lng),
    modern_lat: finiteNumber(record.lat),
    paleo_lng: finiteNumber(record.paleolng),
    paleo_lat: finiteNumber(record.paleolat),
    reference_id: record.referenceId || null,
  } })
}

async function createRuntime(): Promise<SqlRuntime> {
  const rpc = new WorkerRpc<SqlRequest, SqlResponse>({
    create: () => new Worker(new URL('../workers/sql.worker.ts', import.meta.url), { type: 'module' }),
    // A crashed worker loses DuckDB and its tables, so the next query creates a new engine.
    workerError: event => {
      void engines.dispose()
      return new Error(event.message || 'The SQL engine stopped unexpectedly.')
    },
  })
  let mainModule: string | undefined
  try {
    if (nativeApp) {
      const wasm = await fetchVerified({ url: new URL('sql/duckdb-mvp.wasm', document.baseURI).href }, {
        maximumBytes: BUNDLED_SQL_MAX_BYTES, createError: () => new Error('Bundled SQL engine is unavailable. Reinstall this application build.'),
      })
      // Blob URLs work in both Android HTTPS and iOS capacitor:// workers;
      // the engine never has to fetch a custom-scheme URL from its own worker.
      mainModule = URL.createObjectURL(new Blob([wasm], { type: 'application/wasm' }))
    }
    await rpc.call({ kind: 'init', mainModule })
    return { rpc }
  } catch (error) {
    release({ rpc })
    throw error
  } finally {
    if (mainModule) URL.revokeObjectURL(mainModule)
  }
}

function release(engine: SqlRuntime) {
  engine.records = undefined
  engine.userJson = undefined
  engine.rpc.fail(new DOMException('SQL engine released.', 'AbortError'))
}

// The engine is created on first use and its worker terminated after two idle minutes.
const engines = new IdleResource<SqlRuntime>({ create: createRuntime, dispose: release, idleMs: 120_000 })

/** The tables the worker must replace before this query, and a commit for once it ran. */
function tablesFor(engine: SqlRuntime, records: readonly FossilOccurrence[], userRows: JsonRow[]) {
  // Lab result arrays are immutable snapshots. Replacing a result invalidates
  // this identity, while repeated SQL and export share the prepared table.
  const occurrences = engine.records === records ? undefined
    : records.length ? { json: JSON.stringify(fossilsForSql(records)) } : { empty: true as const }
  const userJson = JSON.stringify(userRows)
  const userData = engine.userJson === userJson ? undefined : userJson
  // An interrupted import leaves the worker's tables unknown until a query succeeds.
  if (occurrences) engine.records = undefined
  if (userData !== undefined) engine.userJson = undefined
  return {
    tables: { occurrences, userData },
    commit() { engine.records = records; engine.userJson = userJson },
  }
}

function withRuntime<T>(work: (engine: SqlRuntime, signal: AbortSignal) => Promise<T>, options: LocalSqlOptions): Promise<T> {
  return operations.run(async () => {
    const deadline = deadlineSignal(options.timeoutMs ?? 30_000, { signal: options.signal })
    try {
      deadline.signal.throwIfAborted()
      const acquiring = engines.acquire()
      // A lease granted after cancellation is returned at once.
      void acquiring.then(lease => { if (deadline.signal.aborted) lease.release() }, () => undefined)
      const lease = await raceAbort(acquiring, deadline.signal)
      try {
        return await work(lease.value, deadline.signal)
      } catch (error) {
        // The cancel message stops the query between DuckDB's polling slices. A worker
        // that does not confirm within the grace period is stuck inside one, so it is
        // terminated and the next query starts a fresh engine.
        if (deadline.signal.aborted) {
          await lease.value.rpc.call({ kind: 'ping' }, { timeoutMs: CANCEL_GRACE_MS }).catch(() => engines.dispose())
        }
        throw error
      } finally {
        lease.release()
      }
    } catch (error) {
      if (!deadline.signal.aborted) throw error
      throw options.signal?.aborted
        ? new DOMException('SQL cancelled.', 'AbortError')
        : new Error('SQL exceeded its time limit and was stopped; run a smaller query.')
    } finally {
      deadline.clear()
    }
  })
}

export function runLocalSql(sql: string, records: readonly FossilOccurrence[], userRows: JsonRow[] = EMPTY_ROWS, options: LocalSqlOptions = {}): Promise<LocalSqlResult> {
  const query = validateReadOnlySql(sql)
  return withRuntime(async (engine, signal) => {
    const startedAt = performance.now()
    const { tables, commit } = tablesFor(engine, records, userRows)
    const result = await engine.rpc.call({ kind: 'query', sql: query, limit: MAX_PREVIEW_ROWS + 1, ...tables }, { signal }) as SqlQueryResult
    commit()
    return {
      columns: result.columns,
      rows: result.rows.slice(0, MAX_PREVIEW_ROWS),
      elapsedMs: performance.now() - startedAt,
      truncated: result.rows.length > MAX_PREVIEW_ROWS,
    }
  }, options)
}

export function exportLocalSqlParquet(sql: string, records: readonly FossilOccurrence[], userRows: JsonRow[] = EMPTY_ROWS, options: LocalSqlOptions = {}): Promise<Uint8Array> {
  const query = validateReadOnlySql(sql)
  return withRuntime(async (engine, signal) => {
    const { tables, commit } = tablesFor(engine, records, userRows)
    let extensionUrl: string | undefined
    if (nativeApp && !engine.parquetLoaded) {
      const extension = await raceAbort(fetchVerified({ url: new URL('sql/parquet.duckdb_extension.wasm', document.baseURI).href }, {
        maximumBytes: BUNDLED_SQL_MAX_BYTES, createError: () => new Error('Bundled Parquet extension is unavailable. Reinstall this application build.'),
      }), signal)
      extensionUrl = URL.createObjectURL(new Blob([extension], { type: 'application/wasm' }))
    }
    try {
      const bytes = await engine.rpc.call({ kind: 'parquet', sql: query, extensionUrl, ...tables }, { signal }) as Uint8Array
      commit()
      if (extensionUrl) engine.parquetLoaded = true
      return bytes
    } finally {
      if (extensionUrl) URL.revokeObjectURL(extensionUrl)
    }
  }, options)
}
