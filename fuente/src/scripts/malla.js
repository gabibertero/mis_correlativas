import * as M from '../lib/motor.js';
import { ETIQUETA, MODALIDAD, NOMBRE_NIVEL } from '../lib/vista.js';
import { cargarEstado, guardarEstado, cargarFinales, guardarFinales } from '../lib/progreso.js';
import { $, $$, el, chip, etiquetaN, vacio } from './comun.js';

let est = cargarEstado();
let sel = null;
let origen = null;
const pagina = $('.malla-pagina');
const marco = $('.malla-marco', pagina);
const panel = $('#panel-materia');
const campo = (c) => $(`[data-campo="${c}"]`, panel);
const lista = (c) => $(`[data-lista="${c}"]`, panel);
const guardado = $('[data-malla-guardado]', pagina);
const secciones = $$('.nivel', marco);
const cajas = new Map($$('button.mat', marco).map((caja) => [Number(caja.dataset.materia), caja]));
const enlacesNivel = $$('[data-ir-nivel]', pagina);
const etiquetasRelacion = {
  reg: 'Correlativa regular', aprob: 'Correlativa aprobada', destraba: 'Depende de esta materia',
};
let tarjetasResaltadas = [];
let finResaltado;

for (const caja of cajas.values()) {
  caja.disabled = false;
  $('.mat-estado', caja).append(el('span', { class: 'mat-relacion', hidden: true }));
  caja.addEventListener('click', () => abrir(Number(caja.dataset.materia), caja));
}

function pintarCaja(n, caja) {
  const estado = M.estadoDe(est, n);
  const habilitada = M.estaHabilitada(est, n);
  caja.dataset.estado = estado;
  caja.dataset.habilitada = habilitada ? 'si' : 'no';
  const insignia = $('.chip', caja);
  insignia.dataset.estado = estado;
  insignia.textContent = ETIQUETA[estado];
  const nota = est[n]?.nota;
  $('[data-nota]', caja).hidden = nota == null;
  $('[data-nota-valor]', caja).textContent = nota ?? '';
  $('.mat-hab', caja).hidden = !habilitada;
}

function pintarRelaciones() {
  const materia = M.porN[sel];
  const dependientes = materia ? M.destraba(sel) : null;
  for (const [n, caja] of cajas) {
    const relacion = !materia ? '' : n === sel ? 'sel' : materia.reg.includes(n) ? 'reg' : materia.aprob.includes(n) ? 'aprob' : dependientes.has(n) ? 'destraba' : 'atenuada';
    caja.dataset.rel = relacion;
    caja.setAttribute('aria-expanded', String(n === sel));
    const indicacion = $('.mat-relacion', caja);
    indicacion.textContent = etiquetasRelacion[relacion] ?? '';
    indicacion.hidden = !indicacion.textContent;
  }
}

function fila(n, detalle) {
  const nombre = M.nombreCorto(n);
  const titulo = n === sel ? el('strong', {}, nombre) : el('button', { type: 'button', dataset: { irMateria: n } }, nombre);
  return el('li', {}, el('div', { class: 'fila-malla' }, titulo, el('small', {}, detalle)), chip(M.estadoDe(est, n)));
}
const requisito = (n, cumple, condicion) => fila(n, `${condicion} · ${cumple ? 'Cumplido' : 'Falta'}`);
const llenar = (ul, nodos, textoVacio) => ul.replaceChildren(...(nodos.length ? nodos : [vacio(textoVacio)]));

