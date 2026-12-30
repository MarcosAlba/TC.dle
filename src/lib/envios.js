// Reportes de una pregunta y sugerencias de pilotos o autos: los motivos, los
// estados y la validación de lo que manda la gente. En JavaScript (no TS) porque
// lo usan las dos puntas: el sitio (la hoja de reporte, la página de sugerir y el
// panel de admin) y las funciones de Vercel (api/envios.js y api/admin.js).

/** @typedef {"piloto" | "auto" | "circuito" | "wordle" | "top10" | "trayectoria" | "grilla" | "conexiones"} JuegoId */

export const JUEGOS_REPORTABLES = ["piloto", "auto", "circuito", "wordle", "top10", "trayectoria", "grilla", "conexiones"];

/** Motivos que valen para cualquier juego; cada juego suma los suyos adelante. */
const MOTIVOS_COMUNES = [
    { id: "dato", texto: "Un dato está mal" },
    { id: "buscador", texto: "No encuentro la respuesta en el buscador" },
    { id: "otro", texto: "Otra cosa" },
];

/** @type {Record<string, { id: string, texto: string }[]>} */
const MOTIVOS_PROPIOS = {
    piloto: [{ id: "pista", texto: "Una pista (marca, año, provincia…) está mal" }],
    auto: [
        { id: "foto", texto: "La foto no corresponde a ese auto" },
        { id: "anio", texto: "El año del auto está mal" },
    ],
    circuito: [{ id: "trazado", texto: "El trazado o el nombre del circuito está mal" }],
    wordle: [{ id: "palabra", texto: "No acepta una palabra que existe" }],
    top10: [{ id: "orden", texto: "El orden de la clasificación está mal" }],
    trayectoria: [{ id: "temporada", texto: "Una temporada (victorias, podios, marca) está mal" }],
    grilla: [{ id: "respuesta", texto: "No acepta un piloto que cumple las dos condiciones" }],
    conexiones: [{ id: "grupo", texto: "Un piloto no corresponde a su grupo" }],
};

/** Los motivos que se ofrecen al reportar un juego, en orden. */
export function motivosDe(juego) {
    return [...(MOTIVOS_PROPIOS[juego] ?? []), ...MOTIVOS_COMUNES];
}

/** El texto de un motivo, para el panel; el id si ya no existe. */
export function textoMotivo(juego, motivo) {
    return motivosDe(juego).find((item) => item.id === motivo)?.texto ?? motivo;
}

export const CLASES_SUGERENCIA = ["piloto", "auto", "idea"];
export const MARCAS = ["Chevrolet", "Ford", "Dodge", "Torino", "Toyota", "Otra"];

export const ESTADOS = ["nuevo", "revisando", "arreglado", "descartado"];
export const NOMBRES_ESTADO = { nuevo: "Nuevo", revisando: "Revisando", arreglado: "Arreglado", descartado: "Descartado" };

export const LARGO_TEXTO = 600;
const LARGO_CAMPO = 80;
const LARGO_ENLACE = 300;

const texto = (valor, largo) => (typeof valor === "string" ? valor.replace(/\s+/g, " ").trim().slice(0, largo) : "");

/** "Juan Bautista De Benédictis" → "juan-bautista-de-benedictis": junta pedidos del mismo piloto escritos distinto. */
export function normalizarNombre(nombre) {
    return String(nombre)
        .normalize("NFD")
        .replace(/[̀-ͯ]/g, "")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "");
}

/** Solo enlaces http(s); cualquier otra cosa se descarta. */
function enlaceValido(valor) {
    const enlace = texto(valor, LARGO_ENLACE);
    if (!enlace) {
        return "";
    }
    try {
        const url = new URL(enlace);
        return url.protocol === "https:" || url.protocol === "http:" ? url.href : null;
    } catch {
        return null;
    }
}

const FECHA = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Valida un reporte. Devuelve el reporte limpio o un texto con el error.
 * @param {unknown} datos
 * @param {string} hoy fecha de hoy (AAAA-MM-DD, hora argentina): no se reportan días que todavía no salieron.
 */
export function validarReporte(datos, hoy) {
    const { juego, fecha, motivo } = /** @type {Record<string, unknown>} */ (datos ?? {});
    if (typeof juego !== "string" || !JUEGOS_REPORTABLES.includes(juego)) {
        return "Juego inválido";
    }
    if (typeof fecha !== "string" || !FECHA.test(fecha) || fecha < "2024-01-01" || fecha > hoy) {
        return "Fecha inválida";
    }
    if (typeof motivo !== "string" || !motivosDe(juego).some((item) => item.id === motivo)) {
        return "Motivo inválido";
    }
    return { juego, fecha, motivo, texto: texto(/** @type {any} */ (datos).texto, LARGO_TEXTO) };
}

/**
 * Valida una sugerencia y le arma el grupo: los pedidos del mismo piloto (o del mismo auto
 * y año) caen en el mismo grupo y se cuentan juntos.
 * @param {unknown} datos
 * @returns {string | { grupo: string, sugerencia: Record<string, string | number | null> }}
 */
export function validarSugerencia(datos) {
    const entrada = /** @type {Record<string, unknown>} */ (datos ?? {});
    const clase = entrada.clase;
    if (typeof clase !== "string" || !CLASES_SUGERENCIA.includes(clase)) {
        return "Tipo de sugerencia inválido";
    }
    const enlace = enlaceValido(entrada.enlace);
    if (enlace === null) {
        return "El enlace tiene que empezar con https://";
    }
    const comentario = texto(entrada.texto, LARGO_TEXTO);
    const firma = texto(entrada.firma, 40);

    if (clase === "idea") {
        if (comentario.length < 5) {
            return "Contanos la idea";
        }
        return { grupo: "idea:" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), sugerencia: { clase, texto: comentario, firma, enlace } };
    }

    const nombre = texto(entrada.nombre, LARGO_CAMPO);
    const clave = normalizarNombre(nombre);
    if (clave.length < 3) {
        return "Falta el nombre del piloto";
    }
    const anioNumero = Number(entrada.anio);
    const anio = entrada.anio === undefined || entrada.anio === "" || entrada.anio === null ? null : anioNumero;
    if (anio !== null && (!Number.isInteger(anio) || anio < 1937 || anio > 2100)) {
        return "Año inválido";
    }
    if (clase === "auto" && anio === null) {
        return "Falta el año del auto";
    }
    const marca = MARCAS.includes(String(entrada.marca)) ? String(entrada.marca) : "";
    const grupo = clase === "auto" ? `auto:${clave}:${anio}` : `piloto:${clave}`;
    return { grupo, sugerencia: { clase, nombre, anio, marca, enlace, texto: comentario, firma } };
}

/** Fecha de hoy en Argentina (UTC-3, sin horario de verano). */
export function hoyArgentina(ahora = Date.now()) {
    return new Date(ahora - 3 * 60 * 60 * 1000).toISOString().slice(0, 10);
}
