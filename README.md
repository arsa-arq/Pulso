# Pulso

Aplicación web de gestión de tareas en español. El tablero muestra tres columnas en escritorio. En pantallas pequeñas, los botones de estado permiten centrarse en una lista a la vez.

## Etapa 1 · Uso local

Al abrir Pulso, el tablero muestra primero las tareas. La franja de avance indica las terminadas del sprint seleccionado y destaca una tarea bloqueada o vencida con su responsable. Desde el botón **Dashboard** se accede a los gráficos y a la configuración del sprint.

La forma más sencilla de abrirla es hacer doble clic en **Abrir Pulso en Chrome.bat**. Ese archivo inicia el servidor si no está en marcha y abre Pulso en Google Chrome. Si Chrome no está instalado, usa el navegador predeterminado. Los datos se guardan por navegador: si venías usando otro, descarga allí una copia de los tableros e impórtala en Chrome.

También puedes ejecutar `node server.mjs` desde esta carpeta con Node.js instalado y abrir [Pulso](http://127.0.0.1:4317/). Usa siempre esa dirección para acceder a los mismos datos del navegador. Para detener el servidor, pulsa Ctrl+C.

El **menú lateral** muestra todos los tableros en forma de árbol: tablero › estados › tareas, con el conteo de tareas terminadas y por estado. Al pulsar un tablero o un estado, se abre en el área principal. Al pulsar una tarea, se abre para editarla. Las tareas bloqueadas o vencidas aparecen en rojo. Al pie del menú están **Nuevo tablero** y **Configurar tablero**. En el computador el menú está siempre visible y la barra superior agrupa a la izquierda el icono, el nombre, el selector de tableros y Nueva tarea. En el teléfono, el botón ☰ abre el menú sobre la página.

Crea un tablero por proyecto. Cada tablero incluye un sprint **Semana 1** (de hoy a seis días después); los tableros que no tenían sprints lo reciben al abrir esta versión, y sus tareas sin sprint pasan una sola vez a Semana 1. Las tareas nuevas quedan vinculadas al sprint activo (el elegido en el Dashboard), y puedes cambiarlo en cada tarea y usa **Nueva tarea** para registrar pendientes. Abre una tarjeta para cambiar su estado, ajustar la prioridad o la fecha de vencimiento, y eliminarla si hace falta. La búsqueda abarca todos los estados del tablero actual.

**Añadir tarea** al pie de cada lista abre un campo rápido: escribe el título y pulsa Enter para crearla y seguir añadiendo. Esc lo cierra y **Más detalles…** abre el formulario completo.

Para mover una tarea con el ratón, arrastra la tarjeta a otra lista o a otra posición de la misma lista. Una línea indica dónde quedará. En el móvil, arrastra desde el asa **⠿** y suéltala sobre el botón del estado, encima de la lista. Con el teclado, enfoca el asa de la tarjeta y usa las flechas: arriba y abajo para ordenar, izquierda y derecha para cambiar de estado. El orden de las tarjetas se guarda.

Las tarjetas muestran una etiqueta de color por prioridad, la fecha de vencimiento (en rojo si está vencida, en amarillo si vence en dos días o menos y en verde si ya está terminada), el bloqueo, la épica, los puntos, un indicador ≡ si tiene descripción y las iniciales del responsable con su color.

Debajo de la búsqueda puedes filtrar por responsable, por prioridad o ver solo las tareas vencidas o bloqueadas. **Limpiar filtros** vuelve a mostrar todo. Atajos: **N** crea una tarea y **/** va a la búsqueda.

En el formulario de la tarea, el botón **＋** junto a Estado, Responsable, Sprint y Prioridad crea una opción nueva sin salir de la tarea: un estado (y si cuenta como hecho), un responsable (nombre, correo opcional y color), un sprint (Pulso propone la semana siguiente) o una prioridad propia del tablero, además de Alta, Media y Baja. La opción se guarda en el tablero al momento y queda elegida en la tarea; guarda la tarea para aplicarla. Pulso no deja crear nombres repetidos.

El editor de tareas usa todo el ancho de la pantalla en tres columnas, con el título y los botones (Guardar, Mover, Eliminar, Gmail) siempre visibles. Está dividido en secciones que se pliegan con un clic: General, Planificación, Responsables y bloqueo, Relaciones, Subtareas y Lista de chequeo. Pulso recuerda en este navegador qué secciones dejaste abiertas.

**Relaciones.** Las casillas **Épica** y **Entrega** definen el tipo de tarea (solo una a la vez): Épica activa la sección Subtareas y Entrega activa la Lista de chequeo; la otra queda inactiva (sus datos se conservan). Las tareas anteriores toman el tipo según lo que ya tenían. Los **puntos de historia** se eligen de la serie de Fibonacci: 0, 1, 2, 3, 5, 8, 13 y 21.

**Subtareas.** En la sección Subtareas escribe un título y pulsa Enter o **＋ Añadir subtarea**. Cada subtarea es una tarea completa (estado, sprint, fechas, prioridad, responsable, dependencias y su propia lista de chequeo) anidada a la principal; hereda el sprint, el responsable y la épica. Púlsala para editarla y usa el enlace «Subtarea de …» para volver; los cambios pendientes se guardan al cambiar de tarea. En el tablero solo se ven las tareas principales, con el avance «↳ 2/3»; en el menú lateral y en el Gantt las subtareas aparecen debajo de su tarea. Al eliminar una tarea principal también se eliminan sus subtareas.

**Lista de chequeo.** Añade elementos con Enter, márcalos, edita su texto o quítalos con ×. La barra muestra el avance, que también aparece en la tarjeta («☑ 1/4») y en el correo de estado. Se guarda al guardar la tarea.

Las dependencias entre tareas ya no se editan en el formulario de la tarea; las guardadas antes se conservan y se ven en el Gantt. La tarjeta muestra **⛓ Espera N** mientras alguna tarea de la que depende no está terminada.

En una tarea guardada, **Enviar estado por Gmail** abre Gmail en una pestaña nueva, con la cuenta que tengas iniciada en el navegador, y un mensaje ya escrito para el responsable: estado, vencimiento (y si está vencida), bloqueo, sprint, prioridad y demás datos guardados. Tú revisas y envías el correo. El responsable debe tener correo en **Configurar tablero › Responsables**.

Para pasar una tarea a otro tablero, ábrela y pulsa **⇄ Mover a otro tablero**: eliges el tablero y el estado de destino. Sus subtareas viajan con ella (conservan su estado si el destino tiene uno con el mismo nombre), queda en el sprint activo del destino y se quitan las dependencias con tareas del tablero anterior. Un aviso permite ir directo al tablero de destino. Las subtareas se mueven junto con su tarea principal.

Una tarea puede tener varios responsables: márcalos en **Responsables y bloqueo**. La tarjeta muestra sus iniciales (hasta tres, y +N si hay más), el filtro y el Gantt encuentran la tarea por cualquiera de ellos, el Dashboard la cuenta a cada uno y el correo de estado va a todos los que tengan correo.

Los responsables forman un directorio común: el que crees desde una tarea o desde **Configurar tablero › Responsables** queda disponible en todos los tableros, también en los que crees después. Si cambias el nombre, el correo o el color de un responsable, o lo quitas, el cambio se aplica en todos los tableros. Al actualizar, Pulso unió los responsables que ya tenía cada tablero, sin duplicar los que tienen el mismo nombre.

Abre **Configurar tablero** para renombrarlo y añadir, renombrar o eliminar estados. Cada estado puede tener un **color de fondo** propio para su columna (el texto se ajusta solo para que se lea); **Sin color** vuelve al color por defecto. Cada tablero conserva al menos un estado. Si eliminas un estado con tareas, elige a cuál moverlas y guarda los cambios. Marca **Cuenta como tarea hecha** en los estados que deben sumar al indicador de progreso.

El **Dashboard** muestra arriba cinco indicadores del tablero o del sprint seleccionado: tareas, porcentaje terminado, vencidas, bloqueadas y puntos completados. Debajo se elige la vista:

- **Resumen:** métricas del periodo (creadas, terminadas, meta y tiempo medio hasta el primer cierre), carga por responsable y atrasos actuales por estado. Sin sprint, el periodo son los últimos 14 días.
- **Gantt:** a la izquierda, la tabla de tareas (responsable, inicio, fin, días y avance). A la derecha, la línea de tiempo con escala de día, semana, mes o trimestre, la línea de hoy y los fines de semana sombreados. Las tareas se agrupan por responsable, épica o estado, y cada grupo tiene una barra resumen. El color de la barra indica el estado (en plazo, terminada, bloqueada o vencida) y la parte rellena, el avance según la columna en que está. Una tarea con solo fecha de vencimiento aparece como hito (rombo). Las dependencias se dibujan como flechas desde el fin de la tarea previa hasta el inicio de la siguiente; si la siguiente empieza antes de que termine la previa, la flecha es roja discontinua y la tabla avisa del conflicto. Esta vista usa todo el ancho de la página. Arrastra una barra para moverla, o sus extremos para cambiar el inicio o el fin. Con el teclado, usa las flechas, y Mayús + flechas para cambiar el fin. En una tarea sin fechas, pulsa su fila en la línea de tiempo para programarla ese día.
- **Burndown y Burnup:** muestran el estado del sprint en una frase (va a tiempo, en riesgo, sin avance, completado o vencido) e indicadores: % completado, puntos restantes, alcance y su cambio desde el inicio, ritmo actual y ritmo necesario (puntos por día hábil), días hábiles restantes y cierre proyectado. El gráfico sombrea fines de semana y festivos, la guía ideal baja solo en días hábiles, marca «Hoy» y proyecta el ritmo actual. Al pasar el cursor (o con las flechas ← →) se ven los valores de cada día. Incluyen «¿Cómo leer este gráfico?», los datos diarios y la lista de tareas del sprint, y avisan cuántas tareas no tienen puntos.
- **Flujo acumulado:** bandas por estado (con el color de cada estado, si lo tiene), estado del flujo (estable, se acumula trabajo, todo terminado), indicadores de terminadas, trabajo en curso, por empezar, rendimiento (tareas por día hábil) y tiempo estimado en proceso (ley de Little), con valores por día al pasar el cursor y ayuda de lectura.
- **Roadmap:** línea de tiempo de los sprints con su avance y la marca de hoy, estado (en curso, próximo, cerrado, vencido con pendientes), avance de cada épica (por subtareas) y entrega (por lista de chequeo), y tareas abiertas sin sprint.
- **Resumen:** frase de estado, lista «Requiere atención» (bloqueadas, vencidas y por vencer en 7 días; se abren con un clic), barra de carga por responsable y el estado más lento marcado como posible cuello de botella.

Cada tablero puede guardar varios sprints con fechas y meta propias. En cada tarjeta se asigna sprint, responsable, puntos de historia, épica o entrega y, si hace falta, un motivo de bloqueo. El historial de estados se guarda con cada tarea y se incluye en la copia JSON.

Los datos se guardan en el perfil del navegador, en IndexedDB. La primera vez que se abre esta versión, Pulso copia los datos que tenía en `localStorage`. Esa copia antigua se conserva como respaldo. Si el navegador no permite IndexedDB, Pulso sigue usando `localStorage`. La cabecera muestra el tamaño de los datos y avisa si el espacio del navegador supera el 80 %.

**Guardar datos** (al pie del menú lateral) guarda todos los tableros, tareas, responsables y la configuración en un solo archivo `.json`:

- **Archivo en este equipo**: en Chrome o Edge eliges dónde guardar el archivo (por ejemplo en OneDrive o en la carpeta de Google Drive para escritorio) y Pulso lo recuerda; puede guardarlo automáticamente con cada cambio. **Elegir carpeta…** abre el explorador para buscar la carpeta donde se guarda `pulso-datos.json` (pide confirmación si ya existe uno); el diálogo muestra la carpeta y el archivo vinculados, y las ventanas de guardar y abrir empiezan en esa ubicación. En otros navegadores se descarga. **Abrir archivo .json** reemplaza los datos por los del archivo, con confirmación y una copia previa descargada.
- **Google Drive (gratis)**: instala Google Drive para escritorio, pulsa **Guardar en Google Drive…** y elige la unidad «Google Drive › Mi unidad» (normalmente G:). Con el guardado automático, cada cambio queda en el archivo y Drive lo sube a la nube. No requiere claves ni servicios de pago.

La configuración de guardado se recuerda en cada navegador.

### Vida del tablero y menú contraído

Al crear un tablero se indica su **periodo de vida** (inicio y fin); en los tableros existentes se define en **Configurar tablero › General**. Bajo el nombre del tablero se ve el periodo, los días que quedan y el porcentaje transcurrido. En el editor de tareas, junto al vencimiento, Pulso indica la **vida remanente**: los días que le quedan al tablero después del vencimiento de la tarea (o cuántos días se pasa del fin). La tarjeta lo muestra con «⏳ 30 d» (en rojo si vence después del fin del tablero), y el informe gerencial incluye la vida de cada proyecto.

En el computador, el **ancho del menú lateral** se ajusta arrastrando su borde derecho (o con las flechas del teclado sobre el borde); doble clic lo devuelve al ancho normal. Pulso recuerda el ancho elegido.

Para cambiar el orden de los tableros en el menú lateral, usa los botones **▲ Subir** y **▼ Bajar** que aparecen junto al tablero activo o al pasar el cursor sobre cualquiera de ellos (en el teléfono se ven siempre). El nuevo orden se guarda y se aplica también en la barra de iconos.

El menú lateral desplegado usa por defecto un fondo verde claro (se cambia en la configuración general). El botón **«** de su cabecera lo oculta y deja una barra de iconos verde oscuro con los tableros (por sus iniciales), Nuevo tablero, Configurar tablero, Informes, Descargar copia e Importar copia; **»** lo vuelve a mostrar. Pulso recuerda la preferencia. La interfaz usa fuentes y controles compactos en el computador para dejar más área de trabajo; en el teléfono los controles conservan su tamaño táctil.

### Configuración general

El botón **⚙** de la esquina superior derecha abre la configuración de la aplicación, en seis secciones:

1. **General**: nombre de la organización (aparece en los informes) e icono de Pulso, elegido de una galería de iconos minimalistas de [Lucide](https://lucide.dev) (licencia ISC) en blanco sobre uno de ocho fondos oscuros.
2. **Sprints**: los sprints son **comunes a todos los tableros** (existentes y nuevos) y **semanales**: cada uno dura una semana del calendario (según «La semana empieza el») y se llama por su número de semana ISO, por ejemplo «Semana 50 · 2026». Para crearlo basta elegir un día de la semana; Pulso propone la primera semana libre y, como meta, el 75 % (hacia arriba) de las tareas no terminadas que llegarían a él (las del sprint que termina justo antes o del vigente; si no hay, las que están «Sin sprint»), y no permite dos sprints en la misma semana. Un sprint es **vigente** solo entre sus fechas (el sprint activo se calcula solo). Cuando un sprint termina, sus tareas no terminadas pasan al sprint siguiente en el momento en que este empieza; si no hay sprint vigente (o quedó una semana sin sprint), pasan a «Sin sprint». Al actualizar, los sprints existentes se ajustaron a la semana de su inicio (el que incluía hoy, a la semana actual) y los que caían en la misma semana se unieron.
3. **Apariencia**: color del menú lateral desplegado y de la barra de iconos cuando está oculto (el texto se ajusta solo para que se lea bien), tipo de letra de la aplicación (puede cargar las fuentes del sistema) y tamaño del texto (compacto o normal).
4. **Calendario y festivos**: calendario de Colombia, México, España o personalizado; día de inicio de la semana; días no laborables; y lista de festivos por año. **Cargar festivos oficiales** trae los del país y año elegidos (Colombia según la Ley 51 de 1983 e incluye, desde 2027, el 9 de julio de la Ley 2578 de 2026; México según el artículo 74 de la Ley Federal del Trabajo; España, solo los nacionales). Se pueden editar, quitar o añadir festivos propios. Los festivos y días no laborables se sombrean en el Gantt y la vida remanente de cada tarea indica también los días hábiles.
5. **Alertas y tarjetas**: con cuántos días de anticipación se marca una tarea como «Pronto» y si las tarjetas muestran la vida remanente (⏳).
6. **Datos y copias de seguridad**: espacio usado, fecha de la última copia, recordatorio de copia (la cabecera muestra «Copia pendiente» cuando toca) y acceso a **Guardar datos**.

### Informes

El botón **Informes**, al pie del menú lateral, abre tres informes (se cambia entre ellos con los botones de la cabecera), con fecha de corte de hoy. Cada uno empieza con una frase de estado (✓ / ▲ / ✕), indicadores con semáforo, gráficas con detalle al pasar el cursor y una ayuda «¿Cómo leer…?»:

Los indicadores se calculan **con las tareas** (subtareas incluidas; una épica se mide por sus subtareas); el tablero solo sirve para agrupar.

- **Gerencial**: tareas terminadas, índice de cumplimiento (suma del avance real de las tareas ÷ suma del avance que deberían llevar hoy según su inicio y vencimiento: ≥ 0,95 al día, 0,80–0,94 leve atraso, < 0,80 atrasado), cumplimiento de plazos (terminadas a tiempo ÷ terminadas con vencimiento), vencidas, bloqueadas y tareas sin fecha. Gráficas: avance real frente al esperado (todas las tareas y por tablero) y estado de las tareas. Tablas de tareas vencidas, tareas bloqueadas y tareas agrupadas por tablero.
- **Estratégico** (objetivos y capacidad): cumplimiento de los sprints (tareas terminadas dentro del sprint ÷ planificadas, en sprints cerrados), tareas por sprint, épicas y entregas completadas, rendimiento de las últimas 4 semanas frente a las 4 anteriores e hitos vencidos. Gráficas: tareas planificadas frente a terminadas por sprint y tareas terminadas por semana. Tablas de épicas/entregas y de sprints.
- **Operativo** (equipo y tareas): abiertas, vencidas, que vencen en 7 días, bloqueadas, cumplimiento del equipo y terminadas en la semana. Gráfica de carga por responsable (a tiempo, vence pronto, vencida, bloqueada) con su cumplimiento personal, y lista de pendientes ordenada por urgencia.

Puedes ver todos los proyectos o uno solo, y **Imprimir o guardar PDF** genera una versión limpia para compartir.

## Publicación web

Pulso está publicado con GitHub Pages en **https://arsa-arq.github.io/Pulso/**, que abre la aplicación en `dist/`. GitHub Pages publica la rama `main` tal cual, así que cada cambio que llega a `main` queda en la web en uno o dos minutos. El flujo `.github/workflows/comprobar.yml` genera `dist/app.js` y ejecuta las pruebas en cada cambio.

Los datos siguen guardándose en el navegador de cada persona (no hay servidor ni base de datos compartida): cada quien ve solo sus propios tableros. La versión web y la local (127.0.0.1:4317) tienen datos separados; para pasar tus tableros, usa **Descargar copia** en una e **Importar copia** en la otra. La versión local sigue funcionando igual con «Abrir Pulso en Chrome.bat».

## Estructura y pruebas

- `src/app.js`: interfaz, diálogos y eventos.
- `src/model.js`: reglas de datos sin DOM (historial, sprints, métricas, validación de copias).
- `src/charts.js`: burndown, burnup, CFD, roadmap y Gantt.
- `src/storage.js`: IndexedDB con respaldo en `localStorage`.
- `src/dom.js`: utilidades para crear elementos.
- `src/icons.js`: galería de iconos de Lucide (con su licencia ISC).
- `dist/`: lo que abre el navegador (`index.html`, `style.css` y `app.js`). `app.js` se genera a partir de `src/` con `npm run build` y no se edita a mano. El build añade a `index.html` una versión (`app.js?v=…`, `style.css?v=…`) para que el navegador cargue siempre los archivos nuevos.
- `tests/`: pruebas del modelo. Ejecuta `npm test` (Node 20 o superior, sin dependencias).

`npm start` genera `dist/app.js` y arranca el servidor. Si cambias `server.mjs`, detén el servidor con Ctrl+C antes de volver a arrancarlo.

## Etapa 2 · Piloto colaborativo

Antes del piloto, validar con tareas reales en un teléfono que crear, encontrar, mover y completar tareas sea cómodo, y que los datos persistan tras cerrar y volver a abrir la aplicación.

Tras confirmar esa madurez, añadir autenticación, almacenamiento en la nube y permisos por tablero. Incorporar invitaciones y una importación del JSON local. Validar con dos cuentas en dispositivos distintos que los cambios se sincronicen, que las ediciones simultáneas se gestionen de forma previsible y que solo las personas invitadas accedan a los tableros. Ampliar el uso después del piloto.
