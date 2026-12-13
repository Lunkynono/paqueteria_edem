import { seed } from './seed.js';
import { db } from './db.js';
await seed();
await db.$disconnect();
