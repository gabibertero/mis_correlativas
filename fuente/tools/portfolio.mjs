// Después de npm run demo. Genera un único archivo estático, sin sesión ni red.
import {readFileSync,writeFileSync,mkdirSync,readdirSync} from 'node:fs';
import {gzipSync} from 'node:zlib';
import {habilitadas,nombreCorto,resumen} from '../src/lib/motor.js';
import assert from 'node:assert/strict';
const seed=Object.fromEntries(Array.from({length:17},(_,i)=>{
  const n=i+1;
  return [n,[6,13,14,16].includes(n)?{estado:'regular'}:n===17?{estado:'cursando'}:{estado:'aprobada',nota:6+i%5}];
}));
const after={...seed,6:{estado:'aprobada'}};
const gained=habilitadas(after).filter(n=>!habilitadas(seed).includes(n));
assert.deepEqual(gained,[19,20,23]);
const read=p=>readFileSync(p,'utf8');
const assets='dist/demo/assets-astro/';
const font=(name)=>readFileSync(assets+readdirSync(assets).find(f=>f.startsWith(name)&&f.endsWith('.woff2'))).toString('base64');
const app=read('dist/Correlativas.html');
const pages=JSON.parse(app.split('const paginas=')[1].split(';\nconst mapa=')[0]);
const files=[];
for(const [route,page] of Object.entries(pages)){
  let html=page.replace(/<dialog\b[\s\S]*?<\/dialog>/g,'')
    .replaceAll('localStorage','memoriaCorrelativasDemo')
    .replace(/<button[^>]*data-accion="sesion"[\s\S]*?<\/button>/g,'')
    .replace('data-vista="respaldo"','data-vista="respaldo" hidden inert')
    .replace(/<p><strong>Hecho con Claude[\s\S]*?<\/p>/g,'<p><strong>Demo interactiva</strong><br>Datos ficticios. Los cambios se descartan al recargar.</p>')
    .replace('document.documentElement.dataset.vista=parent.vista.value;', '')
    .replaceAll('en tu cuenta','en esta demo')
    .replaceAll('se guarda automáticamente en esta demo','se mantiene hasta recargar')
    .replace(/href="\/mis_correlativas\/([^"]*)"/g,'href="#demo/$1"')
    .replace('h?.startsWith("/mis_correlativas/")','h?.startsWith("#demo/")').replace('h.slice(18)','h.slice(6)')
    .replace(/data:(?:font|image)\/[a-z0-9+.-]+;base64,[A-Za-z0-9+/=]+/g, x=>{
      let i=files.indexOf(x);if(i<0)i=files.push(x)-1;
      return '@@archivo'+i+'@@';
    });
  assert(!/supabase\.co|auth\/v1|sb-sqxf|type="password"|<form[^>]+action="https/.test(html));
  pages[route]=html;
}
const payload=gzipSync(JSON.stringify({pages,files}),{level:9}).toString('base64');
const html=read('tools/portfolio.html')
  .replace('@@icon@@',Buffer.from(read('public/favicon.svg')).toString('base64'))
  .replace('@@display@@',font('bricolage-grotesque-latin-800'))
  .replace('@@body@@',font('instrument-sans-latin-500'))
  .replace('@@seed@@',JSON.stringify(seed))
  .replace('@@titles@@',JSON.stringify(gained.map(nombreCorto)))
  .replace('@@counts@@',JSON.stringify([resumen(seed).aprobadas,resumen(after).aprobadas]))
  .replace('@@payload@@',payload);
assert(!html.includes('@@payload@@'));
mkdirSync('dist/portfolio',{recursive:true});
writeFileSync('dist/portfolio/index.html',html);
