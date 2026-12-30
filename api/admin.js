// Panel de admin (src/pages/admin.astro): entrar con la contraseña, leer los
// reportes, las sugerencias y los números del día, y cambiarles el estado.
//
// La contraseña es la variable ADMIN_CLAVE de Vercel; sin ella el panel responde
// 503. Al entrar se guarda una cookie firmada con esa misma clave (cambiarla
// cierra todas las sesiones). Cinco contraseñas mal seguidas bloquean esa
// conexión 15 minutos.
//
// POST /api/admin { accion: "entrar", clave }                      → cookie de sesión
// POST /api/admin { accion: "salir" }
// GET  /api/admin                                                  → todo lo del panel
// POST /api/admin { accion: "estado", tipo, id, estado }           tipo: "reporte" | "sugerencia"
// POST /api/admin { accion: "borrar", tipo, id }                   para el spam
// POST /api/admin { accion: "revisar", fecha, juego, revisado }    marca una pregunta futura como revisada
import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { ESTADOS, JUEGOS_REPORTABLES, hoyArgentina } from "../src/lib/envios.js";
import { hayBase, huella, leerCuerpo, origenPermitido, redis } from "./_comun.js";

const COOKIE = "tcdle_admin";
const DURACION_SESION = 30 * 24 * 60 * 60;
export const MAXIMO_FALLOS = 5;
const BLOQUEO = 15 * 60;
const GRUPOS_POR_LISTA = 200;
const ITEMS_POR_GRUPO = 100;

const firmar = (texto) => createHmac("sha256", process.env.ADMIN_CLAVE).update(texto).digest("hex");
const resumen = (texto) => createHash("sha256").update(String(texto)).digest();

function claveCorrecta(clave) {
    return typeof clave === "string" && timingSafeEqual(resumen(clave), resumen(process.env.ADMIN_CLAVE));
}

function leerCookie(req) {
    const cabecera = String(req.headers?.cookie ?? "");
    for (const parte of cabecera.split(";")) {
        const [nombre, ...valor] = parte.trim().split("=");
        if (nombre === COOKIE) {
            return valor.join("=");
        }
    }
    return "";
}

/** La cookie es "<vence>.<firma>": válida si la firma cierra y no venció. */
export function sesionValida(req, ahora = Date.now()) {
    const [vence, firma] = leerCookie(req).split(".");
    if (!vence || !firma || !/^\d+$/.test(vence) || Number(vence) < ahora) {
        return false;
    }
    const esperada = firmar("admin:" + vence);
    return firma.length === esperada.length && timingSafeEqual(Buffer.from(firma), Buffer.from(esperada));
}

function cookieSesion(req) {
    const vence = Date.now() + DURACION_SESION * 1000;
    const local = /^(localhost|127\.0\.0\.1)(:|$)/.test(String(req.headers?.host ?? ""));
    return `${COOKIE}=${vence}.${firmar("admin:" + vence)}; Path=/api/admin; Max-Age=${DURACION_SESION}; HttpOnly; SameSite=Strict${local ? "" : "; Secure"}`;
}

const cookieBorrada = () => `${COOKIE}=; Path=/api/admin; Max-Age=0; HttpOnly; SameSite=Strict`;

const leerJson = (texto) => {
    try {
        return JSON.parse(texto);
    } catch {
        return null;
    }
};

/** Los grupos de un índice (los más recientes primero) con sus envíos, estado y cuándo se marcó. */
async function leerGrupos(prefijo) {
    const [ids] = await redis([["ZREVRANGE", `tcdle:${prefijo}:indice`, 0, GRUPOS_POR_LISTA - 1]]);
    if (!ids?.length) {
        return [];
    }
    const valores = await redis([
        ["HMGET", `tcdle:${prefijo}:estado`, ...ids],
        ["HMGET", `tcdle:${prefijo}:marcado`, ...ids],
        ...ids.map((id) => ["LRANGE", `tcdle:${prefijo}:${id}`, -ITEMS_POR_GRUPO, -1]),
    ]);
    const [estados, marcados, ...listas] = valores;
    return ids
        .map((id, indice) => ({
            id,
            estado: estados[indice] ?? "nuevo",
            marcado: marcados[indice] ? Number(marcados[indice]) : null,
            items: (listas[indice] ?? []).map(leerJson).filter(Boolean),
        }))
        .filter((grupo) => grupo.items.length > 0);
}

const fechaMenos = (fecha, dias) => new Date(Date.parse(fecha + "T12:00:00Z") - dias * 86400000).toISOString().slice(0, 10);

