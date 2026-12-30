// Baja del repo tcdle-resultados el catálogo de finales del TC
// (src/data/carreras.json), los ganadores de series y poles de cada fecha
// (src/data/sesiones.json) y las fotos de la ACTC de los pilotos de esas
// carreras que no están en pilotos.json (public/assets/images/pilotos-carreras
// y src/data/fotos-carreras.json).
//
// Usa un tag fijo (no una rama) para que lo que sale cada día no cambie solo:
// para subir de versión se cambia ETIQUETA y se corre `npm run carreras` (o
// `npm run carreras -- <etiqueta>`). Para probar antes de publicar el tag:
// `npm run carreras -- --desde ../tcdle-resultados`. Todo lo bajado se
// commitea, así el build no depende de la red.
import { readFile, mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";

const REPO = "MarcosAlba/tcdle-resultados";
const ETIQUETA = "datos-v2";

const raiz = path.resolve(import.meta.dirname, "..");
const argumentos = process.argv.slice(2);
const indiceDesde = argumentos.indexOf("--desde");
const desde = indiceDesde === -1 ? null : path.resolve(argumentos[indiceDesde + 1]);
const etiqueta = desde ? null : (argumentos[0] ?? ETIQUETA);
const carpetaFotos = path.join(raiz, "public/assets/images/pilotos-carreras");

/** Un archivo del repo: del tag en GitHub o de la carpeta local. */
async function leer(relativa, binario = false) {
    if (desde) {
        return binario ? readFile(path.join(desde, relativa)) : JSON.parse(await readFile(path.join(desde, relativa), "utf8"));
    }
    const url = `https://raw.githubusercontent.com/${REPO}/${etiqueta}/${relativa}`;
    const respuesta = await fetch(url);
    if (!respuesta.ok) {
        throw new Error(`No se pudo bajar ${url} (${respuesta.status})`);
    }
    return binario ? Buffer.from(await respuesta.arrayBuffer()) : respuesta.json();
}

// Mismo criterio que normalizarTexto (src/lib/texto.ts) para cruzar nombres.
const normalizar = (texto) =>
    String(texto || "")
        .normalize("NFD")
        .replace(/[̀-ͯ]/g, "")
        .replace(/[.º°]/g, "")
        .replace(/[^a-zA-Z0-9]+/g, " ")
        .trim()
        .toLowerCase();

try {
    const catalogo = await leer("datos/carreras-tc.json");
    if (catalogo.version !== 1 || !Array.isArray(catalogo.carreras)) {
        throw new Error("El catálogo no tiene el formato esperado (version 1): hay que actualizar TCdle.");
    }
    // Las finales nuevas entran al Top 10 desde mañana: si no, cambiaría la final de todos los
    // días, incluida la de hoy y las del archivo (ver src/lib/altas.ts).
    const archivoCarreras = path.join(raiz, "src/data/carreras.json");
    const archivoAltas = path.join(raiz, "src/data/altas.json");
    const anteriores = new Set(JSON.parse(await readFile(archivoCarreras, "utf8")).map((carrera) => carrera.id));
    const quitadas = [...anteriores].filter((id) => !catalogo.carreras.some((carrera) => carrera.id === id));
    if (quitadas.length) {
        throw new Error(`El catálogo nuevo no trae finales que ya estaban (${quitadas.join(", ")}): cambiaría el Top 10 de los días pasados.`);
    }
    const altas = JSON.parse(await readFile(archivoAltas, "utf8"));
    const manana = new Date(Date.now() - 3 * 60 * 60 * 1000 + 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const nuevas = catalogo.carreras.filter((carrera) => !anteriores.has(carrera.id) && !altas.carreras[carrera.id]);
    for (const carrera of nuevas) {
        altas.carreras[carrera.id] = manana;
    }
    await writeFile(archivoCarreras, JSON.stringify(catalogo.carreras, null, 2) + "\n");
    await writeFile(archivoAltas, JSON.stringify(altas, null, 4) + "\n");
    console.log(`${catalogo.carreras.length} carreras (${etiqueta ?? desde}, generado ${catalogo.generado})`);
    if (nuevas.length) {
        console.log(`${nuevas.length} finales nuevas entran al Top 10 desde el ${manana}: ${nuevas.map((carrera) => carrera.id).join(", ")}`);
    }

    // Ganadores de series y poles de cada fecha: las estadísticas de los pilotos (scripts/estadisticas.mjs).
    // Los tags viejos no lo traen: entonces queda el que había.
    const sesiones = await leer("datos/sesiones-tc.json").catch(() => null);
    if (sesiones) {
        if (sesiones.version !== 1 || !Array.isArray(sesiones.fechas)) {
            throw new Error("Las sesiones no tienen el formato esperado (version 1): hay que actualizar TCdle.");
        }
        const minimas = sesiones.fechas.map(({ anio, fechaNro, fecha, series, pole }) => ({
            anio,
            fechaNro,
            fecha,
            series: series.map(({ piloto, numero }) => ({ piloto, numero })),
            pole: pole && { piloto: pole.piloto, numero: pole.numero },
        }));
        await writeFile(path.join(raiz, "src/data/sesiones.json"), JSON.stringify(minimas, null, 1) + "\n");
        console.log(`${minimas.length} fechas con ganadores de series y pole`);
    } else {
        console.log("Este tag no trae series ni poles (datos/sesiones-tc.json): quedan las que había.");
    }

    const fotos = await leer("datos/fotos-pilotos.json");
    if (fotos.version !== 1 || !Array.isArray(fotos.fotos)) {
        throw new Error("Las fotos no tienen el formato esperado (version 1): hay que actualizar TCdle.");
    }
    // Los pilotos del catálogo ya tienen su foto (y su miniatura): no se duplican.
    const pilotos = JSON.parse(await readFile(path.join(raiz, "src/data/pilotos.json"), "utf8"));
    const conFotoPropia = new Set(pilotos.map((piloto) => normalizar(piloto.nombre)));
    const faltantes = fotos.fotos.filter((foto) => !conFotoPropia.has(normalizar(foto.piloto)));

    // La carpeta queda con exactamente las fotos del catálogo: se borran las que ya no vienen.
    await rm(carpetaFotos, { recursive: true, force: true });
    await mkdir(carpetaFotos, { recursive: true });
    for (const foto of faltantes) {
        await writeFile(path.join(carpetaFotos, foto.archivo), await leer("datos/fotos/" + foto.archivo, true));
    }
    await writeFile(path.join(raiz, "src/data/fotos-carreras.json"), JSON.stringify(faltantes, null, 2) + "\n");
    console.log(`${faltantes.length} fotos de pilotos sin foto propia en ${path.relative(raiz, carpetaFotos)}`);

    // Con las finales, las series y las poles nuevas se recalcula la estadística de cada piloto.
    await import("./estadisticas.mjs");
} catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
}
