// Los escenarios históricos de app y estados necesitan una sesión de prueba.
import { test as base, expect } from '@playwright/test';
import { ESTADO_INICIAL } from '../src/data/plan.js';
export { expect };
export const test = base.extend({
  page: async ({ page }, use) => {
    await page.context().route(/^https:\/\/[^/]+\.supabase\.co\//, route => route.fulfill({ json: {} }));
    await page.addInitScript((estado) => {
      if (!sessionStorage.getItem('prueba:lista')) {
        localStorage.setItem('corr:v1:estado',JSON.stringify(estado));
        sessionStorage.setItem('prueba:lista','1');
      }
      const user = { id: '00000000-0000-4000-8000-000000000003', aud: 'authenticated', role: 'authenticated', email: 'prueba@example.test' };
      const exp = Math.floor(Date.now()/1000) + 3600;
      const token = [btoa(JSON.stringify({alg:'HS256',typ:'JWT'})), btoa(JSON.stringify({sub:user.id,exp,role:user.role,aud:user.aud})), 'prueba'].join('.');
      localStorage.setItem('sb-sqxfimanxgrzvjzbnumj-auth-token', JSON.stringify({ access_token: token, refresh_token:'prueba', expires_at: exp, expires_in:3600, token_type:'bearer', user }));
      sessionStorage.setItem('corr:pulled', user.id);
      localStorage.setItem('corr:v1:uid', JSON.stringify(user.id));
    }, ESTADO_INICIAL);
    await use(page);
  },
});
