# Pulso

Aplicación web de gestión de tareas en español. El tablero muestra tres columnas en escritorio. En pantallas pequeñas, los botones de estado permiten centrarse en una lista a la vez.

## Etapa 1 · Uso local

Al abrir Pulso, el tablero muestra primero las tareas. La franja de avance indica las terminadas del sprint seleccionado y destaca una tarea bloqueada o vencida con su responsable. Desde el botón **Dashboard** se accede a los gráficos y a la configuración del sprint.

Desde esta carpeta, ejecuta `node server.mjs` con Node.js instalado y abre [Pulso](http://127.0.0.1:4317/). Usa siempre esa dirección para acceder a los mismos datos del navegador. Para detener el servidor, pulsa Ctrl+C.

Crea un tablero por proyecto y usa **Nueva tarea** para registrar pendientes. Abre una tarjeta para cambiar su estado, ajustar la prioridad o la fecha de vencimiento, y eliminarla si hace falta. La búsqueda abarca todos los estados del tablero actual.

Para mover una tarea, toma la tarjeta por el asa **⠿** y suéltala en la columna de destino. En móvil, suéltala sobre el botón del estado encima de la lista.

Abre **Configurar tablero** para renombrarlo y añadir, renombrar o eliminar estados. Cada tablero conserva al menos un estado. Si eliminas un estado con tareas, elige a cuál moverlas y guarda los cambios. Marca **Cuenta como tarea hecha** en los estados que deben sumar al indicador de progreso.

El **Dashboard del tablero activo** permite guardar un periodo y una meta de tareas terminadas por tablero. Por defecto muestra los últimos 14 días. Cuenta cada tarea conservada una vez si entró a un estado de finalización durante el periodo e incluye el tiempo medio hasta el primer cierre de las tareas con fecha de creación registrada. La tabla de atrasos es una foto actual: muestra cuántas tareas siguen activas y vencidas, y cuánto tiempo llevan en su estado actual. El historial se guarda con cada tarea y se incluye en el JSON. En las tareas anteriores a esta función, el seguimiento empieza cuando se abre la versión actualizada.

Cada tablero puede guardar varios sprints con fechas y meta propias. En cada tarjeta asigna un sprint, responsable, puntos de historia, épica o entrega y, si hace falta, un motivo de bloqueo. **Scrum / Kanban** lleva al tablero, **Burndown** compara puntos restantes con la guía ideal, **Burnup** muestra alcance y puntos completados, **Flujo acumulado** muestra tareas por estado y **Roadmap** reúne las épicas por sprint. Los gráficos se calculan con los cambios registrados de asignación, estimación y estado. Puedes consultar los valores en **Ver datos diarios**.

Los datos se guardan en el perfil del navegador, en IndexedDB. La primera vez que se abre esta versión, Pulso copia los datos que tenía en `localStorage`. Esa copia antigua se conserva como respaldo. Si el navegador no permite IndexedDB, Pulso sigue usando `localStorage`. La cabecera muestra el tamaño de los datos y avisa si el espacio del navegador supera el 80 %.

**Descargar copia de los tableros** exporta un JSON con fecha (`pulso-tableros-AAAA-MM-DD.json`). **Importar copia** restaura un JSON exportado. Pulso valida el archivo, pide confirmación y antes descarga una copia de los datos actuales (`pulso-antes-de-importar-…`). La importación reemplaza todos los tableros. Las pestañas abiertas de Pulso se sincronizan entre sí. Para revisar el diseño móvil durante la etapa local, activa la vista de dispositivo en las herramientas de desarrollo del navegador.

## Usar Pulso en el teléfono (PWA)

Pulso es una aplicación web instalable. Cuando el navegador lo permite, aparece **Instalar Pulso en este dispositivo** al final de la página. En iPhone se instala desde Safari con **Compartir → Añadir a pantalla de inicio**. Una vez abierta, funciona sin conexión.

La instalación y el modo sin conexión necesitan HTTPS, salvo en `127.0.0.1`. Para usarla en el teléfono:

1. **Recomendado:** publica el contenido de `dist/` en un hosting estático con HTTPS, como GitHub Pages, Netlify o Cloudflare Pages. No necesita servidor propio.
2. **Prueba rápida en la red de casa:** ejecuta `PULSO_HOST=0.0.0.0 node server.mjs` (en PowerShell: `$env:PULSO_HOST="0.0.0.0"; node server.mjs`) y abre `http://IP-del-PC:4317/` en el teléfono. Funciona, pero sin instalación ni modo sin conexión, porque no es HTTPS.

Cada dispositivo guarda sus propios datos. Para pasar tableros de uno a otro, usa **Descargar copia** e **Importar copia** hasta que llegue la sincronización de la Etapa 2. Al publicar una versión nueva, cambia `cacheName` en `dist/sw.js`.

## Estructura y pruebas

- `dist/index.html` y `dist/style.css`: página y estilos.
- `dist/js/app.js`: interfaz, diálogos y eventos.
- `dist/js/model.js`: reglas de datos sin DOM (historial, sprints, métricas, validación de copias).
- `dist/js/charts.js`: burndown, burnup, CFD, roadmap y Gantt.
- `dist/js/storage.js`: IndexedDB con respaldo en `localStorage`.
- `dist/sw.js`, `dist/manifest.webmanifest` y `dist/icons/`: instalación y uso sin conexión.
- `tests/`: pruebas del modelo. Ejecuta `npm test` (Node 20 o superior, sin dependencias).

El código usa módulos ES nativos, así que no hay paso de compilación. Abre siempre Pulso a través de `node server.mjs` y no con doble clic en el HTML.

## Etapa 2 · Piloto colaborativo

Antes del piloto, validar con tareas reales en un teléfono que crear, encontrar, mover y completar tareas sea cómodo, y que los datos persistan tras cerrar y volver a abrir la aplicación.

Tras confirmar esa madurez, añadir autenticación, almacenamiento en la nube y permisos por tablero. Incorporar invitaciones y una importación del JSON local. Validar con dos cuentas en dispositivos distintos que los cambios se sincronicen, que las ediciones simultáneas se gestionen de forma previsible y que solo las personas invitadas accedan a los tableros. Ampliar el uso después del piloto.
