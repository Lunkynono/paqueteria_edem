import { readFileSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';

const template = readFileSync('.env.example', 'utf8');
const env = template.replace(/^PIN_(HASH|CIPHER)_KEY=/gm, key => key + randomBytes(32).toString('hex'));
writeFileSync('.env', env, { flag: 'wx', mode: 0o600 });
