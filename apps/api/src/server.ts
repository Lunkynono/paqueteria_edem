import { app } from './app.js';
import { config } from './config.js';
import { drain } from './services/worker.js';
let working = false;
export const timer = setInterval(async () => {
  if (working) return;
  working = true;
  try {
    await drain();
  } catch {
    console.error('No se pudo procesar la cola');
  } finally {
    working = false;
  }
}, 800);
export const server = app.listen(config.PORT, '127.0.0.1', () =>
  console.log('Paquetería EDEM · http://127.0.0.1:' + config.PORT),
);
