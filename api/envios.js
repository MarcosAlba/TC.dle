// Lo que manda la gente: reportes de la pregunta de un día y sugerencias de
// pilotos o autos. Se guarda en el mismo Upstash Redis del contador y se lee
// desde el panel (api/admin.js).
//
// POST /api/envios  { tipo: "reporte", juego, fecha, motivo, texto? }
//                   → { total }  cuántos reportes tiene esa pregunta
// POST /api/envios  { tipo: "sugerencia", clase: "piloto" | "auto" | "idea", nombre?, anio?, marca?, enlace?, texto?, firma? }
//                   → { pedidos }  cuántas veces se pidió lo mismo
//
// Cómo se guarda:
//   tcdle:rep:<fecha>:<juego>   lista de reportes (JSON), vence a los 180 días
//   tcdle:rep:indice            preguntas con reportes, por hora del último
//   tcdle:sug:<grupo>           lista de pedidos iguales (mismo piloto, mismo auto y año)
//   tcdle:sug:indice            grupos de sugerencias, por hora del último
//
// Contra el spam: solo desde el propio sitio, como mucho LIMITE_ENVIOS por
// conexión y por día, y una sola vez la misma pregunta desde la misma conexión.
import { validarReporte, validarSugerencia, hoyArgentina } from "../src/lib/envios.js";
import { UN_DIA, hayBase, huella, leerCuerpo, origenPermitido, redis } from "./_comun.js";

export const LIMITE_ENVIOS = 15;
const VENCE_REPORTES = 180 * UN_DIA;
/** Grupos que se guardan en cada índice: los más viejos se olvidan (sus listas vencen solas). */
const MAXIMO_INDICE = 1000;

export default async function handler(req, res) {
    res.setHeader("Cache-Control", "no-store");

    if (req.method !== "POST") {
        res.setHeader("Allow", "POST");
        res.status(405).end();
        return;
    }
    if (!hayBase()) {
        res.status(503).json({ error: "Sin base configurada" });
        return;
    }
    const origen = req.headers?.origin;
    if (origen && !origenPermitido(origen, req)) {
        res.status(403).json({ error: "Origen no permitido" });
        return;
    }

    const datos = leerCuerpo(req);
    const hoy = hoyArgentina();
    const valido = datos.tipo === "reporte" ? validarReporte(datos, hoy) : datos.tipo === "sugerencia" ? validarSugerencia(datos) : "Tipo inválido";
    if (typeof valido === "string") {
        res.status(400).json({ error: valido });
        return;
    }

    try {
        const conexion = huella(req, hoy);
        const claveLimite = `tcdle:limite-envios:${hoy}:${conexion}`;
        const [usados] = await redis([
            ["INCR", claveLimite],
            ["EXPIRE", claveLimite, UN_DIA],
        ]);
        if (Number(usados) > LIMITE_ENVIOS) {
            res.status(429).json({ error: "Llegaste al máximo de envíos por hoy. Gracias por la ayuda." });
            return;
        }
        const ahora = Date.now();

        if (datos.tipo === "reporte") {
            const { juego, fecha, motivo, texto } = /** @type {Exclude<ReturnType<typeof validarReporte>, string>} */ (valido);
            const id = `${fecha}:${juego}`;
            const lista = `tcdle:rep:${id}`;
            // La misma conexión reporta una vez cada pregunta: un segundo toque no infla el número.
            const visto = `tcdle:rep-visto:${id}:${conexion}`;
            const [nuevo] = await redis([["SET", visto, "1", "NX", "EX", 2 * UN_DIA]]);
            if (nuevo === null) {
                const [total] = await redis([["LLEN", lista]]);
                res.status(200).json({ total: Number(total), repetido: true });
                return;
            }
            const [total] = await redis([
                ["RPUSH", lista, JSON.stringify({ motivo, texto, hora: ahora })],
                ["EXPIRE", lista, VENCE_REPORTES],
                ["ZADD", "tcdle:rep:indice", ahora, id],
                ["ZREMRANGEBYRANK", "tcdle:rep:indice", 0, -MAXIMO_INDICE - 1],
                // El estado no se pisa: si ya estaba arreglada, el panel muestra los que llegaron después.
                ["HSETNX", "tcdle:rep:estado", id, "nuevo"],
            ]);
            res.status(201).json({ total: Number(total) });
            return;
        }

        const { grupo, sugerencia } = /** @type {Exclude<ReturnType<typeof validarSugerencia>, string>} */ (valido);
        const lista = `tcdle:sug:${grupo}`;
        const [pedidos] = await redis([
            ["RPUSH", lista, JSON.stringify({ ...sugerencia, hora: ahora })],
            ["ZADD", "tcdle:sug:indice", ahora, grupo],
            ["ZREMRANGEBYRANK", "tcdle:sug:indice", 0, -MAXIMO_INDICE - 1],
            ["HSETNX", "tcdle:sug:estado", grupo, "nuevo"],
        ]);
        res.status(201).json({ pedidos: Number(pedidos) });
    } catch {
        res.status(502).json({ error: "No se pudo guardar. Probá de nuevo en un rato." });
    }
}
