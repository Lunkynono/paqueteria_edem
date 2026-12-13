import { db } from './db.js';
import { rotateCipher } from './services/rotate-cipher.js';

try {
  const { updated, version } = await rotateCipher(process.env.NEW_PIN_CIPHER_KEY ?? '');
  console.log(
    `PIN actualizados: ${updated}. Configura PIN_CIPHER_KEY_VERSION=${version} y la nueva clave antes de arrancar.`,
  );
} finally {
  await db.$disconnect();
}
