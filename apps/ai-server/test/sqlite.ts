import { readdirSync, readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import type { Database, Result, Statement, Value } from '../src/db';

class LocalStatement implements Statement {
  constructor(
    private readonly db: DatabaseSync,
    readonly sql: string,
    private readonly values: Value[] = [],
  ) {}
  bind(...values: Value[]): Statement {
    if (values.length > 100) throw new Error('D1 allows 100 values in one statement');
    return new LocalStatement(this.db, this.sql, values);
  }
  now<T>(): Result<T> {
    const statement = this.db.prepare(this.sql);
    if (statement.columns().length > 0) return { results: statement.all(...this.values) as T[], meta: { changes: 0 } };
    return { results: [], meta: { changes: Number(statement.run(...this.values).changes) } };
  }
  async first<T>(): Promise<T | null> {
    await Promise.resolve();
    return this.now<T>().results[0] ?? null;
  }
  async all<T>(): Promise<Result<T>> {
    await Promise.resolve();
    return this.now<T>();
  }
  async run(): Promise<Result<unknown>> {
    await Promise.resolve();
    return this.now();
  }
}

/** The D1 interface on the SQLite in Node, for tests and local runs. A batch is one transaction, as in D1. */
export function openDatabase(path = ':memory:'): Database & { raw: DatabaseSync } {
  const raw = new DatabaseSync(path);
  if (raw.prepare("SELECT COUNT(*) AS n FROM sqlite_master WHERE name = 'licences'").get()!.n === 0) {
    const folder = new URL('../migrations/', import.meta.url);
    for (const file of readdirSync(folder).sort()) raw.exec(readFileSync(new URL(file, folder), 'utf8'));
  }
  return {
    raw,
    prepare: (sql) => new LocalStatement(raw, sql),
    batch: async (statements) => {
      await Promise.resolve();
      raw.exec('BEGIN IMMEDIATE');
      try {
        const results = statements.map((statement) => (statement as LocalStatement).now());
        raw.exec('COMMIT');
        return results;
      } catch (error) {
        raw.exec('ROLLBACK');
        throw error;
      }
    },
  };
}