function pintarPanel() {
  if (!sel) {
    panel.hidden = true;
    panel.dataset.materiaActiva = '';
    return;
  }
  const n = sel;
  const m = M.porN[n];
  const e = M.estadoDe(est, n);
  panel.dataset.materiaActiva = n;
  campo('nivel').textContent = NOMBRE_NIVEL[m.nivel];
  campo('titulo').textContent = `${etiquetaN(n)} · ${m.nombre}`;
  campo('meta').textContent = `${m.hs} hs semanales · ${MODALIDAD[m.modalidad]}${m.integradora ? ' · Integradora' : ''}`;
  campo('estado').value = e;
  const nota = campo('nota');
  nota.value = est[n]?.nota ?? '';
  nota.disabled = !M.admiteNota(e);
  campo('final').value = cargarFinales()[n] ?? '';
  const veredicto = M.veredicto(est, n);
  campo('veredicto').textContent = veredicto.texto;
  campo('veredicto').dataset.tono = veredicto.tono;

  const cursar = M.queFaltaParaCursar(est, n);
  const requisitos = [
    ...m.reg.map((r) => requisito(r, !cursar.reg.includes(r), 'Regular o aprobada')),
    ...m.aprob.map((r) => requisito(r, !cursar.aprob.includes(r), 'Aprobada')),
  ];
  const faltantes = cursar.reg.length + cursar.aprob.length;
  campo('requisitos-resumen').textContent = requisitos.length ? `${requisitos.length - faltantes} de ${requisitos.length} correlativas cumplidas` : '';
  llenar(lista('requisitos'), requisitos, 'Podés cursarla desde el inicio del plan.');

  const final = M.queFaltaParaFinal(est, n);
  const pendientesFinal = e === 'aprobada' ? [] : [
    ...(final.regular ? [requisito(n, false, 'Regularidad de esta materia')] : []),
    ...final.reg.map((r) => requisito(r, false, 'Regular o aprobada')),
    ...final.aprobar.map((r) => requisito(r, false, 'Aprobada')),
  ];
  const externos = e === 'aprobada' ? [] : final.extra.map((t) => el('li', {}, `${t} · Verificá este requisito fuera de la app.`));
  campo('final-resumen').textContent = pendientesFinal.length ? `Requisitos pendientes en la malla (${pendientesFinal.length})` : '';
  llenar(lista('falta-final'), [...pendientesFinal, ...externos], e === 'aprobada' ? 'Ya la aprobaste.' : 'Ya cumplís todos los requisitos.');

  const relaciones = M.relacionesDe(n);
  const dependientes = [
    ...relaciones.regular.map((x) => fila(x, 'Pide regularizar esta materia')),
    ...relaciones.aprobada.map((x) => fila(x, 'Pide aprobar esta materia')),
    ...relaciones.indirectas.map((x) => fila(x, 'Depende de ella a través de otras materias')),
  ];
  campo('dependientes').textContent = `(${dependientes.length})`;
  llenar(lista('destraba'), dependientes, 'Es la última materia de su cadena de correlativas.');

  const efectos = (estado) => {
    const impacto = M.impactoReal(est, n, estado);
    return [
      ...impacto.cursar.map((x) => fila(x, 'Se habilitaría el cursado')),
      ...impacto.finales.map((x) => fila(x, 'Se habilitaría el final')),
    ];
  };
  const yaRegular = ['regular', 'recursando', 'promocion', 'aprobada'].includes(e);
  llenar(lista('efecto-regular'), yaRegular ? [] : efectos('regular'), yaRegular ? 'Ya alcanzaste la regularidad.' : 'Sin nuevas habilitaciones con tu avance actual.');
  llenar(lista('efecto-aprobada'), e === 'aprobada' ? [] : efectos('aprobada'), e === 'aprobada' ? 'Ya aprobaste esta materia.' : 'Sin nuevas habilitaciones con tu avance actual.');
  panel.hidden = false;
}

function repintar() {
  for (const [n, caja] of cajas) pintarCaja(n, caja);
  pintarRelaciones();
  pintarPanel();
  const { niveles, aprobadas } = M.resumen(est);
  $('[data-malla-total]', pagina).textContent = aprobadas;
  $('#malla-progreso').value = aprobadas;
  for (const nivel of niveles) {
    const avance = $(`.nivel[data-nivel="${nivel.nv}"] [data-nivel-avance] .num`, marco);
    avance.textContent = nivel.ok;
  }
}

function moverMapa(nodo) {
  const actual = marco.getBoundingClientRect().left;
  marco.scrollLeft += nodo.getBoundingClientRect().left - actual - marco.clientLeft - 8;
}

function mostrarCaja(caja) {
  const nivel = caja.closest('.nivel');
  moverMapa(nivel);
  const panelInferior = !panel.hidden && !matchMedia('(min-width: 1024px)').matches;
  const inferior = panelInferior ? panel.getBoundingClientRect().top : innerHeight;
  const superior = $('.malla-herramientas', pagina).getBoundingClientRect().bottom;
  const rect = caja.getBoundingClientRect();
  if (rect.bottom > inferior - 12 || rect.top < Math.max(0, superior)) {
    caja.scrollIntoView({ block: 'center', inline: 'nearest' });
    if (panelInferior) {
      const exceso = caja.getBoundingClientRect().bottom - panel.getBoundingClientRect().top + 12;
      if (exceso > 0) window.scrollBy(0, exceso);
    }
  }
}

function irNivel(nivel) {
  moverMapa(nivel);
  const titulo = $('h2', nivel);
  titulo.focus({ preventScroll: true });
  const limite = $('.malla-herramientas', pagina).getBoundingClientRect().bottom;
  if (titulo.getBoundingClientRect().top < limite || titulo.getBoundingClientRect().bottom > innerHeight) {
    const superior = limite > innerHeight ? 150 : Math.max(0, limite + 8);
    window.scrollBy(0, titulo.getBoundingClientRect().top - superior);
  }
}

function abrir(n, disparador) {
  if (disparador) origen = disparador;
  sel = n;
  guardado.textContent = '';
  $('[data-lista="destraba"]', panel).closest('details').open = false;
  pintarRelaciones();
  pintarPanel();
  panel.scrollTop = 0;
  campo('titulo').focus({ preventScroll: true });
  mostrarCaja(cajas.get(n));
}

