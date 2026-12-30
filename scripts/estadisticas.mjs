// Calcula la estadística de cada piloto (la pista de Adiviná el piloto) a partir de las
// finales y la guarda en src/data/estadisticas.json, que es lo que usa el juego.
// Corre sola en `npm run carreras`, `npm run dev` y `npm run build`; el cálculo está
// en src/lib/estadisticas-pilotos.ts y lo que no sale de los resultados, en
// src/data/estadisticas-ajustes.json.
//   node scripts/estadisticas.mjs
import { build } from "esbuild";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";

const raiz = path.resolve(import.meta.dirname, "..");
const leer = async (relativa) => JSON.parse(await readFile(path.join(raiz, relativa), "utf8"));

const { outputFiles } = await build({
    entryPoints: [path.join(raiz, "src/lib/estadisticas-pilotos.ts")],
    bundle: true,
    format: "esm",
    platform: "node",
    write: false,
});
const { calcularEstadisticas } = await import("data:text/javascript;base64," + Buffer.from(outputFiles[0].text).toString("base64"));

const [pilotos, carreras, ajustes, sesiones] = await Promise.all([
    leer("src/data/pilotos.json"),
    leer("src/data/carreras.json"),
    leer("src/data/estadisticas-ajustes.json"),
    // Series y poles de cada fecha (tcdle-resultados). Sin el archivo, se cuentan solo los ajustes.
    leer("src/data/sesiones.json").catch(() => []),
]);
// Las finales que faltaban y ya llegaron al catálogo salen de la lista (cuentan desde carreras.json).
const presentes = new Set(carreras.map((carrera) => carrera.anio + "-" + carrera.fechaNro));
const llegadas = ajustes.finalesFaltantes.filter((final) => presentes.has(final.anio + "-" + final.fechaNro));
if (llegadas.length) {
    ajustes.finalesFaltantes = ajustes.finalesFaltantes.filter((final) => !llegadas.includes(final));
    await writeFile(path.join(raiz, "src/data/estadisticas-ajustes.json"), JSON.stringify(ajustes, null, 4) + "\n");
    console.log(`Ya llegaron a carreras.json: ${llegadas.map((final) => `${final.anio} fecha ${final.fechaNro} (${final.nombre})`).join(", ")}. Salen de finalesFaltantes.`);
}

const destino = path.join(raiz, "src/data/estadisticas.json");
const nuevas = calcularEstadisticas(pilotos, carreras, ajustes, sesiones);
const anteriores = await leer("src/data/estadisticas.json").catch(() => ({}));

const texto = (e) => (e ? `${e.tipo} ${e.valor}` : "nada");
const cambios = pilotos
    .filter((piloto) => texto(anteriores[piloto.id]) !== texto(nuevas[piloto.id]))
    .map((piloto) => `  ${piloto.nombre}: ${texto(anteriores[piloto.id])} → ${texto(nuevas[piloto.id])}`);

await writeFile(destino, JSON.stringify(nuevas, null, 4) + "\n");
console.log(cambios.length ? `Estadísticas actualizadas (${cambios.length}):\n${cambios.join("\n")}` : "Estadísticas al día.");
