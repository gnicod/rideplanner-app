import { TypeOrmModuleOptions } from '@nestjs/typeorm'

export const databaseConfig = (): TypeOrmModuleOptions => ({
  type: 'postgres',
  url: process.env.DATABASE_URL,
  ssl: process.env.DATABASE_SSL === 'true' ? { rejectUnauthorized: true } : false,
  synchronize: process.env.LOCAL_SCHEMA_SYNC === 'true',
  // Never log query parameters containing sealed OAuth credentials.
  logging: process.env.NODE_ENV === 'development' ? ['schema', 'migration', 'warn'] : false,
  entities: [__dirname + '/../**/*.entity{.ts,.js}'],
  migrations: [__dirname + '/../migrations/*{.ts,.js}'],
  migrationsRun: process.env.LOCAL_SCHEMA_SYNC !== 'true',
})