function cerrar() {
  const caja = cajas.get(sel);
  sel = null;
  pintarRelaciones();
  pintarPanel();
  const destino = origen?.isConnected && !origen.closest('[hidden]') ? origen : caja;
  destino?.focus();
  origen = null;
}

function guardarCambio(estado, nota) {
  est = { ...est, [sel]: { estado } };
  if (M.admiteNota(estado) && nota != null) est[sel].nota = nota;
  const ok = guardarEstado(est);
  if (!ok) est = cargarEstado();
  repintar();
  if (!ok) guardado.textContent = 'No se guardó el cambio. Revisá el espacio disponible.';
  return ok;
}

function quitarResaltado() {
  clearTimeout(finResaltado);
  for (const caja of tarjetasResaltadas) {
    delete caja.dataset.mallaNueva;
    caja.style.removeProperty('--malla-retardo');
  }
  tarjetasResaltadas = [];
}

function avisarHabilitaciones(antes, despues) {
  const nuevas = (disponibles) => {
    const previas = new Set(disponibles(antes));
    return new Set(disponibles(despues).filter((n) => !previas.has(n)));
  };
  const cursar = nuevas(M.habilitadas);
  const rendir = nuevas(M.rendibles);
  const desbloqueadas = new Set([...cursar, ...rendir]);
  if (!desbloqueadas.size) return;

  const anunciar = (tipo, ids) => el('span', { class: 'malla-habilitacion' },
    el('strong', {}, tipo), ` ${[...ids].map(M.nombreCorto).join(', ')}.`);
  if (cursar.size) guardado.append(anunciar('Ahora podés cursar', cursar));
  if (rendir.size) guardado.append(anunciar('Ahora podés rendir', rendir));

  tarjetasResaltadas = [...desbloqueadas].map((n) => cajas.get(n));
  // Aplicar primero la limpieza para que dos cambios rápidos reinicien el pulso.
  void marco.offsetWidth;
  tarjetasResaltadas.forEach((caja, i) => {
    caja.style.setProperty('--malla-retardo', `${Math.min(i, 9) * 65}ms`);
    caja.dataset.mallaNueva = '';
  });
  finResaltado = setTimeout(quitarResaltado, 1600);
}

const consulta = $('#malla-buscar');
const resultados = $('#malla-resultados');
const estadoBusqueda = $('#malla-busqueda-estado');
const limpiar = $('[data-malla-limpiar]', pagina);
const indice = [...cajas.keys()].map((n) => ({ n, texto: M.slug(M.nombreCorto(n)), nivel: M.porN[n].nivel }));

function distancia(a, b) {
  let anterior = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 0; i < a.length; i++) {
    const actual = [i + 1];
    for (let j = 0; j < b.length; j++) {
      actual.push(Math.min(anterior[j + 1] + 1, actual[j] + 1, anterior[j] + Number(a[i] !== b[j])));
    }
    anterior = actual;
  }
  return anterior[b.length];
}

function buscar() {
  const texto = M.slug(consulta.value).replace(/^-+|-+$/g, '');
  limpiar.hidden = !consulta.value;
  let coincidencias = [];
  let sugerencias = false;
  if (/^\d+$/.test(texto)) {
    coincidencias = indice.filter(({ n }) => n === Number(texto));
  } else if (texto) {
    const palabras = texto.split('-');
    coincidencias = indice.filter((materia) => palabras.every((palabra) => materia.texto.includes(palabra)));
    if (!coincidencias.length && palabras.some((palabra) => palabra.length >= 3)) {
      coincidencias = indice.filter((materia) => palabras.every((palabra) =>
        materia.texto.includes(palabra) || (palabra.length >= 3 && materia.texto.split('-').some((nombre) =>
          distancia(palabra, nombre) <= (palabra.length >= 6 ? 2 : 1)))));
      sugerencias = coincidencias.length > 0;
    }
  }
  if (!consulta.value.trim()) estadoBusqueda.textContent = '';
  else if (sugerencias) estadoBusqueda.textContent = '¿Buscabas alguna de estas materias?';
  else if (!coincidencias.length) estadoBusqueda.textContent = 'No encontramos materias. Probá con otra palabra o con el número de materia.';
  else estadoBusqueda.textContent = coincidencias.length === 1 ? '1 materia encontrada' : `${coincidencias.length} materias encontradas`;
  resultados.replaceChildren(...coincidencias.map(({ n, nivel }) => el('li', {}, el('button',
    { type: 'button', dataset: { irMateria: n }, 'aria-haspopup': 'dialog', 'aria-controls': 'panel-materia' },
    el('span', {}, `${etiquetaN(n)} · ${M.nombreCorto(n)}`), el('small', {}, `Nivel ${nivel}`)))));
  resultados.hidden = !coincidencias.length;
}

