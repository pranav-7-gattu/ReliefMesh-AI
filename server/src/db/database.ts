import { AsyncLocalStorage } from 'node:async_hooks';
import type { DatabaseSync, SQLInputValue, StatementResultingChanges } from 'node:sqlite';
import type { Pool, PoolClient, QueryResult } from 'pg';

export type MaybePromise<T> = T | Promise<T>;

export interface DbStatement {
  get<T extends Record<string, unknown> = Record<string, unknown>>(
    ...params: unknown[]
  ): MaybePromise<T | undefined>;
  all<T extends Record<string, unknown> = Record<string, unknown>>(
    ...params: unknown[]
  ): MaybePromise<T[]>;
  run(...params: unknown[]): MaybePromise<StatementResultingChanges | { changes: number }>;
}

export interface SqlDatabase {
  readonly engine: 'sqlite' | 'postgres';
  prepare(sql: string): DbStatement;
  exec(sql: string): MaybePromise<void>;
  transaction<T>(work: () => MaybePromise<T>): Promise<T>;
  close(): MaybePromise<void>;
}

export class SqliteDatabase implements SqlDatabase {
  readonly engine = 'sqlite' as const;
  private transactionTail: Promise<void> = Promise.resolve();

  constructor(private readonly db: DatabaseSync) {}

  prepare(sql: string): DbStatement {
    const statement = this.db.prepare(sql);
    return {
      get<T extends Record<string, unknown> = Record<string, unknown>>(...params: unknown[]): MaybePromise<T | undefined> {
        return statement.get(...toSqliteParams(params)) as T | undefined;
      },
      all<T extends Record<string, unknown> = Record<string, unknown>>(...params: unknown[]): MaybePromise<T[]> {
        return statement.all(...toSqliteParams(params)) as T[];
      },
      run(...params: unknown[]) {
        return statement.run(...toSqliteParams(params));
      },
    };
  }

  exec(sql: string): void {
    this.db.exec(sql);
  }

  transaction<T>(work: () => MaybePromise<T>): Promise<T> {
    const transaction = this.transactionTail.then(async () => {
      this.db.exec('BEGIN IMMEDIATE');
      try {
        const result = await work();
        this.db.exec('COMMIT');
        return result;
      } catch (error) {
        try {
          this.db.exec('ROLLBACK');
        } catch {
          // Keep the original operation error.
        }
        throw error;
      }
    });
    this.transactionTail = transaction.then(() => undefined, () => undefined);
    return transaction;
  }

  private toSqliteParams(params: unknown[]): SQLInputValue[] {
    return params.map((value) => {
      if (
        value === null ||
        typeof value === 'string' ||
        typeof value === 'number' ||
        typeof value === 'bigint' ||
        ArrayBuffer.isView(value)
      ) {
        return value as SQLInputValue;
      }
      throw new TypeError(`Unsupported SQLite parameter type: ${typeof value}`);
    });
  }

  close(): void {
    this.db.close();
  }

  get raw(): DatabaseSync {
    return this.db;
  }
}

function convertSql(sql: string): string {
  const normalized = sql.replace(/datetime\(\s*'now'\s*\)/gi, 'CURRENT_TIMESTAMP::text');
  let output = '';
  let index = 0;
  let parameterIndex = 0;
  let quote: "'" | '"' | '`' | null = null;
  while (index < normalized.length) {
    const char = normalized[index]!;
    if (quote) {
      output += char;
      if (char === quote) {
        if (normalized[index + 1] === quote) {
          output += normalized[index + 1]!;
          index += 2;
          continue;
        }
        quote = null;
      } else if (char === '\\' && quote === "'" && index + 1 < normalized.length) {
        output += normalized[index + 1]!;
        index += 2;
        continue;
      }
      index++;
      continue;
    }
    if (char === "'" || char === '"' || char === '`') {
      quote = char;
      output += char === '`' ? '"' : char;
      index++;
      continue;
    }
    if (char === '-' && normalized[index + 1] === '-') {
      const end = normalized.indexOf('\n', index);
      const stop = end < 0 ? normalized.length : end;
      output += normalized.slice(index, stop);
      index = stop;
      continue;
    }
    if (char === '/' && normalized[index + 1] === '*') {
      const end = normalized.indexOf('*/', index + 2);
      const stop = end < 0 ? normalized.length : end + 2;
      output += normalized.slice(index, stop);
      index = stop;
      continue;
    }
    if (char === '?') {
      output += `$${++parameterIndex}`;
    } else {
      output += char;
    }
    index++;
  }
  return output;
}

export class PostgresDatabase implements SqlDatabase {
  readonly engine = 'postgres' as const;
  private readonly transactionContext = new AsyncLocalStorage<PoolClient>();

  constructor(private readonly pool: Pool) {}

  prepare(sql: string): DbStatement {
    const queryText = convertSql(sql);
    const query = this.query.bind(this);
    return {
      async get<T extends Record<string, unknown> = Record<string, unknown>>(...params: unknown[]): Promise<T | undefined> {
        const result = await query<T>(queryText, params);
        return result.rows[0];
      },
      async all<T extends Record<string, unknown> = Record<string, unknown>>(...params: unknown[]): Promise<T[]> {
        const result = await query<T>(queryText, params);
        return result.rows;
      },
      async run(...params: unknown[]) {
        const result = await query(queryText, params);
        return { changes: result.rowCount ?? 0 };
      },
    };
  }

  async exec(sql: string): Promise<void> {
    await this.query(convertSql(sql));
  }

  async transaction<T>(work: () => MaybePromise<T>): Promise<T> {
    if (this.transactionContext.getStore()) {
      throw new Error('Nested database transactions are not supported.');
    }
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const result = await this.transactionContext.run(client, work);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      try {
        await client.query('ROLLBACK');
      } catch {
        // Preserve the original transaction error.
      }
      throw error;
    } finally {
      client.release();
    }
  }

  async close(): Promise<void> {
    await this.pool.end();
  }

  private query<T extends Record<string, unknown> = Record<string, unknown>>(
    sql: string,
    params: unknown[] = []
  ): Promise<QueryResult<T>> {
    const client = this.transactionContext.getStore();
    return client ? client.query<T>(sql, params) : this.pool.query<T>(sql, params);
  }
}

function toSqliteParams(params: unknown[]): SQLInputValue[] {
  return params.map((value) => {
    if (
      value === null ||
      typeof value === 'string' ||
      typeof value === 'number' ||
      typeof value === 'bigint' ||
      ArrayBuffer.isView(value)
    ) {
      return value as SQLInputValue;
    }
    throw new TypeError(`Unsupported SQLite parameter type: ${typeof value}`);
  });
}
