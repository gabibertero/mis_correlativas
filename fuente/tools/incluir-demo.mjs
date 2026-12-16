// La demo autónoma se publica con el sitio. No reconstruirla con datos de una cuenta.
import { copyFileSync, mkdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
const origen = resolve('../docs/demo/index.html');
const destino = resolve('dist/sitio/demo');
const demo = readFileSync(origen, 'utf8');
if (!demo.includes('Mis Correlativas') || !demo.includes("connect-src 'none'")) {
  throw new Error('Falta la demo aislada de portfolio');
}
mkdirSync(destino,{recursive:true});
copyFileSync(origen, resolve(destino, 'index.html'));
