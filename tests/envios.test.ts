// Reportes, sugerencias y el panel de admin: la validación compartida y las dos
// funciones de Vercel (api/envios.js y api/admin.js) con Redis simulado.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { motivosDe, normalizarNombre, validarReporte, validarSugerencia } from "../src/lib/envios.js";
import { diasDesde, preguntasDelDia, JUEGOS_AGENDA } from "../src/lib/agenda";
import envios, { LIMITE_ENVIOS } from "../api/envios.js";
import admin, { MAXIMO_FALLOS, sesionValida } from "../api/admin.js";

function respuesta() {
    const res = { codigo: 0, cuerpo: undefined as unknown, cabeceras: {} as Record<string, string> };
    return Object.assign(res, {
        setHeader(nombre: string, valor: string) {
            res.cabeceras[nombre] = valor;
        },
        status(codigo: number) {
            res.codigo = codigo;
            return this;
        },
        json(cuerpo: unknown) {
            res.cuerpo = cuerpo;
        },
        end() {},
    });
}

/** Un Redis de mentira que entiende los comandos que usan las funciones. */
function redisFalso() {
    const datos = new Map<string, unknown>();
    const lista = (clave: string) => (datos.get(clave) as string[] | undefined) ?? [];
    const hash = (clave: string) => {
        if (!datos.has(clave)) {
            datos.set(clave, new Map<string, string>());
        }
        return datos.get(clave) as Map<string, string>;
    };
    const zset = (clave: string) => {
        if (!datos.has(clave)) {
            datos.set(clave, new Map<string, number>());
        }
        return datos.get(clave) as Map<string, number>;
    };
    const ejecutar = ([comando, clave, ...args]: (string | number)[]): unknown => {
        const k = String(clave);
        switch (comando) {
            case "INCR": {
                const valor = Number(datos.get(k) ?? 0) + 1;
                datos.set(k, valor);
                return valor;
            }
            case "GET":
                return datos.has(k) ? String(datos.get(k)) : null;
            case "SET":
                if (args.includes("NX") && datos.has(k)) {
                    return null;
                }
                datos.set(k, args[0]);
                return "OK";
            case "DEL":
                datos.delete(k);
                return 1;
            case "EXPIRE":
                return 1;
            case "RPUSH":
                datos.set(k, [...lista(k), String(args[0])]);
                return lista(k).length;
            case "LLEN":
                return lista(k).length;
            case "LRANGE":
                return lista(k).slice(Number(args[0]));
            case "ZADD":
                zset(k).set(String(args[1]), Number(args[0]));
                return 1;
            case "ZREM":
                zset(k).delete(String(args[0]));
                return 1;
            case "ZREMRANGEBYRANK":
                return 0;
            case "ZREVRANGE":
                return [...zset(k)].sort((a, b) => b[1] - a[1]).map(([miembro]) => miembro);
            case "HSET":
                hash(k).set(String(args[0]), String(args[1]));
                return 1;
            case "HSETNX":
                if (hash(k).has(String(args[0]))) {
                    return 0;
                }
                hash(k).set(String(args[0]), String(args[1]));
                return 1;
            case "HDEL":
                hash(k).delete(String(args[0]));
                return 1;
            case "HMGET":
                return args.map((campo) => hash(k).get(String(campo)) ?? null);
            case "HKEYS":
                return [...hash(k).keys()];
            default:
                throw new Error("Comando no simulado: " + comando);
        }
    };
    const fetch = vi.fn(async (_url: string, opciones: RequestInit) => {
        const comandos = JSON.parse(String(opciones.body)) as (string | number)[][];
        return new Response(JSON.stringify(comandos.map((comando) => ({ result: ejecutar(comando) }))));
    });
    return { datos, fetch };
}

const ORIGEN = { origin: "https://tc-dle.vercel.app", "x-real-ip": "1.2.3.4" };

