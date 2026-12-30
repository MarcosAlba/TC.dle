// Calendario de carreras de TC para la cuenta regresiva de la portada.
// Se carga a mano: una entrada por fecha, con la hora de largada de la final
// en hora argentina (-03:00). La final del TC es siempre el domingo a las 14.
// La portada muestra la primera carrera que todavía no largó y oculta el
// bloque si no queda ninguna.

export interface Carrera {
    /** Número de fecha del campeonato. */
    fecha: number;
    lugar: string;
    /** Opcional: nombre del SVG (sin extensión) en public/assets/images/circuitos. */
    circuito?: string;
    /** Opcional: el circuito como figura en carreras.json, para mostrar el último ganador ahí. */
    circuitoResultados?: string;
    /** ISO 8601 con zona horaria. */
    largada: string;
}

export const calendarioTC: Carrera[] = [
    {
        fecha: 12,
        lugar: "San Nicolás",
        circuito: "san-nicolas",
        circuitoResultados: "Ciudad San Nicolás - Buenos Aires",
        largada: "2026-10-04T14:00:00-03:00",
    },
    {
        fecha: 13,
        lugar: "Rosario",
        circuito: "rosario",
        circuitoResultados: "Rosario- Santa Fe",
        largada: "2026-10-25T14:00:00-03:00",
    },
    {
        fecha: 14,
        lugar: "Río Cuarto",
        circuito: "rio-cuarto",
        circuitoResultados: "Parque Ciudad de Río Cuarto",
        largada: "2026-11-15T14:00:00-03:00",
    },
    {
        fecha: 15,
        lugar: "La Plata",
        circuito: "la-plata-sin-chicana",
        circuitoResultados: "Roberto José Mouras - La Plata",
        largada: "2026-12-06T14:00:00-03:00",
    },
    // Temporada 2027: por ahora la ACTC confirmó solo la sede de la primera fecha (calendario
    // del 15/12/2026). Las demás se suman cuando se confirmen. La hora es la habitual.
    {
        fecha: 1,
        lugar: "Rosario",
        circuito: "rosario",
        circuitoResultados: "Rosario- Santa Fe",
        largada: "2027-02-14T14:00:00-03:00",
    },
];
