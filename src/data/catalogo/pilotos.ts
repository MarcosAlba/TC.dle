// Un catálogo por módulo: cada juego importa solo el suyo y no baja los demás.
// La estadística de cada piloto no se carga a mano: sale de las finales
// (scripts/estadisticas.mjs la deja en estadisticas.json) y se suma acá.
import datos from "../pilotos.json";
import estadisticas from "../estadisticas.json";
import type { EstadisticaDestacada, Piloto } from "../tipos";

const calculadas = estadisticas as Record<string, EstadisticaDestacada | null>;

export const pilotos: Piloto[] = (datos as Omit<Piloto, "estadisticaDestacada">[]).map((piloto) => ({
    ...piloto,
    estadisticaDestacada: calculadas[piloto.id] ?? null,
}));