beforeEach(() => {
    vi.stubEnv("KV_REST_API_URL", "https://redis.ejemplo");
    vi.stubEnv("KV_REST_API_TOKEN", "token");
    vi.stubEnv("ADMIN_CLAVE", "clave-de-prueba-larga");
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-22T15:00:00-03:00"));
});

afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.useRealTimers();
});

describe("validación de envíos", () => {
    it("cada juego ofrece sus motivos y los comunes", () => {
        expect(motivosDe("auto").map((motivo) => motivo.id)).toEqual(["foto", "anio", "dato", "buscador", "otro"]);
        expect(motivosDe("wordle")[0].id).toBe("palabra");
    });

    it("un reporte necesita juego, un día que ya salió y un motivo de ese juego", () => {
        expect(validarReporte({ juego: "auto", fecha: "2026-11-22", motivo: "foto", texto: "  es   el de 2018 " }, "2026-11-22")).toEqual({
            juego: "auto",
            fecha: "2026-11-22",
            motivo: "foto",
            texto: "es el de 2018",
        });
        expect(validarReporte({ juego: "auto", fecha: "2026-11-23", motivo: "foto" }, "2026-11-22")).toBe("Fecha inválida");
        expect(validarReporte({ juego: "piloto", fecha: "2026-11-22", motivo: "foto" }, "2026-11-22")).toBe("Motivo inválido");
        expect(validarReporte({ juego: "f1", fecha: "2026-11-22", motivo: "otro" }, "2026-11-22")).toBe("Juego inválido");
        expect(validarReporte({ juego: "auto", fecha: "2026-11-22", motivo: "otro", texto: "x".repeat(2000) }, "2026-11-22")).toMatchObject({
            texto: "x".repeat(600),
        });
    });

    it("las sugerencias del mismo piloto caen en el mismo grupo aunque se escriban distinto", () => {
        const una = validarSugerencia({ clase: "piloto", nombre: "Juan Bautista De Benedictis" });
        const otra = validarSugerencia({ clase: "piloto", nombre: "juan bautista de benedíctis " });
        expect(typeof una).toBe("object");
        expect((una as { grupo: string }).grupo).toBe("piloto:juan-bautista-de-benedictis");
        expect((otra as { grupo: string }).grupo).toBe((una as { grupo: string }).grupo);
        expect(normalizarNombre("José María López")).toBe("jose-maria-lopez");
    });

    it("un auto necesita año, y los enlaces solo pueden ser http(s)", () => {
        expect(validarSugerencia({ clase: "auto", nombre: "Guillermo Ortelli" })).toBe("Falta el año del auto");
        expect(validarSugerencia({ clase: "auto", nombre: "Guillermo Ortelli", anio: "2006", marca: "Chevrolet" })).toMatchObject({
            grupo: "auto:guillermo-ortelli:2006",
            sugerencia: { anio: 2006, marca: "Chevrolet" },
        });
        expect(validarSugerencia({ clase: "piloto", nombre: "Ortelli", enlace: "javascript:alert(1)" })).toBe("El enlace tiene que empezar con https://");
        expect(validarSugerencia({ clase: "piloto", nombre: "Ortelli", marca: "<script>" })).toMatchObject({ sugerencia: { marca: "" } });
        expect(validarSugerencia({ clase: "idea", texto: "hola" })).toBe("Contanos la idea");
        expect(validarSugerencia({ clase: "nada" })).toBe("Tipo de sugerencia inválido");
    });
});

