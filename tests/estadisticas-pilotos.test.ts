// La estadística de la pista de Adiviná el piloto se calcula de las finales: estas
// pruebas fijan las reglas y avisan si estadisticas.json quedó viejo.
import { describe, expect, it } from "vitest";
import ajustes from "../src/data/estadisticas-ajustes.json";
import carreras from "../src/data/carreras.json";
import estadisticas from "../src/data/estadisticas.json";
import pilotos from "../src/data/pilotos.json";
import sesiones from "../src/data/sesiones.json";
import type { Carrera } from "../src/data/tipos";
import { calcularEstadisticas, contarResultados, type AjustesEstadisticas, type SesionesFecha } from "../src/lib/estadisticas-pilotos";
import { normalizarTexto } from "../src/lib/texto";

const final = (anio: number, fechaNro: number, llegada: string[]): Carrera => ({
    id: `${anio}-${fechaNro}-x`,
    anio,
    fechaNro,
    nombre: "X",
    circuito: "X",
    fecha: `${anio}-01-01`,
    resultados: llegada.map((piloto, indice) => ({
        posicion: indice + 1,
        numero: indice + 1,
        piloto,
        apellido: piloto.split(" ").pop()!,
        marca: "Ford",
        vueltas: 25,
        diferencia: null,
    })),
});

describe("estadística calculada", () => {
    const pilotosPrueba = [
        { id: 1, nombre: "Ana Ganadora" },
        { id: 2, nombre: "Beto Series" },
        { id: 3, nombre: "Ceci Corre" },
        { id: 4, nombre: "Dani Leyenda" },
        { id: 5, nombre: "Ema Nueva" },
        { id: 6, nombre: "José María López" },
    ];
    const finales = [final(2025, 1, ["Ana Ganadora", "Beto Series", "Ceci Corre"]), final(2025, 2, ["Ceci Corre", "Ana Ganadora", "Jose Maria Lopez"])];
    const vacios: AjustesEstadisticas = { pilotos: {}, finalesFaltantes: [] };

    it("victorias primero, después series a mano y si no finales corridas", () => {
        const resultado = calcularEstadisticas(pilotosPrueba, finales, {
            pilotos: { 2: { series: 3 }, 4: { ganadas: 21 } },
            finalesFaltantes: [],
        });
        expect(resultado[1]).toEqual({ tipo: "carrerasGanadas", valor: 1 });
        expect(resultado[2]).toEqual({ tipo: "series", valor: 3 });
        expect(resultado[3]).toEqual({ tipo: "carrerasGanadas", valor: 1 });
        expect(resultado[4]).toEqual({ tipo: "carrerasGanadas", valor: 21 });
        expect(resultado[5]).toBeNull();
        // Los nombres se comparan sin tildes ni mayúsculas.
        expect(resultado[6]).toEqual({ tipo: "carrerasCorridas", valor: 1 });
    });

    it("las series y las poles salen de las sesiones de cada fecha, más las de afuera", () => {
        const sesionesPrueba: SesionesFecha[] = [
            { anio: 2025, fechaNro: 1, fecha: "2025-01-01", series: [{ piloto: "Ema Nueva", numero: 5 }, { piloto: "Beto Series", numero: 2 }], pole: { piloto: "Ema Nueva", numero: 5 } },
            { anio: 2025, fechaNro: 2, fecha: "2025-01-08", series: [], pole: { piloto: "Ceci Corre", numero: 3 } },
        ];
        const resultado = calcularEstadisticas(pilotosPrueba, finales, { pilotos: { 2: { series: 2 } }, finalesFaltantes: [] }, sesionesPrueba);
        expect(resultado[2]).toEqual({ tipo: "series", valor: 3 });
        expect(resultado[5]).toEqual({ tipo: "series", valor: 1 });
        // Con victorias, las series y poles no se muestran.
        expect(resultado[3]).toEqual({ tipo: "carrerasGanadas", valor: 1 });
        const soloPole = calcularEstadisticas([{ id: 7, nombre: "Fede Pole" }], [], vacios, [
            { anio: 2025, fechaNro: 3, fecha: "2025-02-01", series: [], pole: { piloto: "Fede Pole", numero: 7 } },
        ]);
        expect(soloPole[7]).toEqual({ tipo: "clasificaciones", valor: 1 });
    });

    it("cada final nueva suma sola", () => {
        const despues = calcularEstadisticas(pilotosPrueba, [...finales, final(2025, 3, ["Beto Series", "Ema Nueva"])], vacios);
        expect(despues[2]).toEqual({ tipo: "carrerasGanadas", valor: 1 });
        expect(despues[5]).toEqual({ tipo: "carrerasCorridas", valor: 1 });
    });

    it("una final que falta cuenta hasta que llega, y después no se cuenta dos veces", () => {
        const faltante = { anio: 2025, fechaNro: 3, nombre: "X", pilotos: ["Beto Series", "Ema Nueva"], fuente: "prensa" };
        const conFaltante = contarResultados(finales, [faltante]);
        expect(conFaltante.get(normalizarTexto("Beto Series"))).toEqual({ ganadas: 1, corridas: 2 });
        const llego = contarResultados([...finales, final(2025, 3, ["Beto Series", "Ema Nueva"])], [faltante]);
        expect(llego.get(normalizarTexto("Beto Series"))).toEqual({ ganadas: 1, corridas: 2 });
    });

    it("un piloto que figura distinto en los resultados se cruza con nombreEnResultados", () => {
        const resultado = calcularEstadisticas([{ id: 9, nombre: "Juan Bautista De Benedictis" }], [final(2025, 1, ["Juan B. De Benedictis"])], {
            pilotos: { 9: { nombreEnResultados: "Juan B. De Benedictis" } },
            finalesFaltantes: [],
        });
        expect(resultado[9]).toEqual({ tipo: "carrerasGanadas", valor: 1 });
    });
});

describe("datos reales", () => {
    const calculadas = calcularEstadisticas(pilotos, carreras as Carrera[], ajustes as AjustesEstadisticas, sesiones as SesionesFecha[]);

    it("estadisticas.json está al día con las finales (si no: npm run estadisticas)", () => {
        expect(estadisticas).toEqual(calculadas);
    });

    it("todos los pilotos tienen una estadística para la pista", () => {
        expect(pilotos.filter((piloto) => !calculadas[piloto.id]).map((piloto) => piloto.nombre)).toEqual([]);
    });

    it("los que corren aparecen en las finales con el mismo nombre (si no, falta nombreEnResultados)", () => {
        const cuentas = contarResultados(carreras as Carrera[], (ajustes as AjustesEstadisticas).finalesFaltantes);
        const ajustesPilotos = (ajustes as AjustesEstadisticas).pilotos;
        const perdidos = pilotos
            .filter((piloto) => !("retirado" in piloto && piloto.retirado))
            .filter((piloto) => !cuentas.has(normalizarTexto(ajustesPilotos[piloto.id]?.nombreEnResultados ?? piloto.nombre)))
            .map((piloto) => piloto.nombre);
        expect(perdidos).toEqual([]);
    });

    it("una final faltante se borra de los ajustes cuando llega al catálogo", () => {
        const presentes = new Set((carreras as Carrera[]).map((carrera) => carrera.anio + "-" + carrera.fechaNro));
        const llegadas = (ajustes as AjustesEstadisticas).finalesFaltantes.filter((final) => presentes.has(final.anio + "-" + final.fechaNro));
        expect(llegadas.map((final) => `${final.anio} fecha ${final.fechaNro}`), "ya está en carreras.json: sacala de finalesFaltantes").toEqual([]);
    });
});