consulta.addEventListener('input', buscar);
consulta.form.addEventListener('submit', (ev) => {
  ev.preventDefault();
  $('button', resultados)?.focus();
});
limpiar.addEventListener('click', () => {
  consulta.value = '';
  buscar();
  consulta.focus();
});
resultados.addEventListener('click', (ev) => {
  const boton = ev.target.closest('[data-ir-materia]');
  if (boton) abrir(Number(boton.dataset.irMateria), boton);
});
panel.addEventListener('click', (ev) => {
  const boton = ev.target.closest('[data-ir-materia]');
  if (boton) abrir(Number(boton.dataset.irMateria));
});

const escalas = [.75, .875, 1, 1.125, 1.25];
let zoom = escalas.indexOf(1);
const reducir = $('[data-malla-zoom="menos"]', pagina);
const aumentar = $('[data-malla-zoom="mas"]', pagina);
const reset = $('[data-malla-zoom="reiniciar"]', pagina);
function ajustarZoom(indiceZoom) {
  const izquierda = marco.getBoundingClientRect().left;
  const visible = secciones.find((nivel) => nivel.getBoundingClientRect().right > izquierda + 24);
  zoom = Math.max(0, Math.min(escalas.length - 1, indiceZoom));
  const escala = escalas[zoom];
  pagina.style.setProperty('--malla-zoom', escala);
  const texto = `${Math.round(escala * 100)}%`;
  reset.textContent = texto;
  reducir.setAttribute('aria-disabled', String(zoom === 0));
  aumentar.setAttribute('aria-disabled', String(zoom === escalas.length - 1));
  $('[data-malla-zoom-estado]', pagina).textContent = `Zoom ${texto}`;
  if (visible) moverMapa(visible);
}
reducir.addEventListener('click', () => { if (zoom > 0) ajustarZoom(zoom - 1); });
aumentar.addEventListener('click', () => { if (zoom < escalas.length - 1) ajustarZoom(zoom + 1); });
reset.addEventListener('click', () => ajustarZoom(escalas.indexOf(1)));

for (const enlace of enlacesNivel) {
  enlace.addEventListener('click', (ev) => {
    ev.preventDefault();
    irNivel(secciones.find((nivel) => nivel.dataset.nivel === enlace.dataset.irNivel));
  });
}
marco.tabIndex = 0;
marco.addEventListener('keydown', (ev) => {
  if (ev.target !== marco || !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(ev.key)) return;
  ev.preventDefault();
  switch (ev.key) {
    case 'Home': marco.scrollLeft = 0; break;
    case 'End': marco.scrollLeft = marco.scrollWidth; break;
    default: marco.scrollLeft += marco.clientWidth * (ev.key === 'ArrowLeft' ? -.8 : .8);
  }
});

campo('titulo').tabIndex = -1;
$('[data-accion="cerrar-panel"]', panel).addEventListener('click', cerrar);
document.addEventListener('keydown', (ev) => {
  if (ev.key !== 'Escape' || ev.defaultPrevented || $('dialog[open]')) return;
  if (sel) cerrar();
  else if (document.activeElement === consulta && consulta.value) {
    ev.preventDefault();
    limpiar.click();
  }
});
campo('estado').addEventListener('change', (ev) => {
  const estado = ev.target.value;
  const antes = est;
  quitarResaltado();
  if (!guardarCambio(estado, est[sel]?.nota)) return;
  guardado.textContent = 'Estado actualizado.';
  if (estado === 'regular' || estado === 'aprobada') avisarHabilitaciones(antes, est);
});
campo('final').addEventListener('change', (ev) => {
  const f = cargarFinales();
  if (ev.target.value) f[sel] = ev.target.value;
  else delete f[sel];
  if (!guardarFinales(f)) {
    ev.target.value = cargarFinales()[sel] ?? '';
    guardado.textContent = 'No se guardó la fecha. Revisá el espacio disponible.';
    return;
  }
  guardado.textContent = ev.target.value ? 'Fecha de final actualizada.' : 'Fecha de final eliminada.';
});
campo('nota').addEventListener('change', (ev) => {
  const texto = ev.target.value.trim();
  const nota = texto === '' ? null : Number(texto);
  if (nota !== null && !(Number.isFinite(nota) && nota >= 1 && nota <= 10)) {
    ev.target.value = est[sel]?.nota ?? '';
    guardado.textContent = 'Ingresá una nota entre 1 y 10.';
    return;
  }
  if (!guardarCambio(M.estadoDe(est, sel), nota)) return;
  guardado.textContent = nota === null ? 'Nota eliminada.' : 'Nota actualizada.';
});

pagina.dataset.interactiva = '';
repintar();
