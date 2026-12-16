import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';

// Ejecuta los módulos reales contra un cliente simulado sin cargar el SDK ni usar la red.
test('cambiar de cuenta bloquea la vista hasta leer los datos propios, incluso al reintentar', async ({ page }) => {
  const src = new URL('../src/', import.meta.url);
  const layout = await readFile(new URL('layouts/Layout.astro', src), 'utf8');
  const boton = layout.match(/<button [^>]*data-accion="sesion"[\s\S]*?<\/button>/)[0];
  const modal = layout.match(/<dialog [^>]*data-sesion-dialogo[\s\S]*?<\/dialog>/)[0];
  const cliente = `
    const callbacks = [];
    window.entrar = id => {
      sessionStorage.setItem('cuenta', id);
      for (const fn of callbacks) fn('SIGNED_IN', { user: { id, email: id+'@example.test' } });
    };
    export const SUPABASE_URL = '', SUPABASE_ANON = '';
    export const supabase = {
      auth: { onAuthStateChange(fn) { callbacks.push(fn); } },
      from: () => ({
        select: () => ({ eq: (_, id) => ({ maybeSingle: () => {
          const intento = Number(sessionStorage.getItem('lecturas')) + 1;
          sessionStorage.setItem('lecturas', intento);
          if (intento === 1) return { error: new Error('sin conexión') };
          return { data: { datos: { app: 'correlativas', version: 1, estado: {}, nombre: 'Perfil '+id } } };
        } }) }),
      }),
    };
  `;
  const modulos = ['lib/progreso.js', 'lib/comparar.js', 'lib/motor.js', 'lib/sync.js',
    'data/trayectos.js', 'data/plan.js', 'scripts/auth.js'];
  await page.route('**/*', async r => {
    const ruta = new URL(r.request().url()).pathname.slice(1);
    if (!ruta) return r.fulfill({ contentType: 'text/html', body: `<!doctype html><body>${boton}${modal}
      <script type="module">
        import './scripts/auth.js';
        if (!sessionStorage.getItem('cuenta')) {
          sessionStorage.setItem('corr:pulled', 'A');
          localStorage.setItem('corr:v1:uid', '"A"');
          localStorage.setItem('corr:v1:nombre', '"Perfil A"');
        }
        entrar(sessionStorage.getItem('cuenta') || 'A');
      </script>` });
    if (ruta === 'lib/supabase.js') return r.fulfill({ contentType: 'text/javascript', body: cliente });
    if (!modulos.includes(ruta)) return r.abort();
    return r.fulfill({ contentType: 'text/javascript', body: await readFile(new URL(ruta, src)) });
  });
  await page.goto('https://prueba.invalid/');
  const perfil = page.locator('[data-accion="sesion"] [data-texto]');
  await expect(perfil).toHaveText('Perfil A');
  await page.evaluate(() => window.entrar('B'));
  await expect(page.locator('body')).toHaveAttribute('data-sesion', 'no');
  await expect(page.locator('[data-perfil-nombre]')).toBeHidden();
  await expect(perfil).toHaveText('');
  await page.getByRole('button', { name: 'Reintentar' }).click();
  await expect(page.locator('body')).toHaveAttribute('data-sesion', 'si');
  await expect(perfil).toHaveText('Perfil B');
  expect(await page.evaluate(() => [localStorage.getItem('corr:v1:uid'), sessionStorage.getItem('corr:pulled'),
    sessionStorage.getItem('lecturas')])).toEqual(['"B"', 'B', '2']);
});
