// npm run demo — empaqueta las seis rutas sin SDK, credenciales ni servidor.
// El progreso ficticio vive sólo en la memoria del documento padre.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { build } from 'astro';
import { rolldown } from 'rolldown';
const root = resolve('dist/demo');
const base = '/mis_correlativas/';
await build({ outDir: root, vite:{plugins:[{
  name:'sin-cuentas', enforce:'pre',
  resolveId(id){ if (id.endsWith('/scripts/auth.js')) return '\0demo-auth'; },
  load(id){ if(id==='\0demo-auth') return 'document.body.dataset.sesion="si";'; }
}]}});
const read = path => readFileSync(path,'utf8');
const data = name => 'data:'+(name.endsWith('.svg')?'image/svg+xml':name.endsWith('.png')?'image/png':name.endsWith('.woff')?'font/woff':'font/woff2')+';base64,'+readFileSync(root+'/'+name.replace(base,'')).toString('base64');
const pages={};
for(const route of ['','malla/','simulador/','planificador/','electivas/','licenciaturas/']){
  let html=read(root+'/'+route+'index.html');
  const entries=[];
  html=html.replace(/<script type="module" src="([^"]+)"><\/script>/g,(_,url)=>{entries.push('import '+JSON.stringify(root+'/'+url.replace(base,''))+';');return ''})
    .replace(/<link rel="stylesheet" href="([^"]+)"[^>]*>/g,(_,url)=>'<style>'+read(root+'/'+url.replace(base,'')).replace(/url\((["']?)([^)"']+\.woff2?)\1\)/g,(_,q,font)=>'url('+data(font)+')')+'</style>')
    .replace(/<link rel="modulepreload"[^>]*>/g,'')
    .replace(/(src|href)="\/mis_correlativas\/([^"]+\.(?:png|svg))"/g,(_,a,n)=>a+'="'+data(n)+'"');
  const entry=root+'/entrada.mjs';
  writeFileSync(entry,entries.join('\n'));
  const pack=await rolldown({input:entry});
  const {output}=await pack.generate({format:'iife',minify:true});
  await pack.close();
  if(output.length!==1||!entries.length||/supabase\.co|auth\/v1|sb-sqxf/.test(output[0].code)) throw Error('No se pudo aislar '+route);
  const script=output[0].code.replace(/<\/script/gi,'<\\/script');
  pages[route]=html.replace('<head>', '<head><script>Object.defineProperty(window,"localStorage",{value:parent.almacen});document.documentElement.dataset.vista=parent.vista.value;<\/script>')
    .replace('</body>',()=>'<script>'+script+'<\/script><script>document.addEventListener("click",e=>{const a=e.target.closest("a");if(!a)return;const h=a.getAttribute("href");if(h?.startsWith("/mis_correlativas/")){e.preventDefault();parent.abrir(h.slice(18))}else if(h?.startsWith("#")){e.preventDefault();document.getElementById(h.slice(1))?.scrollIntoView()}});<\/script></body>');
}
const shell=read('tools/demo.html')
  .replace('</head>', '<link rel="icon" type="image/svg+xml" href="'+data('favicon.svg')+'"></head>')
  .replace('/*PAGINAS*/',()=>JSON.stringify(pages).replace(/</g,'\\u003c'));
mkdirSync('dist',{recursive:true});
writeFileSync('dist/Correlativas.html',shell);
