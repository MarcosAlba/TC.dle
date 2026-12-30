// Fecha de alta de lo que se suma a un catálogo, para no cambiar los días que ya
// salieron.
//
// El sorteo de cada día mezcla el catálogo con una semilla que depende de su
// orden y su cantidad: sumar un piloto cambiaba el piloto de TODOS los días,
// incluido el de hoy (para quien ya jugó) y los del archivo. Ahora cada día se
// sortea solo entre lo que ya estaba dado de alta ese día. Lo que no figura en
// src/data/altas.json estuvo siempre; lo nuevo entra con fecha de mañana en
// adelante y solo cambia los días desde esa fecha.
//
// La etiqueta de cada elemento es lo que lo identifica en altas.json y en el
// fixture de los tests: el id del piloto y del circuito, el nombre de archivo
// del auto, la palabra y el id de la final.
import altas from "../data/altas.json";
import type { Auto, Circuito, Piloto } from "../data/tipos";
import { obtenerFechaLocal } from "./fechas";
import type { FichaPiloto } from "./extra";

export type CatalogoConAlta = "pilotos" | "autos" | "circuitos" | "palabras" | "carreras";

const ALTAS = altas as Record<CatalogoConAlta, Record<string, string>>;

export const etiquetas = {
    pilotos: (piloto: Pick<Piloto | FichaPiloto, "id">) => String(piloto.id),
    autos: (auto: Pick<Auto, "archivo">) => auto.archivo,
    circuitos: (circuito: Pick<Circuito, "id">) => circuito.id,
    palabras: (palabra: string) => palabra,
    carreras: (id: string) => id,
};

/** La fecha de alta de un elemento ("AAAA-MM-DD"), o null si estuvo desde siempre. */
export function fechaDeAlta(catalogo: CatalogoConAlta, etiqueta: string): string | null {
    return ALTAS[catalogo][etiqueta] ?? null;
}

/**
 * Los elementos que ya estaban ese día, en el orden del catálogo. Sin altas
 * pendientes devuelve todo: el sorteo da exactamente lo mismo que antes.
 */
export function vigentes<T>(
    elementos: readonly T[],
    catalogo: CatalogoConAlta,
    etiqueta: (elemento: T) => string,
    fecha: Date,
    altasCatalogo: Record<string, string> = ALTAS[catalogo]
): T[] {
    const dia = obtenerFechaLocal(fecha);
    return elementos.filter((elemento) => {
        const alta = altasCatalogo[etiqueta(elemento)];
        return !alta || alta <= dia;
    });
}

/** Las fichas de pilotos (Grilla, Conexiones y Campaña) que ya estaban ese día. */
export const fichasVigentes = (fichas: readonly FichaPiloto[], fecha: Date) => vigentes(fichas, "pilotos", etiquetas.pilotos, fecha);
