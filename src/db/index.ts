import { IDatabaseAdapter } from './adapter.interface';
import { SqliteAdapter } from './sqlite';

let globalAdapter: IDatabaseAdapter | null = null;

export async function getDatabaseAdapter(): Promise<IDatabaseAdapter> {
  if (!globalAdapter) {
    const dbType = process.env.DB_TYPE || 'sqlite';
    switch (dbType) {
      case 'sqlite':
      default:
        globalAdapter = new SqliteAdapter();
        break;
    }
    await globalAdapter.init();
  }
  return globalAdapter;
}

export type { IDatabaseAdapter };
export * from './schema';