describe("api/envios", () => {
    it("guarda un reporte, no cuenta dos veces a la misma conexión y avisa cuántos hay", async () => {
        const redis = redisFalso();
        vi.stubGlobal("fetch", redis.fetch);
        const cuerpo = { tipo: "reporte", juego: "auto", fecha: "2026-11-22", motivo: "foto", texto: "es el de 2018" };

        const primera = respuesta();
        await envios({ method: "POST", headers: ORIGEN, body: cuerpo }, primera);
        expect(primera.codigo).toBe(201);
        expect(primera.cuerpo).toEqual({ total: 1 });

        const repetida = respuesta();
        await envios({ method: "POST", headers: ORIGEN, body: cuerpo }, repetida);
        expect(repetida.cuerpo).toEqual({ total: 1, repetido: true });

        const otraPersona = respuesta();
        await envios({ method: "POST", headers: { ...ORIGEN, "x-real-ip": "5.6.7.8" }, body: cuerpo }, otraPersona);
        expect(otraPersona.cuerpo).toEqual({ total: 2 });
        expect(redis.datos.get("tcdle:rep:2026-11-22:auto")).toHaveLength(2);
        expect((redis.datos.get("tcdle:rep:estado") as Map<string, string>).get("2026-11-22:auto")).toBe("nuevo");
    });

    it("junta las sugerencias iguales y corta el spam por conexión", async () => {
        const redis = redisFalso();
        vi.stubGlobal("fetch", redis.fetch);
        const cuerpo = { tipo: "sugerencia", clase: "piloto", nombre: "Juan Bautista De Benedictis", marca: "Ford" };

        const codigos: number[] = [];
        const pedidos: unknown[] = [];
        for (let vez = 0; vez <= LIMITE_ENVIOS; vez++) {
            const res = respuesta();
            await envios({ method: "POST", headers: ORIGEN, body: cuerpo }, res);
            codigos.push(res.codigo);
            pedidos.push(res.cuerpo);
        }
        expect(pedidos[1]).toEqual({ pedidos: 2 });
        expect(codigos.at(-1)).toBe(429);
    });

    it("rechaza otro origen, datos malos y otros métodos", async () => {
        vi.stubGlobal("fetch", redisFalso().fetch);
        const deOtro = respuesta();
        await envios({ method: "POST", headers: { origin: "https://otro.com" }, body: { tipo: "reporte" } }, deOtro);
        expect(deOtro.codigo).toBe(403);

        const malo = respuesta();
        await envios({ method: "POST", headers: ORIGEN, body: { tipo: "reporte", juego: "auto", fecha: "ayer", motivo: "foto" } }, malo);
        expect(malo.codigo).toBe(400);

        const get = respuesta();
        await envios({ method: "GET", headers: ORIGEN }, get);
        expect(get.codigo).toBe(405);
    });

    it("sin la base configurada responde 503", async () => {
        vi.stubEnv("KV_REST_API_URL", "");
        const res = respuesta();
        await envios({ method: "POST", headers: ORIGEN, body: {} }, res);
        expect(res.codigo).toBe(503);
    });
});

