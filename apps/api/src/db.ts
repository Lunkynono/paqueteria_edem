import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient, type Prisma } from '../generated/prisma/client.js';
import { config } from './config.js';
export const db = new PrismaClient({
  adapter: new PrismaPg({ connectionString: config.DATABASE_URL, max: process.env.EMBEDDED ? 1 : 10 }),
  transactionOptions: { maxWait: 15000, timeout: 10000 },
});
export type Tx = Prisma.TransactionClient;
