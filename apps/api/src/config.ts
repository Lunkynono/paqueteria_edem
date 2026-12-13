import 'dotenv/config';
import { z } from 'zod';
const key = z.string().regex(/^[0-9a-f]{64}$/);
export const config = z
  .object({
    PORT: z.coerce.number().int().positive().max(65535).default(3001),
    DATABASE_URL: z.string().min(1),
    PIN_HASH_KEY: key,
    PIN_CIPHER_KEY: key,
    PIN_CIPHER_KEY_VERSION: z.coerce.number().int().min(1).max(2147483647).default(1),
    DEMO: z.literal('true'),
  })
  .refine((c) => c.PIN_HASH_KEY !== c.PIN_CIPHER_KEY)
  .parse(process.env);
