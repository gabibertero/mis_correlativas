const indicador = document.querySelector('[data-sync]');
const alerta = document.querySelector('[data-sync-alerta]');
const rotulos = {
  cargando: 'Consultando tu progreso…',
  pendiente: 'Cambios pendientes de sincronización',
  guardado: 'Sin cambios pendientes',
  error: 'No se pudo confirmar la sincronización.',
};
addEventListener('corr:sync', ({ detail }) => {
  if (!Object.hasOwn(rotulos,detail)) return;
  indicador.textContent = rotulos[detail];
  alerta.hidden = detail !== 'error';
});
