# TCdle

Juego diario del Turismo Carretera con cinco modos: adivinar el piloto, el auto, el circuito, el Wordle del TC y el top 10 de una carrera. Cada jugador ve el mismo desafío el mismo día; el progreso y las rachas se guardan en su navegador (`localStorage`) y el desafío cambia a su medianoche.

Hecho con [Astro](https://astro.build) (sitio estático), TypeScript y Svelte para las pantallas de juego. Se publica en Vercel: <https://tc-dle.vercel.app>.

## Desarrollo

Hace falta Node 22 (`.nvmrc`).

```bash
npm install
npm run dev      # servidor de desarrollo en http://localhost:4321/
npm test         # Vitest: lógica, catálogos, imágenes, formato guardado y selección diaria
npm run check    # tipos de Astro, Svelte y TypeScript
npm run build    # genera el sitio en dist/ (npm run preview para verlo)
```

Para probar los temas fuera de fecha: `?halloween=1` prende el de Halloween y `?copa=1` el dorado de la Copa de Oro (quedan prendidos en la pestaña; con `=0` se apagan). Para ver la Copa en plena temporada de Halloween: `?halloween=0&copa=1`.

Cualquier juego se puede jugar en un día anterior con `?dia=AAAA-MM-DD` (es lo que usa el archivo, `/archivo.html`). Esas partidas se guardan en otra clave (`partidaTCdle*Archivo`) y no suman a la racha.

## Dónde está cada cosa

- `src/data/`: catálogos en JSON (pilotos, autos, circuitos, palabras), `calendario.ts` y `copa-de-oro.ts` (pilotos y fechas de la Copa de cada temporada, a mano). `carreras.json` (finales del TC desde 2010) no se edita a mano: viene del repo [tcdle-resultados](https://github.com/MarcosAlba/tcdle-resultados) con `npm run carreras`. `tipos.ts` es el esquema y documenta cada campo; `validar.ts` frena el build si un dato está mal.
- `src/lib/`: lógica en TypeScript puro y con tests (selección diaria, partida, rachas, buscador, calendario, wordle).
- `src/games/` y `src/components/`: pantallas de juego y piezas compartidas en Svelte.
- `src/pages/`: la portada, el archivo, la 404 y una página por juego en `pages/*.html` (esos nombres no se tocan: hay links compartidos).
- `src/styles/`: `tokens.css` es la única fuente de colores y define como variables los temas de Halloween y de la Copa de Oro y el modo de alto contraste.
- `public/assets/images/`: fotos, autos, siluetas y logos. Después de sumar fotos nuevas, `npm run imagenes` las optimiza sin pérdida visible. Las tarjetas de vista previa al compartir están en `og/`: se regeneran con la herramienta `/pages/tarjetas-og` de `npm run dev`.

## Cuidado con los catálogos

El piloto, el auto, el circuito, la palabra y la final del Top 10 de cada día salen de mezclar el catálogo con una semilla que depende de su **orden y su cantidad**. Por eso cada día se sortea solo entre lo que ya estaba dado de alta ese día (`src/lib/altas.ts`): así lo nuevo no cambia los días que ya salieron.

Para sumar un piloto, un auto, un circuito o una palabra:

1. Agregalo al final de su JSON (`pilotos.json`, `autos.json`, `circuitos.json`, `palabras.json`).
2. En `src/data/altas.json`, poné su fecha de alta, **de mañana en adelante**: el id del piloto o del circuito, el nombre de archivo del auto o la palabra. Por ejemplo `"pilotos": { "120": "2026-11-23" }`. Lo que no figura ahí estuvo siempre.
3. Corré `node tests/fixtures/generar-seleccion.mjs`. Se niega si cambia lo que salió cualquier día hasta hoy y dice cuál.

Las finales nuevas no hace falta anotarlas: `npm run carreras` les pone fecha de mañana sola. Lo que ya está no se saca, no se reordena y no se renombra (para el auto, la etiqueta es el nombre de archivo). `tests/seleccion-catalogos.test.ts` avisa si algo de eso cambió.

Queda un caso sin cubrir: los resultados nuevos de `npm run carreras` cambian las fichas de los pilotos (victorias, temporadas), y con eso pueden cambiar la Grilla, Conexiones y la Campaña de los días pasados. Sumar pilotos a esos juegos (con fecha de alta) no los cambia.

Tampoco se cambian las claves ni el formato de lo que se guarda en `localStorage` (`partidaTCdle*`, `rachasTCdle`, `tcdleIntro*Vista`; el resumen del día y el historial del archivo van aparte, en `tcdleResumenDia` y `tcdleHistorial`): `tests/almacenamiento-contrato.test.ts` lo fija.

## Pistas de Adiviná el piloto

Las tres pistas se abren con 3, 5 y 7 errores: la estadística, el número de auto y el dato peculiar. El número y el dato se cargan en `pilotos.json`. A los que ya no corren (`retirado`, o `ultimaTemporada` para los que dejaron hace poco sin sacarlos de Conexiones) la pista dice el número de su última carrera.

La estadística no se carga a mano: `scripts/estadisticas.mjs` la calcula de las finales (`src/lib/estadisticas-pilotos.ts`) y la deja en `src/data/estadisticas.json`. Corre sola en `npm run carreras`, `npm run dev` y `npm run build`, así cada fecha nueva suma victorias, finales corridas, series ganadas y poles. Las finales salen de `carreras.json` y las series y poles de `sesiones.json`, los dos de tcdle-resultados. Es la primera que el piloto tenga de: carreras ganadas, series ganadas, poles, finales corridas.

Lo que las finales no tienen va en `src/data/estadisticas-ajustes.json`:

- `pilotos`: por id, las victorias y carreras de antes de 2010 o de carreras especiales (`ganadas`, `corridas`), y las series o poles de antes de 2010 (`series`, `poles`).
- `finalesFaltantes`: finales que todavía no están en `carreras.json` (la ACTC no publicó la tabla). Cuentan para las estadísticas hasta que llegan; cuando llegan, el script las saca de la lista solo.

## Despliegue

Vercel publica `main` solo: detecta Astro, ejecuta `npm run build` y sirve `dist` desde la raíz, que es la base por defecto de `astro.config.mjs`. `.github/workflows/verificar.yml` corre los tests, los tipos y el build en cada push y pull request para avisar si algo se rompe antes de publicar. Para publicar en GitHub Pages como página de proyecto hay que construir con `SITIO_BASE=/TC.dle SITIO_URL=https://marcosalba.github.io`.

## Reportes, sugerencias y panel de admin

Los jugadores reportan la pregunta del día con la bandera del encabezado o con "¿Algún dato está mal?" debajo del resultado, y sugieren pilotos, autos o ideas en `/sugerir.html` (enlace "Sugerir" en el pie y en Acerca de). Todo va a `api/envios.js` y se guarda en el mismo Upstash Redis del contador.

El panel está en `/admin.html`: no tiene enlaces desde el sitio y no se indexa. Muestra los números del día, los reportes agrupados por pregunta, las sugerencias agrupadas por piloto o auto (con cuántas veces se pidieron) y las preguntas de los próximos 14 días para revisarlas antes de que salgan. Para que funcione hay que cargar en Vercel la variable `ADMIN_CLAVE` (una contraseña larga); sin ella el panel responde 503. Cambiarla cierra todas las sesiones abiertas.

El panel no edita el sitio: los arreglos se hacen en los catálogos y se publican como siempre. En `npm run dev` las funciones de `/api` no corren; para probarlas hace falta `vercel dev` o publicar una vista previa.