describe("api/admin", () => {
    async function entrar(clave: string, cabeceras: Record<string, string> = ORIGEN) {
        const res = respuesta();
        await admin({ method: "POST", headers: cabeceras, body: { accion: "entrar", clave } }, res);
        return res;
    }

    it("sin sesión no muestra nada", async () => {
        vi.stubGlobal("fetch", redisFalso().fetch);
        const res = respuesta();
        await admin({ method: "GET", headers: {} }, res);
        expect(res.codigo).toBe(401);
    });

    it("con la contraseña da una cookie firmada que abre el panel", async () => {
        const redis = redisFalso();
        vi.stubGlobal("fetch", redis.fetch);
        const reporte = respuesta();
        await envios({ method: "POST", headers: ORIGEN, body: { tipo: "reporte", juego: "piloto", fecha: "2026-11-22", motivo: "pista" } }, reporte);

        const res = await entrar("clave-de-prueba-larga");
        expect(res.codigo).toBe(204);
        const cookie = res.cabeceras["Set-Cookie"];
        expect(cookie).toMatch(/^tcdle_admin=\d+\.[0-9a-f]{64}; Path=\/api\/admin; .*HttpOnly; SameSite=Strict; Secure$/);

        const valor = cookie.split(";")[0];
        const panel = respuesta();
        await admin({ method: "GET", headers: { cookie: valor } }, panel);
        expect(panel.codigo).toBe(200);
        const cuerpo = panel.cuerpo as { hoy: string; reportes: { id: string; estado: string; items: unknown[] }[] };
        expect(cuerpo.hoy).toBe("2026-11-22");
        expect(cuerpo.reportes).toEqual([expect.objectContaining({ id: "2026-11-22:piloto", estado: "nuevo", items: [expect.objectContaining({ motivo: "pista" })] })]);

        // Una cookie con la firma cambiada no sirve.
        expect(sesionValida({ headers: { cookie: valor.slice(0, -1) + (valor.endsWith("0") ? "1" : "0") } })).toBe(false);
        // Y deja de servir cuando vence.
        expect(sesionValida({ headers: { cookie: valor } }, Date.now() + 31 * 24 * 60 * 60 * 1000)).toBe(false);
    });

    it("bloquea la conexión después de varias contraseñas mal", async () => {
        vi.stubGlobal("fetch", redisFalso().fetch);
        for (let vez = 0; vez < MAXIMO_FALLOS; vez++) {
            expect((await entrar("no")).codigo).toBe(401);
        }
        expect((await entrar("clave-de-prueba-larga")).codigo).toBe(429);
    });

    it("cambia el estado y marca preguntas revisadas solo con sesión y desde el sitio", async () => {
        const redis = redisFalso();
        vi.stubGlobal("fetch", redis.fetch);
        const cookie = (await entrar("clave-de-prueba-larga")).cabeceras["Set-Cookie"].split(";")[0];
        const cabeceras = { ...ORIGEN, cookie };

        const estado = respuesta();
        await admin({ method: "POST", headers: cabeceras, body: { accion: "estado", tipo: "reporte", id: "2026-11-22:auto", estado: "arreglado" } }, estado);
        expect(estado.codigo).toBe(204);
        expect((redis.datos.get("tcdle:rep:estado") as Map<string, string>).get("2026-11-22:auto")).toBe("arreglado");

        const revisar = respuesta();
        await admin({ method: "POST", headers: cabeceras, body: { accion: "revisar", fecha: "2026-11-24", juego: "auto", revisado: true } }, revisar);
        expect(revisar.codigo).toBe(204);
        expect((redis.datos.get("tcdle:revisado") as Map<string, string>).has("2026-11-24:auto")).toBe(true);

        const sinOrigen = respuesta();
        await admin({ method: "POST", headers: { cookie }, body: { accion: "estado", tipo: "reporte", id: "2026-11-22:auto", estado: "nuevo" } }, sinOrigen);
        expect(sinOrigen.codigo).toBe(403);

        const malo = respuesta();
        await admin({ method: "POST", headers: cabeceras, body: { accion: "estado", tipo: "reporte", id: "../../x", estado: "nuevo" } }, malo);
        expect(malo.codigo).toBe(400);
    });

    it("sin ADMIN_CLAVE el panel no abre", async () => {
        vi.stubEnv("ADMIN_CLAVE", "");
        const res = respuesta();
        await admin({ method: "GET", headers: {} }, res);
        expect(res.codigo).toBe(503);
    });
});

describe("próximos días", () => {
    it("arma los días seguidos, cruzando de mes", () => {
        expect(diasDesde("2026-11-29", 4)).toEqual(["2026-11-29", "2026-11-30", "2026-12-01", "2026-12-02"]);
    });

    it("muestra la misma pregunta que el juego y una por cada juego de la agenda", () => {
        const preguntas = preguntasDelDia("2026-11-22", ["2026-14-rio-cuarto", "2026-13-rosario"], null);
        expect(Object.keys(preguntas)).toEqual([...JUEGOS_AGENDA]);
        expect(preguntas.piloto?.texto).toBeTruthy();
        expect(preguntas.auto?.detalle).toMatch(/\.webp$/);
        expect(preguntas.top10?.texto).toMatch(/2026$/);
        expect(preguntas.trayectoria).toBeNull();
    });
});
