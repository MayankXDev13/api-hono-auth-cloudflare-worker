import * as dotenv from 'dotenv';
dotenv.config({ path: '.dev.vars' });

import { defineConfig } from 'drizzle-kit';

export default defineConfig({
  out: './drizzle',
  schema: './src/db/schema.ts',
  dialect: 'sqlite',
  driver: 'd1-http',
  dbCredentials: {
    accountId: process.env.CLOUDFLARE_ACCOUNT_ID!,
    databaseId: "dbc98d89-4fd1-49fd-bafe-a9d80282bf13",
    token: process.env.CLOUDFLARE_D1_TOKEN!,
  },
});