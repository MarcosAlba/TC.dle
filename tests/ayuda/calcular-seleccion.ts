// Calcula la selección diaria con el código actual del sitio. Lo usan el test
// que compara contra el fixture y el script que lo regenera.
import autos from "../../src/data/autos.json";
import carreras from "../../src/data/carreras.json";
import circuitos from "../../src/data/circuitos.json";
import palabras from "../../src/data/palabras.json";
import pilotos from "../../src/data/pilotos.json";
import type { Carrera } from "../../src/data/tipos";
import { etiquetas, fechaDeAlta, vigentes, type CatalogoConAlta } from "../../src/lib/altas";
import { obtenerSeleccionDiaria } from "../../src/lib/seleccion-diaria";
import { obtenerCarrerasJugables } from "../../src/lib/top10";
import { filtrarPalabrasJugables } from "../../src/lib/wordle";

const FECHA_INICIO = [2026, 0, 1];
const DIAS = 730;
const CLAVES = ["pilotos", "autos", "circuitos", "wordle"];
const CANTIDADES = [1, 2, 3, 10, 31, 56, 65, 98, 109];

interface Modo {
    /** El catálogo tal cual lo sortea el juego. */
    elementos: unknown[];
    /** Dónde se busca su fecha de alta (src/data/altas.json). */
    catalogo: CatalogoConAlta;
    /** La clave del sorteo (semilla). */
    clave: string;
    etiqueta: (elemento: any) => string;
}

// La etiqueta de cada modo es lo que identifica al elemento en el fixture y en altas.json:
// el id del piloto, el nombre de archivo del auto, el id del circuito, la palabra y el id de la final.
export const modos: Record<string, Modo> = {
    pilotos: { elementos: pilotos, catalogo: "pilotos", clave: "pilotos", etiqueta: etiquetas.pilotos },
    autos: { elementos: autos, catalogo: "autos", clave: "autos", etiqueta: etiquetas.autos },
    circuitos: { elementos: circuitos, catalogo: "circuitos", clave: "circuitos", etiqueta: etiquetas.circuitos },
    wordle: { elementos: filtrarPalabrasJugables(palabras), catalogo: "palabras", clave: "wordle", etiqueta: etiquetas.palabras },
    top10: {
        elementos: obtenerCarrerasJugables(carreras as Carrera[]).map((carrera) => carrera.id),
        catalogo: "carreras",
        clave: "top10",
        etiqueta: etiquetas.carreras,
    },
};

export function fechaDelDia(numero: number): Date {
    return new Date(FECHA_INICIO[0], FECHA_INICIO[1], FECHA_INICIO[2] + numero, 12);
}

export interface Seleccion {
    desde: string;
    dias: number;
    algoritmo: Record<string, unknown[]>;
    modos: Record<string, { catalogo: [string, string | null][]; seleccion: string[] }>;
}

export function calcularSeleccion(): Seleccion {
    const resultado: Seleccion = { desde: "2026-01-01", dias: DIAS, algoritmo: {}, modos: {} };

    for (const cantidad of CANTIDADES) {
        const elementos = Array.from({ length: cantidad }, (_, indice) => indice);
        for (const clave of [...CLAVES, "otra"]) {
            resultado.algoritmo[`${clave}:${cantidad}`] = Array.from({ length: 60 }, (_, dia) =>
                obtenerSeleccionDiaria(elementos, clave, fechaDelDia(dia))
            );
        }
    }

    for (const [nombre, modo] of Object.entries(modos)) {
        resultado.modos[nombre] = {
            catalogo: modo.elementos.map((elemento) => {
                const etiqueta = modo.etiqueta(elemento);
                return [etiqueta, fechaDeAlta(modo.catalogo, etiqueta)];
            }),
            seleccion: Array.from({ length: DIAS }, (_, dia) => {
                const fecha = fechaDelDia(dia);
                return modo.etiqueta(obtenerSeleccionDiaria(vigentes(modo.elementos, modo.catalogo, modo.etiqueta, fecha), modo.clave, fecha));
            }),
        };
    }

    return resultado;
}
