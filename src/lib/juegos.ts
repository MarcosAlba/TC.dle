// Los juegos del día, en el orden en que se sugieren. Las claves de
// partida y los ids son parte del formato guardado en el navegador de quien
// ya jugó (tests/almacenamiento-contrato.test.ts): no se renombran.

export type JuegoId = "piloto" | "auto" | "circuito" | "wordle" | "top10" | "trayectoria" | "grilla" | "conexiones";

export interface Juego {
    id: JuegoId;
    nombre: string;
    corto: string;
    /** Archivo dentro de /pages: los links compartidos apuntan acá. */
    archivo: string;
    clavePartida: string;
    /** Clave del localStorage que recuerda que hoy ya se vio la introducción. */
    claveIntro: string;
}

/** Todos, también los pausados: para leer lo guardado y para el panel. */
export const TODOS_LOS_JUEGOS: readonly Juego[] = [
    {
        id: "piloto",
        nombre: "Adiviná el piloto",
        corto: "Piloto",
        archivo: "adivinar-el-piloto.html",
        clavePartida: "partidaTCdle",
        claveIntro: "tcdleIntroPilotoVista",
    },
    {
        id: "auto",
        nombre: "Adiviná el auto",
        corto: "Auto",
        archivo: "adivinar-el-auto.html",
        clavePartida: "partidaTCdleAuto",
        claveIntro: "tcdleIntroAutoVista",
    },
    {
        id: "circuito",
        nombre: "Adiviná el circuito",
        corto: "Circuito",
        archivo: "adivinar-el-circuito.html",
        clavePartida: "partidaTCdleCircuito",
        claveIntro: "tcdleIntroCircuitoVista",
    },
    {
        id: "wordle",
        nombre: "Wordle del TC",
        corto: "Wordle",
        archivo: "tcdle-wordle.html",
        clavePartida: "partidaTCdleWordle",
        claveIntro: "tcdleIntroWordleVista",
    },
    {
        id: "top10",
        nombre: "Top 10 de la carrera",
        corto: "Top 10",
        archivo: "top-10-de-la-carrera.html",
        clavePartida: "partidaTCdleTop10",
        claveIntro: "tcdleIntroTop10Vista",
    },
    {
        id: "trayectoria",
        nombre: "Adiviná la campaña",
        corto: "Campaña",
        archivo: "adivinar-la-campana.html",
        clavePartida: "partidaTCdleTrayectoria",
        claveIntro: "tcdleIntroTrayectoriaVista",
    },
    {
        id: "grilla",
        nombre: "Grilla TC",
        corto: "Grilla",
        archivo: "grilla-tc.html",
        clavePartida: "partidaTCdleGrilla",
        claveIntro: "tcdleIntroGrillaVista",
    },
    {
        id: "conexiones",
        nombre: "Conexiones TC",
        corto: "Conexiones",
        archivo: "conexiones-tc.html",
        clavePartida: "partidaTCdleConexiones",
        claveIntro: "tcdleIntroConexionesVista",
    },
];

/**
 * Juegos fuera del sitio mientras se arreglan. No aparecen en la portada, el archivo, el
 * "Seguí", el resumen del día, los atajos ni el sitemap; lo guardado en el navegador no se
 * toca. Para que vuelvan: sacarlos de acá y borrar su redirección en vercel.json.
 */
export const JUEGOS_PAUSADOS: readonly JuegoId[] = ["grilla", "conexiones"];

/** Los juegos que se pueden jugar hoy, en el orden en que se sugieren. */
export const JUEGOS: readonly Juego[] = TODOS_LOS_JUEGOS.filter((juego) => !JUEGOS_PAUSADOS.includes(juego.id));

export function obtenerJuego(id: JuegoId): Juego {
    const juego = TODOS_LOS_JUEGOS.find((item) => item.id === id);

    if (!juego) {
        throw new Error("Juego desconocido: " + id);
    }

    return juego;
}