async function leerConteos(fechas) {
    const valores = await redis(
        fechas.flatMap((fecha) => JUEGOS_REPORTABLES.flatMap((juego) => [["GET", `tcdle:${fecha}:${juego}:jugaron`], ["GET", `tcdle:${fecha}:${juego}:ganaron`]]))
    );
    let indice = 0;
    return Object.fromEntries(
        fechas.map((fecha) => [
            fecha,
            Object.fromEntries(JUEGOS_REPORTABLES.map((juego) => [juego, { jugaron: Number(valores[indice++] ?? 0), ganaron: Number(valores[indice++] ?? 0) }])),
        ])
    );
}

const ID_REPORTE = /^\d{4}-\d{2}-\d{2}:[a-z0-9]+$/;
const ID_SUGERENCIA = /^(piloto|auto|idea):[a-z0-9:-]+$/;

export default async function handler(req, res) {
    res.setHeader("Cache-Control", "no-store");

    if (!process.env.ADMIN_CLAVE || !hayBase()) {
        res.status(503).json({ error: "Falta configurar ADMIN_CLAVE o la base en Vercel" });
        return;
    }
    if (req.method !== "GET" && req.method !== "POST") {
        res.setHeader("Allow", "GET, POST");
        res.status(405).end();
        return;
    }
    // Los cambios solo desde el propio sitio (además de la cookie SameSite=Strict).
    const origen = req.headers?.origin;
    if (req.method === "POST" && (!origen || !origenPermitido(origen, req))) {
        res.status(403).json({ error: "Origen no permitido" });
        return;
    }

    try {
        const datos = req.method === "POST" ? leerCuerpo(req) : {};

        if (datos.accion === "entrar") {
            const claveFallos = `tcdle:admin-fallos:${huella(req, "admin")}`;
            const [fallos] = await redis([["GET", claveFallos]]);
            if (Number(fallos ?? 0) >= MAXIMO_FALLOS) {
                res.status(429).json({ error: "Demasiados intentos. Esperá 15 minutos." });
                return;
            }
            if (!claveCorrecta(datos.clave)) {
                await redis([
                    ["INCR", claveFallos],
                    ["EXPIRE", claveFallos, BLOQUEO],
                ]);
                res.status(401).json({ error: "Contraseña incorrecta" });
                return;
            }
            await redis([["DEL", claveFallos]]);
            res.setHeader("Set-Cookie", cookieSesion(req));
            res.status(204).end();
            return;
        }

        if (datos.accion === "salir") {
            res.setHeader("Set-Cookie", cookieBorrada());
            res.status(204).end();
            return;
        }

        if (!sesionValida(req)) {
            res.status(401).json({ error: "Sesión vencida" });
            return;
        }

        if (req.method === "GET") {
            const hoy = hoyArgentina();
            const [reportes, sugerencias, conteo, [revisados]] = await Promise.all([
                leerGrupos("rep"),
                leerGrupos("sug"),
                leerConteos([hoy, fechaMenos(hoy, 1), fechaMenos(hoy, 7)]),
                redis([["HKEYS", "tcdle:revisado"]]),
            ]);
            res.status(200).json({ hoy, reportes, sugerencias, conteo, revisados: revisados ?? [] });
            return;
        }

        if (datos.accion === "estado" || datos.accion === "borrar") {
            const prefijo = datos.tipo === "reporte" ? "rep" : datos.tipo === "sugerencia" ? "sug" : null;
            const id = String(datos.id ?? "");
            if (!prefijo || !(prefijo === "rep" ? ID_REPORTE : ID_SUGERENCIA).test(id)) {
                res.status(400).json({ error: "Grupo inválido" });
                return;
            }
            if (datos.accion === "borrar") {
                await redis([
                    ["DEL", `tcdle:${prefijo}:${id}`],
                    ["ZREM", `tcdle:${prefijo}:indice`, id],
                    ["HDEL", `tcdle:${prefijo}:estado`, id],
                    ["HDEL", `tcdle:${prefijo}:marcado`, id],
                ]);
            } else {
                if (!ESTADOS.includes(datos.estado)) {
                    res.status(400).json({ error: "Estado inválido" });
                    return;
                }
                await redis([
                    ["HSET", `tcdle:${prefijo}:estado`, id, datos.estado],
                    ["HSET", `tcdle:${prefijo}:marcado`, id, Date.now()],
                ]);
            }
            res.status(204).end();
            return;
        }

        if (datos.accion === "revisar") {
            const { fecha, juego } = datos;
            if (typeof fecha !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(fecha) || !JUEGOS_REPORTABLES.includes(juego)) {
                res.status(400).json({ error: "Pregunta inválida" });
                return;
            }
            await redis([datos.revisado ? ["HSET", "tcdle:revisado", `${fecha}:${juego}`, "1"] : ["HDEL", "tcdle:revisado", `${fecha}:${juego}`]]);
            res.status(204).end();
            return;
        }

        res.status(400).json({ error: "Acción desconocida" });
    } catch {
        res.status(502).json({ error: "No se pudo leer la base" });
    }
}
