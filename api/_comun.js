// Piezas compartidas por las funciones de /api. El guion bajo hace que Vercel no
// lo publique como una función propia.
import { createHash } from "node:crypto";

export const UN_DIA = 24 * 60 * 60;

/** Están cargadas las variables de Upstash (se conectan desde el Marketplace de Vercel). */
export const hayBase = () => Boolean(process.env.KV_REST_API_URL && process.env.KV_REST_API_TOKEN);

/** El sitio publicado, sus versiones de prueba en Vercel y el servidor local. */
export function origenPermitido(origen, req) {
    try {
        const { hostname, host } = new URL(origen);
        return (
            // El mismo dominio en el que está publicada la función: sirve para cualquier dominio propio.
            host === req?.headers?.host ||
            hostname === "tc-dle.vercel.app" ||
            hostname === process.env.VERCEL_URL ||
            hostname === process.env.VERCEL_BRANCH_URL ||
            hostname === "localhost" ||
            hostname === "127.0.0.1"
        );
    } catch {
        return false;
    }
}

/** Huella de la conexión para los límites: no permite recuperar la IP y cambia con la sal (la fecha). */
export function huella(req, sal) {
    const encabezados = req.headers ?? {};
    const ip = String(encabezados["x-real-ip"] ?? encabezados["x-forwarded-for"] ?? "").split(",")[0].trim() || "desconocida";
    return createHash("sha256").update(sal + ":" + ip).digest("hex").slice(0, 16);
}

/** Varios comandos de Redis en un solo viaje (pipeline de la API REST de Upstash). */
export async function redis(comandos) {
    const respuesta = await fetch(process.env.KV_REST_API_URL + "/pipeline", {
        method: "POST",
        headers: { Authorization: "Bearer " + process.env.KV_REST_API_TOKEN },
        body: JSON.stringify(comandos),
    });
    if (!respuesta.ok) {
        throw new Error("Redis respondió " + respuesta.status);
    }
    return (await respuesta.json()).map((item) => item.result);
}

/** El cuerpo JSON del pedido (Vercel lo entrega ya leído, salvo que llegue como texto). */
export function leerCuerpo(req) {
    try {
        return typeof req.body === "string" ? JSON.parse(req.body) : req.body ?? {};
    } catch {
        return {};
    }
}
