import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { config } from 'dotenv';
import { defineConfig } from 'prisma/config';

const rootEnv = join(__dirname, '..', '..', '.env');
if (existsSync(rootEnv)) config({ path: rootEnv, quiet: true });

export default defineConfig({
  schema: join('prisma', 'schema.prisma'),
  migrations: {
    seed: 'tsx src/seed.ts',
  },
});
