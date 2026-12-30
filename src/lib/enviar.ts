// Manda un reporte o una sugerencia a api/envios.js y traduce lo que salga mal
// a un texto para mostrar. En `npm run dev` la función no existe (es de Vercel):
// el envío falla con el aviso de siempre.
import { ruta } from "./rutas";

export type RespuestaEnvio = { ok: true; datos: Record<string, unknown> } | { ok: false; error: string };

export async function enviar(datos: Record<string, unknown>): Promise<RespuestaEnvio> {
    try {
        const respuesta = await fetch(ruta("api/envios"), {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(datos),
        });
        const cuerpo = await respuesta.json().catch(() => ({}));
        if (respuesta.ok) {
            return { ok: true, datos: cuerpo };
        }
        // Los 400 y 429 traen un texto pensado para mostrar; los demás, no.
        if ((respuesta.status === 400 || respuesta.status === 429) && typeof cuerpo.error === "string") {
            return { ok: false, error: cuerpo.error };
        }
    } catch {
        // Sin conexión o sin la función: cae al aviso general.
    }
    return { ok: false, error: "No se pudo mandar. Probá de nuevo en un rato." };
}
