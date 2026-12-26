/** The part of Cloudflare D1 this server uses. Tests and local runs give the same shape on SQLite in Node. */
export type Value = string | number | null;
export interface Result<T> {
  results: T[];
  meta: { changes: number };
}
export interface Statement {
  bind(...values: Value[]): Statement;
  first<T>(): Promise<T | null>;
  all<T>(): Promise<Result<T>>;
  run(): Promise<Result<unknown>>;
}
export interface Database {
  prepare(sql: string): Statement;
  /** All or nothing: one transaction. */
  batch(statements: Statement[]): Promise<Result<unknown>[]>;
}
