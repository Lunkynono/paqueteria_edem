import test from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { embedded } from '../apps/api/dist/src/embedded.js';

test('Recepción en escritorio, buzón, enlace en móvil, entrega, homónimo y reintento', async (t) => {
  const stop = await embedded(true, 55437);
  const { db } = await import('../apps/api/dist/src/db.js');
  const { seed } = await import('../apps/api/dist/src/seed.js');
  const { app } = await import('../apps/api/dist/src/app.js');
  const { drain } = await import('../apps/api/dist/src/services/worker.js');
  const http = app.listen(0, '127.0.0.1');
  t.after(async () => {
    http.close();
    await db.$disconnect();
    await stop();
  });
  await seed();
  await db.notificationOutbox.updateMany({
    where: { channel: 'EMAIL', parcel: { recipientId: 'hugo' } },
    data: { status: 'FAILED', result: null },
  });
  const base = 'http://127.0.0.1:' + http.address().port;
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH });
  t.after(() => browser.close());
  const desk = await browser.newPage({ viewport: { width: 1366, height: 900 } });
  const admin = await browser.newPage({ viewport: { width: 1280, height: 850 } });
  const mobile = await browser.newPage({
    viewport: { width: 375, height: 812 },
    isMobile: true,
    hasTouch: true,
  });
  const failures = [];
  for (const page of [desk, admin, mobile]) {
    page.setDefaultTimeout(7500);
    page.on('pageerror', (e) => failures.push(e.name));
  }
  mkdirSync('.demo/screens', { recursive: true });
  async function capture(page, file) {
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.screenshot({ path: '.demo/screens/' + file + '.png', fullPage: true });
  }
  const button = (p, name) => p.getByRole('button', { name, exact: true });
  async function login(p, id) {
    await p.getByLabel('Cuenta', { exact: true }).fill(id);
    await p.getByLabel('Contraseña', { exact: true }).fill(id + '-edem');
    await button(p, 'Entrar').click();
    await button(p, 'Cerrar sesión').waitFor();
  }
  await desk.goto(base);
  const favicon = await desk.locator('link[rel=icon]').getAttribute('href');
  const icon = await desk.request.get(new URL(favicon, base).href);
  assert.ok(icon.ok());
  assert.match(await icon.text(), /<circle[^>]+r="20"/);
  assert.ok(
    await desk.locator('.brand img').evaluate((img) => img.complete && img.naturalWidth > 0),
  );
  await capture(desk, 'login');
  await login(desk, 'recepcion');
  await desk.getByText('B204').waitFor();
  await capture(desk, 'recepcion');
  await button(desk, 'Guardar paquete').click();
  await desk.getByText('Escribe nombre y apellidos.').waitFor();
  const name = desk.getByLabel('Nombre completo', { exact: false });
  await name.fill('Lucía Torres');
  await name.press('Tab');
  assert.ok(
    await desk.evaluate(
      () =>
        document.activeElement.name === 'sticker' &&
        getComputedStyle(document.activeElement).outlineStyle !== 'none',
    ),
  );
  await desk.keyboard.type('A123');
  await desk.keyboard.press('Enter');
  await desk.getByText(/Paquete registrado y asociado al destinatario/).waitFor();
  await drain();
  await button(desk, 'Actualizar paquetes').click();
  await desk.getByText('A123', { exact: true }).waitFor();
  await admin.goto(base);
  await login(admin, 'admin');
  const links = admin.getByRole('link', { name: 'Abrir enlace' });
  const link = await links.first().getAttribute('href');
  assert.equal(link, await links.nth(1).getAttribute('href'));
  assert.match(link, /^\/recogida\/[a-f0-9-]+$/);
  await capture(admin, 'avisos');
  const [opened] = await Promise.all([admin.waitForEvent('popup'), links.first().click()]);
  await opened.waitForURL(new URL(link, base).href);
  await opened.getByText('Iniciar sesión').waitFor();
  await mobile.goto(opened.url());
  await opened.close();
  await capture(mobile, 'acceso-movil');
  await login(mobile, 'lucia');
  const code = await mobile.locator('.pin').innerText();
  assert.match(code, /^\d{6}$/);
  assert.ok(await mobile.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await button(desk, 'Entregar paquete').click();
  const field = desk.getByLabel('PIN de recogida');
  await field.fill(code);
  await field.press('Enter');
  const dialog = desk.getByRole('dialog');
  await dialog.getByText('A123').waitFor();
  await dialog.getByText('Lucía Torres').waitFor();
  await dialog.getByRole('checkbox').check();
  await button(desk, 'Confirmar entrega').click();
  await desk.getByText(/Entrega confirmada/).waitFor();
  await mobile.getByText('Paquete recogido').waitFor();
  await capture(mobile, 'recogido');
  await capture(desk, 'entrega');
  await desk.getByRole('button', { name: /C018/ }).click();
  await dialog.getByText('Hay varias personas con ese nombre.', { exact: true }).waitFor();
  assert.equal(await button(desk, 'Asociar destinatario').count(), 0);
  await button(desk, 'Abrir incidencia y retener').waitFor();
  await button(desk, 'Cerrar').click();
  await admin.getByLabel('Filtrar avisos').selectOption('FAILED');
  await button(admin, 'Reintentar').click();
  await button(admin, 'Confirmar reintento').click();
  await admin.getByText('Reintento programado.').waitFor();
  await drain();
  await admin.getByText('No hay avisos para este filtro.').waitFor();
  await desk.setViewportSize({ width: 360, height: 800 });
  await button(desk, 'Registrar paquete').click();
  await capture(desk, 'recepcion-movil');
  await button(desk, 'Entregar paquete').click();
  assert.equal(await desk.getByLabel('PIN de recogida').getAttribute('inputmode'), 'numeric');
  await capture(desk, 'consulta-movil');
  assert.deepEqual(failures, []);
});
