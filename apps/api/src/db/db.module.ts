import { Global, Inject, Injectable, Module, type OnApplicationShutdown } from '@nestjs/common';
import { createDb, createPool, type Db } from '@s360/db';
import type pg from 'pg';
import { ENV, type Env } from '../config.js';

export const DB = Symbol('DB');

/** The Console's own connection, with the role s360_console. Null while the Console is switched off. */
export const CONSOLE_DB = Symbol('CONSOLE_DB');

@Injectable()
export class PoolCloser implements OnApplicationShutdown {
  constructor(
    @Inject('PG_POOL') private readonly pool: pg.Pool,
    @Inject('CONSOLE_POOL') private readonly consolePool: pg.Pool | null,
  ) {}
  async onApplicationShutdown() {
    await this.pool.end();
    await this.consolePool?.end();
  }
}

@Global()
@Module({
  providers: [
    { provide: 'PG_POOL', inject: [ENV], useFactory: (env: Env) => createPool(env.DATABASE_URL, 20) },
    { provide: DB, inject: ['PG_POOL'], useFactory: (pool: pg.Pool): Db => createDb(pool) },
    {
      provide: 'CONSOLE_POOL',
      inject: [ENV],
      useFactory: (env: Env) => (env.CONSOLE_DATABASE_URL ? createPool(env.CONSOLE_DATABASE_URL, 5) : null),
    },
    {
      provide: CONSOLE_DB,
      inject: ['CONSOLE_POOL'],
      useFactory: (pool: pg.Pool | null): Db | null => pool && createDb(pool),
    },
    PoolCloser,
  ],
  exports: [DB, CONSOLE_DB, 'PG_POOL'],
})
export class DbModule {}
