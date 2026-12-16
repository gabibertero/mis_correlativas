# Respaldo antes de publicar

1. Acordá una pausa de edición. Cada titular verifica su cuenta en el dispositivo con el avance más reciente y usa **Inicio → Exportar estado**. Si hay cambios sin sincronizar, exportá esa versión antes de recargar o salir. Guardá los JSON en privado, fuera de Git y de la carpeta publicada. El JSON incluye nombre, notas y plan. No incluye la sesión ni permite recuperar una contraseña.
2. Para cubrir **todas** las cuentas, el responsable autorizado de la base debe comprobar que existe una copia recuperable de la tabla de progreso y sus identificadores, con fecha y recuento de filas. La copia del sitio en Git sólo recupera el código. No publicar si falta respaldo o hay diferencias sin explicar.
3. Desde `fuente/`, ejecutá `node --test tests/resguardo.test.mjs tests/sync.test.mjs` y `npx playwright test tests/sesion.spec.mjs`. Los escenarios usan perfiles ficticios, bloquean el acceso al cliente real y verifican los 11 campos, la separación de cuentas y las lecturas o escrituras fallidas.
4. Ensayá la restauración en una instancia descartable sin acceso a producción. Con datos de prueba, usá **Importar estado**, recargá y exportá de nuevo. Compará los JSON ignorando sólo `exportado`. Comprobá que otro perfil queda intacto. Para ensayar el respaldo de base, usá un entorno privado aislado y verificá recuento e igualdad de identificadores y datos por fila.
5. Ante una diferencia, detené la publicación y conservá ambas versiones. Revertí el sitio al último build verificado. Una recuperación real de datos requiere revisar cambios posteriores al respaldo y acordar con cada titular qué versión conservar. Importar en una sesión conectada puede reemplazar también su copia remota.

## Sincronización

En `window`, `corr:sync` comunica `cargando`, `pendiente`, `guardado` o `error` en `event.detail`. El evento `corr:reintentar` sólo repite una lectura inicial fallida. No fuerza escrituras. Las ediciones siguen la regla de última escritura entre dispositivos.

Una escritura sin confirmar deja una copia local por cuenta en `corr:pendiente:<uid>` hasta confirmar su envío, comprobar la coincidencia remota o confirmar su descarte al salir. Ante discrepancias, exportá antes de seguir editando. El almacenamiento local puede borrarse o agotar su cuota y no reemplaza un respaldo independiente.

Si había claves v1 sin dueño, se conservan sin subir en `corr:resguardo-sin-uid`. Si el navegador no puede guardarlas o ya hay otra copia distinta, se interrumpe la carga. Para recuperar esos datos con su titular, conservá el perfil del navegador y una copia privada de ese valor. En un entorno local aislado, reconstruí las claves `corr:v1:` con sus valores originales en un almacén de prueba y usá `armarExport()` y `validarImport()` antes de decidir una restauración.
