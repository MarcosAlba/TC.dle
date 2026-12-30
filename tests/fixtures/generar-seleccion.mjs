// Regenera tests/fixtures/seleccion-diaria.json con el código actual.
// Se corre después de sumar algo a un catálogo (con su fecha de alta en
// src/data/altas.json) o después de `npm run carreras`:
//   node tests/fixtures/generar-seleccion.mjs
//
// Se niega si cambia lo que salió cualquier día hasta hoy (hora argentina): eso
// rompería la partida de quien ya jugó y los días del archivo. Pasa si a algo
// nuevo le falta la fecha de alta, si tiene fecha de hoy o anterior, o si se sacó
// o reordenó algo que ya estaba. Para forzarlo igual (solo si sabés lo que hacés):
//   node tests/fixtures/generar-seleccion.mjs --forzar
import { build } from "esbuild";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";

// El cálculo está en TypeScript (tests/ayuda/calcular-seleccion.ts): se
// empaqueta al vuelo y se importa como módulo.
const { outputFiles } = await build({
    entryPoints: [path.join(import.meta.dirname, "../ayuda/calcular-seleccion.ts")],
    bundle: true,
    format: "esm",
    platform: "node",
    write: false,
});
const { calcularSeleccion } = await import("data:text/javascript;base64," + Buffer.from(outputFiles[0].text).toString("base64"));

const destino = path.join(import.meta.dirname, "seleccion-diaria.json");
const nuevo = calcularSeleccion();
const forzar = process.argv.includes("--forzar");
const hoy = new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString().slice(0, 10);

const anterior = JSON.parse(await readFile(destino, "utf8").catch(() => "null"));
const problemas = [];
if (anterior && JSON.stringify(anterior.algoritmo) !== JSON.stringify(nuevo.algoritmo)) {
    problemas.push("Cambió el algoritmo del sorteo: cambiaría lo que salió todos los días.");
}
for (const [modo, datos] of Object.entries(nuevo.modos)) {
    const viejo = anterior?.modos?.[modo];
    if (!viejo?.seleccion || typeof viejo.seleccion[0] !== "string") {
        continue;
    }
    for (let dia = 0; dia < nuevo.dias; dia++) {
        const fecha = new Date(Date.UTC(2026, 0, 1 + dia)).toISOString().slice(0, 10);
        if (fecha > hoy) {
            break;
        }
        if (viejo.seleccion[dia] !== datos.seleccion[dia]) {
            problemas.push(`${modo}, ${fecha}: salía "${viejo.seleccion[dia]}" y ahora saldría "${datos.seleccion[dia]}".`);
        }
    }
}

if (problemas.length && !forzar) {
    process.stderr.write(
        "No regenero el fixture: cambiaría días que ya salieron.\n" +
            problemas.slice(0, 15).map((linea) => "  - " + linea).join("\n") +
            (problemas.length > 15 ? `\n  … y ${problemas.length - 15} más` : "") +
            `\n\nLo nuevo tiene que tener fecha de alta en src/data/altas.json, de mañana (${hoy} + 1) en adelante,` +
            "\ny lo que ya estaba no se saca ni se reordena.\n"
    );
    process.exit(1);
}

await writeFile(destino, JSON.stringify(nuevo) + "\n");
process.stdout.write(`Fixture regenerado: ${destino}${problemas.length ? ` (forzado: ${problemas.length} días cambiados)` : ""}\n`);
