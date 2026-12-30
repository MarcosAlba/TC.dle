// La estadística de la pista de Adiviná el piloto ("Carreras ganadas: 12."), calculada
// sola a partir de las finales en vez de cargarla a mano: se actualiza cada vez que
// entran resultados nuevos con `npm run carreras`.
//
//   carreras ganadas  = finales ganadas en carreras.json + las de afuera
//   carreras corridas = finales en las que largó en carreras.json + las de afuera
//   series ganadas    = series ganadas en sesiones.json + las de afuera
//   poles             = poles en sesiones.json + las de afuera
//
// "Las de afuera" (src/data/estadisticas-ajustes.json) son lo que esos resultados no
// tienen: lo anterior a 2010 (empiezan ese año) y las carreras especiales, como los
// 1000 km. Se cargan una vez y no cambian. Las finales que todavía no llegaron al
// catálogo van en `finalesFaltantes` del mismo archivo: cuentan para las
// estadísticas hasta que llegan de verdad, y desde ahí se ignoran (no se cuentan dos veces).
//
// Se elige la más significativa que tenga: victorias, si no series, si no poles, si no finales corridas.
// Las series y las poles salen de src/data/sesiones.json (tcdle-resultados, desde 2010).
import type { Carrera, EstadisticaDestacada, Piloto } from "../data/tipos";
import { normalizarTexto } from "./texto";

export interface AjustePiloto {
    /** Victorias que no están en los resultados (antes de 2010, carreras especiales). */
    ganadas?: number;
    /** Carreras corridas que no están en los resultados (antes de 2010). */
    corridas?: number;
    /** Series ganadas que no están en sesiones.json (antes de 2010 o fechas sin publicar). */
    series?: number;
    /** Poles que no están en sesiones.json. */
    poles?: number;
    /** Cómo figura en los resultados, si es distinto de su nombre en pilotos.json. */
    nombreEnResultados?: string;
    /** Por qué tiene ajustes, para quien lo revise. */
    nota?: string;
}

/** Una final que falta en carreras.json: solo lo que hace falta para contar. */
export interface FinalFaltante {
    anio: number;
    fechaNro: number;
    nombre: string;
    /** Los pilotos que largaron, en orden de llegada: el primero es el ganador. */
    pilotos: string[];
    fuente: string;
}

/** Series y pole de una fecha (datos/sesiones-tc.json de tcdle-resultados). */
export interface SesionesFecha {
    anio: number;
    fechaNro: number;
    fecha: string;
    series: { piloto: string; numero: number }[];
    pole: { piloto: string; numero: number } | null;
}

/** Series y poles ganadas por cada piloto, por nombre normalizado. */
export function contarSesiones(sesiones: readonly SesionesFecha[]): Map<string, { series: number; poles: number }> {
    const cuentas = new Map<string, { series: number; poles: number }>();
    const sumar = (nombre: string, campo: "series" | "poles") => {
        const clave = normalizarTexto(nombre);
        const cuenta = cuentas.get(clave) ?? { series: 0, poles: 0 };
        cuenta[campo]++;
        cuentas.set(clave, cuenta);
    };
    for (const fecha of sesiones) {
        for (const ganador of fecha.series) sumar(ganador.piloto, "series");
        if (fecha.pole) sumar(fecha.pole.piloto, "poles");
    }
    return cuentas;
}

export interface AjustesEstadisticas {
    pilotos: Record<string, AjustePiloto>;
    finalesFaltantes: FinalFaltante[];
}

interface Llegada {
    clave: string;
    gano: boolean;
}

/** Quién largó cada final (catálogo más las faltantes que todavía no llegaron). */
function llegadas(carreras: readonly Carrera[], faltantes: readonly FinalFaltante[]): Llegada[][] {
    const presentes = new Set(carreras.map((carrera) => carrera.anio + "-" + carrera.fechaNro));
    return [
        ...carreras.map((carrera) => carrera.resultados.map((resultado) => ({ clave: normalizarTexto(resultado.piloto), gano: resultado.posicion === 1 }))),
        ...faltantes
            .filter((final) => !presentes.has(final.anio + "-" + final.fechaNro))
            .map((final) => final.pilotos.map((nombre, indice) => ({ clave: normalizarTexto(nombre), gano: indice === 0 }))),
    ];
}

/** Victorias y carreras de cada piloto en los resultados, por nombre normalizado. */
export function contarResultados(carreras: readonly Carrera[], faltantes: readonly FinalFaltante[] = []): Map<string, { ganadas: number; corridas: number }> {
    const cuentas = new Map<string, { ganadas: number; corridas: number }>();
    for (const final of llegadas(carreras, faltantes)) {
        for (const { clave, gano } of final) {
            const cuenta = cuentas.get(clave) ?? { ganadas: 0, corridas: 0 };
            cuenta.corridas++;
            if (gano) {
                cuenta.ganadas++;
            }
            cuentas.set(clave, cuenta);
        }
    }
    return cuentas;
}

/** La estadística de cada piloto (por id), o null si no tiene nada para mostrar. */
export function calcularEstadisticas(
    pilotos: readonly Pick<Piloto, "id" | "nombre">[],
    carreras: readonly Carrera[],
    ajustes: AjustesEstadisticas,
    sesiones: readonly SesionesFecha[] = []
): Record<string, EstadisticaDestacada | null> {
    const cuentas = contarResultados(carreras, ajustes.finalesFaltantes);
    const cuentasSesiones = contarSesiones(sesiones);
    const resultado: Record<string, EstadisticaDestacada | null> = {};
    for (const piloto of pilotos) {
        const ajuste = ajustes.pilotos[piloto.id] ?? {};
        const clave = normalizarTexto(ajuste.nombreEnResultados ?? piloto.nombre);
        const cuenta = cuentas.get(clave) ?? { ganadas: 0, corridas: 0 };
        const cuentaSesiones = cuentasSesiones.get(clave) ?? { series: 0, poles: 0 };
        const ganadas = (ajuste.ganadas ?? 0) + cuenta.ganadas;
        const series = (ajuste.series ?? 0) + cuentaSesiones.series;
        const poles = (ajuste.poles ?? 0) + cuentaSesiones.poles;
        const corridas = (ajuste.corridas ?? 0) + cuenta.corridas;
        resultado[piloto.id] =
            ganadas > 0
                ? { tipo: "carrerasGanadas", valor: ganadas }
                : series > 0
                  ? { tipo: "series", valor: series }
                  : poles > 0
                    ? { tipo: "clasificaciones", valor: poles }
                    : corridas > 0
                      ? { tipo: "carrerasCorridas", valor: corridas }
                      : null;
    }
    return resultado;
}
