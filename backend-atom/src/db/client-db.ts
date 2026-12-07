import {basicAuthFromEnv, createClient, RqliteError} from '@cubs/rqlite-client';
import {createLegacyTransport} from '@cubs/rqlite-client/compat';
import {fileURLToPath} from 'node:url';
import {schema, schemaRegistry} from './rqlite.generated.js';

const databaseUrl = process.env.DATABASE_URL?.trim();
if (!databaseUrl) throw new Error('DATABASE_URL is required');
const databaseAuth = basicAuthFromEnv('DATABASE_USERNAME', 'DATABASE_PASSWORD');
if (process.env.NODE_ENV === 'production' && !databaseAuth) throw new Error('Production database credentials are required');

export const db = createClient({
  schema,
  connection: {url: databaseUrl, ...(databaseAuth ? {auth: databaseAuth} : {})},
  migrations: {directory: fileURLToPath(new URL('./migrations', import.meta.url))},
});
export const client = db;
export {schemaRegistry};

// Os repositories do Cub's usam o executor do pacote para as guardas
// transacionais de domínio. A conexão continua centralizada neste arquivo.
const transport = createLegacyTransport(db.sql);
type LegacyTransport = ReturnType<typeof createLegacyTransport>;

export const rqlite: LegacyTransport['rqlite'] = transport.rqlite;
const sql: LegacyTransport['sql'] = transport.sql;
export default sql;

export {parseRqliteResults} from '@cubs/rqlite-client/compat';

/**
 * Guarda transacional: num batch com `transaction: true`, aborta tudo quando
 * a escrita anterior não alterou nenhuma linha. O INSERT viola o CHECK de
 * `pages.id` (26 caracteres) apenas quando `changes() = 0`.
 */
export const WRITE_GUARD_SQL = "INSERT INTO pages (id, owner_id) SELECT '!', NULL WHERE changes() = 0";

/** Marcador posicional substituído por `WRITE_GUARD_SQL` em `sqlBatch`. */
export const requirePreviousWrite: [string] = ['/* cubs:require-write */'];

export class WriteConflict extends Error {
  constructor() {
    super('The guarded database write did not match any rows');
  }
}

function isWriteGuard(statement: RqliteStatement): boolean {
  return statement === requirePreviousWrite
    || (Array.isArray(statement) && statement.length === 1 && statement[0] === requirePreviousWrite[0]);
}

type BatchMode = 'query' | 'execute' | 'request';
type BatchOptions = { transaction?: boolean };
type BatchResult<T> = T[] | boolean;

/**
 * Batch posicional sobre o transporte rqlite. Cada `requirePreviousWrite` vira
 * a guarda SQL e sua posição responde `true`; se a guarda disparar, o rqlite
 * reverte o batch inteiro e o erro vira `WriteConflict`.
 */
export function sqlBatch(statements: readonly RqliteStatement[], mode: 'execute', options?: BatchOptions): Promise<boolean[]>;
export function sqlBatch<T>(statements: readonly RqliteStatement[], mode: 'query', options?: BatchOptions): Promise<T[][]>;
export function sqlBatch<T>(statements: readonly RqliteStatement[], mode: 'request', options?: BatchOptions): Promise<BatchResult<T>[]>;
export async function sqlBatch<T>(statements: readonly RqliteStatement[], mode: BatchMode, options?: BatchOptions): Promise<BatchResult<T>[]> {
  const guards = new Set<number>();
  const wire = statements.map((statement, index) => {
    if (!isWriteGuard(statement)) return statement;
    guards.add(index);
    return [WRITE_GUARD_SQL];
  });
  if (guards.size && !options?.transaction) throw new Error('Write guards require a transactional batch');
  try {
    const results = await rqlite<T>(wire, mode, options);
    return results.map((result, index) => guards.has(index) ? true : result);
  } catch (error) {
    if (error instanceof RqliteError && error.statementIndex !== undefined && guards.has(error.statementIndex)) {
      throw new WriteConflict();
    }
    throw error;
  }
}

/**
 * Converte `YYYY-MM-DD HH:MM:SS[.fff]` (CURRENT_TIMESTAMP do SQLite, em UTC)
 * para o mesmo formato de `Date#toISOString`, usado pelos DTOs e cursores.
 */
export function isoTimestamp(value: string): string;
export function isoTimestamp(value: string | null): string | null;
export function isoTimestamp(value: string | null): string | null {
  if (value == null) return null;
  if (!/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}(\.\d+)?$/.test(value)) return value;
  const date = new Date(`${value.replace(' ', 'T')}Z`);
  return Number.isNaN(date.getTime()) ? value : date.toISOString();
}

/** Formato de CURRENT_TIMESTAMP, para comparar texto com texto no SQLite. */
export function sqlTimestamp(value: Date | string): string {
  const date = typeof value === 'string' ? new Date(value) : value;
  return date.toISOString().replace('T', ' ').slice(0, 19);
}
