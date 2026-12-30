// "Próximos días" del panel de admin: qué pregunta sale cada día en cada juego,
// con la misma selección diaria que usan los juegos. Así se puede revisar antes
// de que salga. Solo lo carga el panel, después de entrar.
//
// La Grilla y Conexiones no están: se arman en el momento según la dificultad
// que elige cada uno, no hay una única pregunta del día para revisar.
import { autos } from "../data/catalogo/autos";
import { circuitos } from "../data/catalogo/circuitos";
import { palabras } from "../data/catalogo/palabras";
import { pilotos } from "../data/catalogo/pilotos";
import { etiquetas, fichasVigentes, vigentes } from "./altas";
import { elegirTrayectoria, type FichaPiloto } from "./extra";
import type { JuegoId } from "./juegos";
import { obtenerSeleccionDiaria } from "./seleccion-diaria";
import { filtrarPalabrasJugables } from "./wordle";

export const JUEGOS_AGENDA = ["piloto", "auto", "circuito", "wordle", "top10", "trayectoria"] as const satisfies readonly JuegoId[];
export type JuegoAgenda = (typeof JUEGOS_AGENDA)[number];

export interface PreguntaAgenda {
    /** Lo que hay que adivinar, corto, para la celda. */
    texto: string;
    /** Más datos para revisar (archivo, año...). */
    detalle: string;
    /** Algo que conviene mirar antes de que salga; null si está todo bien. */
    alerta: string | null;
}

const aFecha = (texto: string) => {
    const [anio, mes, dia] = texto.split("-").map(Number);
    return new Date(anio, mes - 1, dia);
};

/** Los próximos `cantidad` días desde `desde` (AAAA-MM-DD), incluido. */
export function diasDesde(desde: string, cantidad: number): string[] {
    const inicio = aFecha(desde);
    return Array.from({ length: cantidad }, (_, indice) => {
        const dia = new Date(inicio.getFullYear(), inicio.getMonth(), inicio.getDate() + indice);
        return [dia.getFullYear(), String(dia.getMonth() + 1).padStart(2, "0"), String(dia.getDate()).padStart(2, "0")].join("-");
    });
}

const nombreFinal = (id: string) => {
    // "2026-14-rio-cuarto" → "Rio Cuarto 2026 (fecha 14)"
    const [anio, fecha, ...lugar] = id.split("-");
    const sede = lugar.join(" ").replace(/\b\w/g, (letra) => letra.toUpperCase());
    return { texto: `${sede} ${anio}`, detalle: `Final ${Number(fecha)} de ${anio} · ${id}` };
};

/**
 * La pregunta de cada juego en un día.
 * @param idsTop10 las finales jugables, en el orden de la página del Top 10.
 * @param fichas las de /datos/fichas-pilotos.json (Adiviná la campaña); sin ellas, la campaña queda vacía.
 */
export function preguntasDelDia(fecha: string, idsTop10: readonly string[], fichas: readonly FichaPiloto[] | null): Record<JuegoAgenda, PreguntaAgenda | null> {
    const dia = aFecha(fecha);

    // Igual que cada juego: solo entre lo que ya estaba dado de alta ese día (lib/altas.ts).
    const piloto = obtenerSeleccionDiaria(vigentes(pilotos, "pilotos", etiquetas.pilotos, dia), "pilotos", dia);
    const auto = obtenerSeleccionDiaria(vigentes(autos, "autos", etiquetas.autos, dia), "autos", dia);
    const duenio = auto ? pilotos.find((item) => item.id === auto.pilotoId) : undefined;
    const circuito = obtenerSeleccionDiaria(vigentes(circuitos, "circuitos", etiquetas.circuitos, dia), "circuitos", dia);
    const palabra = obtenerSeleccionDiaria(vigentes(filtrarPalabrasJugables(palabras), "palabras", etiquetas.palabras, dia), "wordle", dia);
    const final = obtenerSeleccionDiaria(vigentes(idsTop10, "carreras", etiquetas.carreras, dia), "top10", dia);
    const campania = fichas?.length ? elegirTrayectoria(fichasVigentes(fichas, dia), dia) : null;

    return {
        piloto: piloto && {
            texto: piloto.nombre,
            detalle: `${piloto.marca} · debut ${piloto.anioDebutTC} · ${piloto.provincia}`,
            alerta: !piloto.provincia || !piloto.anioDebutTC ? "Faltan datos del piloto" : null,
        },
        auto: auto && {
            texto: `${duenio?.nombre ?? "¿?"} ${auto.anio ?? ""}`.trim(),
            detalle: auto.archivo,
            alerta: !duenio ? "El piloto del auto no está en pilotos.json" : auto.anio === null ? "Sin año: no hay ronda extra" : null,
        },
        circuito: circuito && {
            texto: circuito.nombre,
            detalle: `${circuito.variante} · ${circuito.ciudad}, ${circuito.provincia}`,
            alerta: null,
        },
        wordle: palabra ? { texto: palabra.toUpperCase(), detalle: `${palabra.length} letras`, alerta: null } : null,
        top10: final ? { ...nombreFinal(final), alerta: null } : null,
        trayectoria: campania && {
            texto: campania.nombre,
            detalle: `${campania.temporadas.length} temporadas · ${campania.marca}`,
            alerta: null,
        },
    };
}
