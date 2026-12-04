/**
 * The subset of expo-sqlite used by the data layer. Declared as an interface so
 * repositories can be tested against Node's built-in SQLite in Jest.
 */
export type SqlValue = string | number | null;

export interface SqlExecutor {
  getAllAsync<T>(source: string, params: SqlValue[]): Promise<T[]>;
  getFirstAsync<T>(source: string, params: SqlValue[]): Promise<T | null>;
  runAsync(source: string, params: SqlValue[]): Promise<unknown>;
  execAsync(source: string): Promise<void>;
}

export interface SqlDatabase extends SqlExecutor {
  /** Real SQLite transaction; inside it, only `txn` may be used. */
  withExclusiveTransactionAsync(task: (txn: SqlExecutor) => Promise<void>): Promise<void>;
}

export async function inTransaction<R>(db: SqlDatabase, task: (txn: SqlExecutor) => Promise<R>): Promise<R> {
  let result: R | undefined;
  let done = false;
  await db.withExclusiveTransactionAsync(async (txn) => {
    result = await task(txn);
    done = true;
  });
  if (!done) throw new Error('La transacción no se completó.');
  return result as R;
}
