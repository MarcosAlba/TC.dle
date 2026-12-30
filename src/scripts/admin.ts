// Panel de admin (src/pages/admin.astro). Pide todo a api/admin.js y lo dibuja
// en cuatro vistas: Resumen, Reportes, Sugerencias y Próximos días (#hash).
// Todo lo que escribió la gente pasa por `esc` antes de entrar al HTML.
import { JUEGOS_REPORTABLES, NOMBRES_ESTADO, textoMotivo } from "../lib/envios.js";
import { JUEGOS, TODOS_LOS_JUEGOS, type JuegoId } from "../lib/juegos";
import { ruta, urlJuego } from "../lib/rutas";
import type { FichaPiloto } from "../lib/extra";

// ---------- Tipos de lo que devuelve la API ----------

interface Reporte {
    motivo: string;
    texto: string;
    hora: number;
}
interface Sugerencia {
    clase: "piloto" | "auto" | "idea";
    nombre?: string;
    anio?: number | null;
    marca?: string;
    enlace?: string;
    texto?: string;
    firma?: string;
    hora: number;
}
interface Grupo<T> {
    id: string;
    estado: keyof typeof NOMBRES_ESTADO;
    marcado: number | null;
    items: T[];
}
type Conteo = Record<string, { jugaron: number; ganaron: number }>;
interface DatosPanel {
    hoy: string;
    reportes: Grupo<Reporte>[];
    sugerencias: Grupo<Sugerencia>[];
    conteo: Record<string, Conteo>;
    revisados: string[];
}

type Vista = "resumen" | "reportes" | "sugerencias" | "proximos";
const VISTAS: Vista[] = ["resumen", "reportes", "sugerencias", "proximos"];

// ---------- Estado ----------

const raiz = document.querySelector<HTMLElement>("[data-admin]")!;
const principal = raiz.querySelector<HTMLElement>("[data-admin-principal]")!;
const idsTop10: string[] = JSON.parse(document.getElementById("ids-top10")?.textContent ?? "[]");

let datos: DatosPanel | null = null;
let agenda: typeof import("../lib/agenda") | null = null;
let fichas: FichaPiloto[] | null = null;
const filtros = {
    reportes: { estado: "nuevo", juego: "", elegido: "" },
    sugerencias: { estado: "nuevo", clase: "piloto", elegido: "" },
};

// ---------- Utilidades ----------

const esc = (texto: unknown) =>
    String(texto ?? "").replace(/[&<>"']/g, (letra) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[letra]!);

const nombreJuego = (id: string) => TODOS_LOS_JUEGOS.find((juego) => juego.id === id)?.nombre ?? id;
const cortoJuego = (id: string) => TODOS_LOS_JUEGOS.find((juego) => juego.id === id)?.corto ?? id;
const numero = (valor: number) => valor.toLocaleString("es-AR");

function fechaCorta(fecha: string) {
    if (!datos) {
        return fecha;
    }
    if (fecha === datos.hoy) {
        return "Hoy";
    }
    const [anio, mes, dia] = fecha.split("-").map(Number);
    const texto = new Date(anio, mes - 1, dia).toLocaleDateString("es-AR", { weekday: "short", day: "numeric", month: "numeric" });
    return fecha === diaAntes(datos.hoy, 1) ? "Ayer · " + texto : texto;
}

function diaAntes(fecha: string, dias: number) {
    return new Date(Date.parse(fecha + "T12:00:00Z") - dias * 86400000).toISOString().slice(0, 10);
}

function hace(hora: number) {
    const minutos = Math.round((Date.now() - hora) / 60000);
    if (minutos < 60) {
        return `hace ${Math.max(minutos, 1)} min`;
    }
    const horas = Math.round(minutos / 60);
    if (horas < 24) {
        return `hace ${horas} h`;
    }
    return new Date(hora).toLocaleDateString("es-AR", { day: "numeric", month: "numeric" });
}

const ultimo = <T extends { hora: number }>(grupo: Grupo<T>) => Math.max(...grupo.items.map((item) => item.hora));
/** Envíos que llegaron después de marcar el grupo (si se marcó). */
const nuevosDesdeMarca = <T extends { hora: number }>(grupo: Grupo<T>) =>
    grupo.marcado ? grupo.items.filter((item) => item.hora > grupo.marcado!).length : 0;
/** Pendiente: nuevo, o marcado pero con envíos que llegaron después. */
const pendiente = <T extends { hora: number }>(grupo: Grupo<T>) => grupo.estado === "nuevo" || nuevosDesdeMarca(grupo) > 0;

function contar<T>(lista: T[], clave: (item: T) => string | number | null | undefined) {
    const cuentas = new Map<string, number>();
    for (const item of lista) {
        const valor = clave(item);
        if (valor !== null && valor !== undefined && valor !== "") {
            cuentas.set(String(valor), (cuentas.get(String(valor)) ?? 0) + 1);
        }
    }
    return [...cuentas].sort((a, b) => b[1] - a[1]);
}

const chipEstado = (estado: string, tipo: "reporte" | "sugerencia" = "reporte") =>
    `<span class="admin-estado admin-estado--${esc(estado)}">${esc(tipo === "sugerencia" && estado === "arreglado" ? "Sumado" : NOMBRES_ESTADO[estado as keyof typeof NOMBRES_ESTADO] ?? estado)}</span>`;

// ---------- API ----------

async function api(metodo: "GET" | "POST", cuerpo?: Record<string, unknown>) {
    const respuesta = await fetch(ruta("api/admin"), {
        method: metodo,
        headers: cuerpo ? { "Content-Type": "application/json" } : undefined,
        body: cuerpo ? JSON.stringify(cuerpo) : undefined,
        credentials: "same-origin",
    });
    const json = respuesta.status === 204 ? null : await respuesta.json().catch(() => null);
    return { estado: respuesta.status, json };
}

function mostrar(parte: "cargando" | "entrar" | "panel", mensaje?: string) {
    raiz.querySelector<HTMLElement>("[data-admin-cargando]")!.hidden = parte !== "cargando";
    raiz.querySelector<HTMLElement>("[data-admin-entrar]")!.hidden = parte !== "entrar";
    raiz.querySelector<HTMLElement>("[data-admin-panel]")!.hidden = parte !== "panel";
    if (mensaje) {
        raiz.querySelector<HTMLElement>("[data-admin-cargando]")!.textContent = mensaje;
    }
}

async function cargar() {
    let respuesta;
    try {
        respuesta = await api("GET");
    } catch {
        mostrar("cargando", "No se pudo conectar con /api/admin. El panel solo anda publicado en Vercel (o con `vercel dev`).");
        return;
    }
    if (respuesta.estado === 401) {
        mostrar("entrar");
        raiz.querySelector<HTMLInputElement>("[data-form-entrar] input")?.focus();
        return;
    }
    if (respuesta.estado !== 200 || !respuesta.json) {
        mostrar("cargando", respuesta.json?.error ?? `El panel respondió ${respuesta.estado}.`);
        return;
    }
    datos = respuesta.json as DatosPanel;
    mostrar("panel");
    actualizarCuentas();
    dibujar();
    // La agenda (catálogos de los juegos) se baja recién ahora, después de entrar.
    if (!agenda) {
        const [modulo, respuestaFichas] = await Promise.all([import("../lib/agenda"), fetch(ruta("datos/fichas-pilotos.json")).catch(() => null)]);
        agenda = modulo;
        fichas = respuestaFichas?.ok ? await respuestaFichas.json() : null;
        dibujar();
    }
}

function actualizarCuentas() {
    if (!datos) {
        return;
    }
    const cuentas = { reportes: datos.reportes.filter(pendiente).length, sugerencias: datos.sugerencias.filter(pendiente).length };
    for (const [clave, valor] of Object.entries(cuentas)) {
        const marca = raiz.querySelector<HTMLElement>(`[data-cuenta="${clave}"]`)!;
        marca.textContent = String(valor);
        marca.hidden = valor === 0;
    }
}

async function cambiar(cuerpo: Record<string, unknown>) {
    const respuesta = await api("POST", cuerpo);
    if (respuesta.estado === 401) {
        mostrar("entrar");
        return false;
    }
    if (respuesta.estado !== 204) {
        alert(respuesta.json?.error ?? "No se pudo guardar.");
        return false;
    }
    return true;
}

// ---------- Vistas ----------

const vistaActual = (): Vista => {
    const pedida = location.hash.slice(1) as Vista;
    return VISTAS.includes(pedida) ? pedida : "resumen";
};

function dibujar() {
    if (!datos) {
        return;
    }
    const vista = vistaActual();
    raiz.querySelectorAll<HTMLAnchorElement>("[data-ir]").forEach((enlace) => {
        if (enlace.dataset.ir === vista) {
            enlace.setAttribute("aria-current", "page");
        } else {
            enlace.removeAttribute("aria-current");
        }
    });
    principal.innerHTML = { resumen: vistaResumen, reportes: vistaReportes, sugerencias: vistaSugerencias, proximos: vistaProximos }[vista](datos);
}

function vistaResumen(d: DatosPanel) {
    const hoy = d.conteo[d.hoy] ?? {};
    const semanaPasada = d.conteo[diaAntes(d.hoy, 7)] ?? {};
    const ayer = d.conteo[diaAntes(d.hoy, 1)] ?? {};
    const total = (conteo: Conteo, campo: "jugaron" | "ganaron") => Object.values(conteo).reduce((suma, item) => suma + item[campo], 0);
    const jugaronHoy = total(hoy, "jugaron");
    const jugaronAntes = total(semanaPasada, "jugaron");
    const ganaronHoy = total(hoy, "ganaron");
    const variacion = jugaronAntes ? Math.round((100 * (jugaronHoy - jugaronAntes)) / jugaronAntes) : null;
    const porcentaje = (item?: { jugaron: number; ganaron: number }) => (item && item.jugaron ? Math.round((100 * item.ganaron) / item.jugaron) : null);

    const reportesPendientes = d.reportes.filter(pendiente);
    const sugerenciasPendientes = d.sugerencias.filter(pendiente);
    const masPedida = [...sugerenciasPendientes].filter((grupo) => grupo.items[0]?.clase !== "idea").sort((a, b) => b.items.length - a.items.length)[0];

    // Para atender: primero lo de hoy (lo está jugando todo el mundo), después lo que tiene más reportes.
    const urgentes = [...reportesPendientes]
        .sort((a, b) => Number(b.id.startsWith(d.hoy)) - Number(a.id.startsWith(d.hoy)) || b.items.length - a.items.length)
        .slice(0, 5)
        .map((grupo) => {
            const [fecha, juego] = grupo.id.split(":");
            const motivos = contar(grupo.items, (item) => item.motivo);
            const delDia = porcentaje(d.conteo[fecha]?.[juego]);
            const anterior = porcentaje(ayer[juego]);
            const bajo = fecha === d.hoy && delDia !== null && anterior !== null && delDia < anterior - 20;
            return `<div class="admin-alerta${fecha === d.hoy ? "" : " admin-alerta--media"}">
                <div><p class="admin-alerta__titulo">${esc(nombreJuego(juego))} · ${esc(fechaCorta(fecha))} · ${grupo.items.length} ${grupo.items.length === 1 ? "reporte" : "reportes"}</p>
                <p class="admin-alerta__detalle">"${esc(textoMotivo(juego, motivos[0][0]))}" ×${motivos[0][1]}${bajo ? ` · solo ${delDia} % lo sacó (ayer ${anterior} %)` : ""}</p></div>
                <a class="admin-boton" href="#reportes" data-elegir-reporte="${esc(grupo.id)}">Revisar</a>
            </div>`;
        });

    // Y las preguntas de los próximos tres días que tienen algo raro y nadie miró.
    if (agenda) {
        for (const fecha of agenda.diasDesde(d.hoy, 3)) {
            const preguntas = agenda.preguntasDelDia(fecha, idsTop10, fichas);
            for (const juego of agenda.JUEGOS_AGENDA) {
                const pregunta = preguntas[juego];
                if (pregunta?.alerta && !d.revisados.includes(`${fecha}:${juego}`)) {
                    urgentes.push(`<div class="admin-alerta admin-alerta--media">
                        <div><p class="admin-alerta__titulo">${esc(nombreJuego(juego))} · ${esc(fechaCorta(fecha))} · ${esc(pregunta.texto)}</p>
                        <p class="admin-alerta__detalle">${esc(pregunta.alerta)}</p></div>
                        <a class="admin-boton admin-boton--sec" href="#proximos">Ver</a>
                    </div>`);
                }
            }
        }
    }
    if (masPedida && masPedida.items.length > 1) {
        urgentes.push(`<div class="admin-alerta admin-alerta--ok">
            <div><p class="admin-alerta__titulo">${esc(masPedida.items[0].nombre)}${masPedida.items[0].clase === "auto" ? " " + esc(masPedida.items[0].anio) : ""}: pedido ${masPedida.items.length} veces</p>
            <p class="admin-alerta__detalle">La sugerencia más pedida sin revisar.</p></div>
            <a class="admin-boton admin-boton--sec" href="#sugerencias" data-elegir-sugerencia="${esc(masPedida.id)}">Ver</a>
        </div>`);
    }

    const filas = JUEGOS.map((juego) => {
        const item = hoy[juego.id];
        const ganado = porcentaje(item);
        const anterior = porcentaje(ayer[juego.id]);
        const bajo = ganado !== null && anterior !== null && ganado < anterior - 20;
        return `<tr><td>${esc(juego.corto)}</td><td>${numero(item?.jugaron ?? 0)}</td>
            <td><div class="admin-barra${bajo ? " admin-barra--bajo" : ""}"><i style="width:${ganado ?? 0}%"></i></div>
            <span class="admin__mini${bajo ? " admin__mal" : ""}">${ganado === null ? "—" : ganado + " %"}${bajo ? " ⚠" : ""}</span></td>
            <td class="admin__mini">${anterior === null ? "—" : anterior + " %"}</td></tr>`;
    }).join("");

    const [anio, mes, dia] = d.hoy.split("-").map(Number);
    const titulo = new Date(anio, mes - 1, dia).toLocaleDateString("es-AR", { weekday: "long", day: "numeric", month: "numeric" });

    return `<div class="admin-cabecera"><h1 class="admin-titulo">${esc(titulo)}</h1></div>
    <div class="admin-tarjetas">
        <div class="admin-caja admin-kpi"><p class="admin-kpi__num">${numero(jugaronHoy)}</p><p class="admin-kpi__etiqueta">Partidas terminadas hoy</p>
            <p class="admin__mini ${variacion === null ? "" : variacion >= 0 ? "admin__bien" : "admin__mal"}">${variacion === null ? "Sin datos de hace una semana" : `${variacion >= 0 ? "▲" : "▼"} ${Math.abs(variacion)} % contra el mismo día de la semana pasada`}</p></div>
        <div class="admin-caja admin-kpi"><p class="admin-kpi__num">${jugaronHoy ? Math.round((100 * ganaronHoy) / jugaronHoy) + " %" : "—"}</p><p class="admin-kpi__etiqueta">La sacaron</p></div>
        <div class="admin-caja admin-kpi"><p class="admin-kpi__num${reportesPendientes.length ? " admin__mal" : ""}">${reportesPendientes.length}</p><p class="admin-kpi__etiqueta">Preguntas con reportes sin revisar</p>
            <p class="admin__mini">${reportesPendientes.reduce((suma, grupo) => suma + grupo.items.length, 0)} reportes en total</p></div>
        <div class="admin-caja admin-kpi"><p class="admin-kpi__num">${sugerenciasPendientes.length}</p><p class="admin-kpi__etiqueta">Sugerencias sin revisar</p></div>
    </div>
    <div class="admin-dos">
        <section class="admin-caja"><h2 class="admin-subtitulo">Para atender</h2>
            ${urgentes.length ? urgentes.join("") : `<p class="admin__vacio">Nada pendiente. 🏁</p>`}
        </section>
        <section class="admin-caja"><h2 class="admin-subtitulo">Hoy por juego</h2>
            <table class="admin-tabla"><thead><tr><th>Juego</th><th>Jugaron</th><th>La sacaron</th><th>Ayer</th></tr></thead><tbody>${filas}</tbody></table>
        </section>
    </div>`;
}

function filtrosHtml(opciones: { valor: string; texto: string; cuenta?: number }[], actual: string, atributo: string) {
    return opciones
        .map(
            (opcion) =>
                `<button type="button" class="admin-filtro" ${atributo}="${esc(opcion.valor)}" aria-pressed="${opcion.valor === actual}">${esc(opcion.texto)}${opcion.cuenta === undefined ? "" : ` · ${opcion.cuenta}`}</button>`
        )
        .join("");
}

const coincideEstado = <T extends { hora: number }>(grupo: Grupo<T>, estado: string) =>
    estado === "todos" || (estado === "nuevo" ? pendiente(grupo) : grupo.estado === estado && !pendiente(grupo));

function vistaReportes(d: DatosPanel) {
    const filtro = filtros.reportes;
    const delJuego = d.reportes.filter((grupo) => !filtro.juego || grupo.id.endsWith(":" + filtro.juego));
    const lista = delJuego.filter((grupo) => coincideEstado(grupo, filtro.estado));
    const elegido = lista.find((grupo) => grupo.id === filtro.elegido) ?? lista[0];

    const estados = ["nuevo", "revisando", "arreglado", "descartado", "todos"].map((valor) => ({
        valor,
        texto: valor === "nuevo" ? "Sin revisar" : valor === "todos" ? "Todos" : NOMBRES_ESTADO[valor as keyof typeof NOMBRES_ESTADO],
        cuenta: delJuego.filter((grupo) => coincideEstado(grupo, valor)).length,
    }));
    const selector = `<select class="admin-selector" data-filtro-juego aria-label="Juego"><option value="">Todos los juegos</option>${JUEGOS_REPORTABLES.map(
        (juego) => `<option value="${juego}"${juego === filtro.juego ? " selected" : ""}>${esc(nombreJuego(juego))}</option>`
    ).join("")}</select>`;

    const filas = lista
        .map((grupo) => {
            const [fecha, juego] = grupo.id.split(":");
            const motivos = contar(grupo.items, (item) => item.motivo);
            const extra = nuevosDesdeMarca(grupo);
            return `<tr class="${grupo === elegido ? "admin-tabla__elegida" : ""}" data-elegir-reporte="${esc(grupo.id)}" tabindex="0">
                <td><b>${esc(cortoJuego(juego))}</b><p class="admin__mini">${esc(fechaCorta(fecha))}</p></td>
                <td>${esc(textoMotivo(juego, motivos[0][0]))}${motivos[0][1] > 1 ? ` (${motivos[0][1]})` : ""}</td>
                <td class="admin-numero">${grupo.items.length}</td>
                <td>${chipEstado(grupo.estado)}${extra ? `<p class="admin__mini admin__mal">+${extra} después</p>` : ""}</td>
            </tr>`;
        })
        .join("");

    return `<div class="admin-cabecera"><h1 class="admin-titulo">Reportes</h1>
        <div class="admin-filtros">${filtrosHtml(estados, filtro.estado, "data-filtro-estado-rep")}${selector}</div></div>
    <div class="admin-partido">
        <div class="admin-caja admin-caja--tabla">${
            filas
                ? `<table class="admin-tabla admin-tabla--elegible"><thead><tr><th>Pregunta</th><th>Motivo principal</th><th>Rep.</th><th>Estado</th></tr></thead><tbody>${filas}</tbody></table>`
                : `<p class="admin__vacio">No hay reportes acá.</p>`
        }</div>
        ${elegido ? detalleReporte(d, elegido) : ""}
    </div>`;
}

function detalleReporte(d: DatosPanel, grupo: Grupo<Reporte>) {
    const [fecha, juego] = grupo.id.split(":");
    const conteo = d.conteo[fecha]?.[juego];
    const pregunta = agenda && (agenda.JUEGOS_AGENDA as readonly string[]).includes(juego) ? agenda.preguntasDelDia(fecha, idsTop10, fichas)[juego as keyof ReturnType<typeof agenda.preguntasDelDia>] : null;
    const motivos = contar(grupo.items, (item) => item.motivo);
    const comentarios = [...grupo.items].sort((a, b) => b.hora - a.hora);
    const archivo = TODOS_LOS_JUEGOS.find((item) => item.id === juego)!.archivo;
    const enlace = fecha === d.hoy ? urlJuego(archivo) : urlJuego(archivo) + "?dia=" + fecha;

    return `<aside class="admin-caja admin-detalle">
        <p class="admin__mini">${esc(nombreJuego(juego))} · ${esc(fechaCorta(fecha))}${conteo?.jugaron ? ` · ${numero(conteo.jugaron)} jugaron · ${Math.round((100 * conteo.ganaron) / conteo.jugaron)} % la sacó` : ""}</p>
        <h2 class="admin-subtitulo admin-detalle__titulo">${esc(pregunta?.texto ?? (agenda ? "Pregunta del día" : "Cargando la pregunta…"))}</h2>
        ${pregunta ? `<p class="admin__mini">${esc(pregunta.detalle)}</p>` : ""}
        <h3 class="admin-detalle__seccion">Motivos</h3>
        <ul class="admin-motivos">${motivos.map(([motivo, cuenta]) => `<li><span>${esc(textoMotivo(juego, motivo))}</span><b>${cuenta}</b></li>`).join("")}</ul>
        <h3 class="admin-detalle__seccion">Lo que escribieron</h3>
        ${
            comentarios
                .filter((item) => item.texto)
                .map((item) => `<div class="admin-comentario"><p class="admin__mini">${esc(textoMotivo(juego, item.motivo))} · ${esc(hace(item.hora))}</p>${esc(item.texto)}</div>`)
                .join("") || `<p class="admin__mini">Nadie dejó un comentario.</p>`
        }
        ${comentarios.some((item) => !item.texto) ? `<p class="admin__mini">+ ${comentarios.filter((item) => !item.texto).length} sin comentario</p>` : ""}
        <div class="admin-acciones">
            <a class="admin-boton admin-boton--sec" href="${esc(enlace)}" target="_blank" rel="noopener">Jugar ese día ↗</a>
            <button type="button" class="admin-boton admin-boton--sec" data-copiar-reporte="${esc(grupo.id)}">Copiar resumen</button>
        </div>
        <div class="admin-acciones">
            ${(["revisando", "arreglado", "descartado"] as const)
                .map((estado) => `<button type="button" class="admin-boton${estado === "arreglado" ? "" : " admin-boton--sec"}" data-estado="${estado}" data-tipo="reporte" data-id="${esc(grupo.id)}"${grupo.estado === estado ? " aria-pressed=\"true\"" : ""}>${esc(NOMBRES_ESTADO[estado])}</button>`)
                .join("")}
            <button type="button" class="admin-boton admin-boton--peligro" data-borrar data-tipo="reporte" data-id="${esc(grupo.id)}">Borrar (spam)</button>
        </div>
    </aside>`;
}

function resumenReporte(grupo: Grupo<Reporte>) {
    const [fecha, juego] = grupo.id.split(":");
    const pregunta =
        agenda && (agenda.JUEGOS_AGENDA as readonly string[]).includes(juego) ? agenda.preguntasDelDia(fecha, idsTop10, fichas)[juego as "piloto"] : null;
    const lineas = [
        `Reportes de TCdle: ${nombreJuego(juego)}, ${fecha}${pregunta ? ` (${pregunta.texto}; ${pregunta.detalle})` : ""}`,
        ...contar(grupo.items, (item) => item.motivo).map(([motivo, cuenta]) => `- ${textoMotivo(juego, motivo)}: ${cuenta}`),
        "",
        "Comentarios:",
        ...grupo.items.filter((item) => item.texto).map((item) => `- ${item.texto}`),
    ];
    return lineas.join("\n");
}

function vistaSugerencias(d: DatosPanel) {
    const filtro = filtros.sugerencias;
    const deClase = d.sugerencias.filter((grupo) => grupo.items[0]?.clase === filtro.clase);
    const lista = deClase
        .filter((grupo) => coincideEstado(grupo, filtro.estado))
        .sort((a, b) => b.items.length - a.items.length || ultimo(b) - ultimo(a));
    const elegido = lista.find((grupo) => grupo.id === filtro.elegido) ?? lista[0];

    const clases = [
        { valor: "piloto", texto: "Pilotos" },
        { valor: "auto", texto: "Autos" },
        { valor: "idea", texto: "Ideas" },
    ].map((opcion) => ({ ...opcion, cuenta: d.sugerencias.filter((grupo) => grupo.items[0]?.clase === opcion.valor && pendiente(grupo)).length }));
    const estados = ["nuevo", "revisando", "arreglado", "descartado", "todos"].map((valor) => ({
        valor,
        texto: valor === "nuevo" ? "Sin revisar" : valor === "todos" ? "Todas" : valor === "arreglado" ? "Sumadas" : NOMBRES_ESTADO[valor as keyof typeof NOMBRES_ESTADO],
    }));

    const filas = lista
        .map((grupo) => {
            const primero = grupo.items[grupo.items.length - 1];
            const titulo = primero.clase === "idea" ? (primero.texto ?? "").slice(0, 70) : `${primero.nombre}${primero.clase === "auto" ? " " + primero.anio : ""}`;
            const marca = contar(grupo.items, (item) => item.marca)[0]?.[0];
            const enlaces = grupo.items.filter((item) => item.enlace).length;
            return `<tr class="${grupo === elegido ? "admin-tabla__elegida" : ""}" data-elegir-sugerencia="${esc(grupo.id)}" tabindex="0">
                <td class="admin-numero">${grupo.items.length}</td>
                <td><b>${esc(titulo)}</b>${marca ? `<p class="admin__mini">${esc(marca)}</p>` : ""}</td>
                <td class="admin__mini">${enlaces ? `${enlaces} ${enlaces === 1 ? "enlace" : "enlaces"}` : "—"}</td>
                <td class="admin__mini">${esc(hace(ultimo(grupo)))}</td>
            </tr>`;
        })
        .join("");

    return `<div class="admin-cabecera"><h1 class="admin-titulo">Sugerencias</h1>
        <div class="admin-filtros">${filtrosHtml(clases, filtro.clase, "data-filtro-clase")}</div></div>
    <div class="admin-filtros admin-filtros--segundo">${filtrosHtml(estados, filtro.estado, "data-filtro-estado-sug")}</div>
    <div class="admin-partido">
        <div class="admin-caja admin-caja--tabla">${
            filas
                ? `<table class="admin-tabla admin-tabla--elegible"><thead><tr><th>Pedidos</th><th>${filtro.clase === "idea" ? "Idea" : filtro.clase === "auto" ? "Auto" : "Piloto"}</th><th>Datos</th><th>Última</th></tr></thead><tbody>${filas}</tbody></table>`
                : `<p class="admin__vacio">No hay sugerencias acá.</p>`
        }</div>
        ${elegido ? detalleSugerencia(elegido) : ""}
    </div>`;
}

function detalleSugerencia(grupo: Grupo<Sugerencia>) {
    const items = [...grupo.items].sort((a, b) => b.hora - a.hora);
    const primero = grupo.items[0];
    const datosFila = (etiqueta: string, cuentas: [string, number][]) =>
        cuentas.length ? `<div class="admin-dato"><span>${esc(etiqueta)}</span><span>${cuentas.map(([valor, cuenta]) => `${esc(valor)}${grupo.items.length > 1 ? ` (${cuenta})` : ""}`).join(" · ")}</span></div>` : "";
    const enlaces = [...new Set(grupo.items.map((item) => item.enlace).filter(Boolean))] as string[];
    const titulo = primero.clase === "idea" ? "Idea" : `${contar(grupo.items, (item) => item.nombre)[0][0]}${primero.clase === "auto" ? " " + primero.anio : ""}`;

    return `<aside class="admin-caja admin-detalle">
        <p class="admin__mini">${esc(primero.clase === "idea" ? "Idea" : primero.clase === "auto" ? "Auto" : "Piloto")} · ${grupo.items.length} ${grupo.items.length === 1 ? "pedido" : "pedidos"} · el primero ${esc(hace(Math.min(...grupo.items.map((item) => item.hora))))}</p>
        <h2 class="admin-subtitulo admin-detalle__titulo">${esc(titulo)}</h2>
        ${primero.clase !== "idea" ? datosFila("Escrito como", contar(grupo.items, (item) => item.nombre)) : ""}
        ${datosFila("Marca", contar(grupo.items, (item) => item.marca))}
        ${primero.clase === "piloto" ? datosFila("Debut", contar(grupo.items, (item) => item.anio)) : ""}
        ${
            enlaces.length
                ? `<div class="admin-dato"><span>Enlaces</span><span>${enlaces
                      .map((enlace) => `<a href="${esc(enlace)}" target="_blank" rel="noopener noreferrer nofollow">${esc(new URL(enlace).hostname)}</a>`)
                      .join(" · ")}</span></div>`
                : ""
        }
        <h3 class="admin-detalle__seccion">Comentarios</h3>
        ${
            items
                .filter((item) => item.texto)
                .map((item) => `<div class="admin-comentario"><p class="admin__mini">${esc(item.firma ? `Firmado: ${item.firma}` : "Anónimo")} · ${esc(hace(item.hora))}</p>${esc(item.texto)}</div>`)
                .join("") || `<p class="admin__mini">Sin comentarios.</p>`
        }
        <div class="admin-acciones">
            ${primero.clase !== "idea" ? `<button type="button" class="admin-boton admin-boton--sec" data-copiar-sugerencia="${esc(grupo.id)}">Copiar entrada</button>` : ""}
            ${(["revisando", "arreglado", "descartado"] as const)
                .map(
                    (estado) =>
                        `<button type="button" class="admin-boton${estado === "arreglado" ? "" : " admin-boton--sec"}" data-estado="${estado}" data-tipo="sugerencia" data-id="${esc(grupo.id)}"${grupo.estado === estado ? " aria-pressed=\"true\"" : ""}>${estado === "arreglado" ? "Sumado" : esc(NOMBRES_ESTADO[estado])}</button>`
                )
                .join("")}
            <button type="button" class="admin-boton admin-boton--peligro" data-borrar data-tipo="sugerencia" data-id="${esc(grupo.id)}">Borrar (spam)</button>
        </div>
        ${primero.clase !== "idea" ? `<p class="admin__mini admin-detalle__nota">Al sumarlo, poné su fecha de alta (de mañana en adelante) en src/data/altas.json y corré node tests/fixtures/generar-seleccion.mjs: así no cambia ningún día que ya salió. "Copiar entrada" ya trae la línea.</p>` : ""}
    </aside>`;
}

/** Mañana en Argentina: la primera fecha de alta que no cambia ningún día que ya salió. */
const manana = () => new Date(Date.now() - 3 * 3600e3 + 86400e3).toISOString().slice(0, 10);

/** Un esqueleto para pegar en pilotos.json o autos.json con lo que mandó la gente, y su línea de altas.json. */
function entradaSugerencia(grupo: Grupo<Sugerencia>) {
    const nombre = contar(grupo.items, (item) => item.nombre)[0][0];
    const marca = contar(grupo.items, (item) => item.marca)[0]?.[0] ?? "";
    const anio = Number(contar(grupo.items, (item) => item.anio)[0]?.[0]) || null;
    const enlaces = [...new Set(grupo.items.map((item) => item.enlace).filter(Boolean))];
    if (grupo.items[0].clase === "auto") {
        const auto = { pilotoId: "COMPLETAR (id de " + nombre + ")", archivo: "COMPLETAR.webp", anio, fuentes: enlaces };
        return `// autos.json\n${JSON.stringify(auto, null, 4)}\n\n// altas.json, dentro de "autos"\n"COMPLETAR.webp": "${manana()}"`;
    }
    const piloto = JSON.stringify(
        {
            id: "COMPLETAR",
            nombre,
            marca,
            equipo: "",
            localidad: "",
            provincia: "",
            fechaNacimiento: "",
            campeonTC: false,
            anioDebutTC: anio,
            foto: "",
            fuentes: enlaces,
        },
        null,
        4
    );
    return `// pilotos.json\n${piloto}\n\n// altas.json, dentro de "pilotos"\n"COMPLETAR (el id)": "${manana()}"`;
}

function vistaProximos(d: DatosPanel) {
    if (!agenda) {
        return `<div class="admin-cabecera"><h1 class="admin-titulo">Próximos días</h1></div><p class="admin__vacio">Cargando los catálogos…</p>`;
    }
    const modulo = agenda;
    const dias = modulo.diasDesde(d.hoy, 14);
    const reportesPorPregunta = new Map(d.reportes.map((grupo) => [grupo.id, grupo.items.length]));

    const cabeza = `<tr><th>Día</th>${modulo.JUEGOS_AGENDA.map((juego) => `<th>${esc(cortoJuego(juego))}</th>`).join("")}</tr>`;
    const filas = dias
        .map((fecha) => {
            const preguntas = modulo.preguntasDelDia(fecha, idsTop10, fichas);
            const celdas = modulo.JUEGOS_AGENDA.map((juego) => {
                const pregunta = preguntas[juego];
                if (!pregunta) {
                    return `<td class="admin-agenda__celda">—</td>`;
                }
                const id = `${fecha}:${juego}`;
                const revisado = d.revisados.includes(id);
                const reportes = reportesPorPregunta.get(id) ?? 0;
                const clase = reportes ? " admin-agenda__celda--reportada" : pregunta.alerta && !revisado ? " admin-agenda__celda--alerta" : revisado ? " admin-agenda__celda--revisada" : "";
                return `<td class="admin-agenda__celda${clase}">
                    <button type="button" data-revisar="${esc(id)}" aria-pressed="${revisado}" title="${esc(pregunta.detalle)}">
                        <b>${esc(pregunta.texto)}</b>
                        <small>${reportes ? `${reportes} ${reportes === 1 ? "reporte" : "reportes"}` : pregunta.alerta && !revisado ? esc(pregunta.alerta) : revisado ? "✓ revisado" : esc(pregunta.detalle)}</small>
                    </button>
                </td>`;
            }).join("");
            return `<tr><th scope="row" class="admin-agenda__dia">${esc(fechaCorta(fecha))}</th>${celdas}</tr>`;
        })
        .join("");

    return `<div class="admin-cabecera"><h1 class="admin-titulo">Próximos días</h1>
        <p class="admin__mini">Tocá una pregunta para marcarla como revisada. Amarillo: tiene algo para mirar. Rojo: ya tiene reportes.</p></div>
    <div class="admin-caja admin-caja--tabla admin-agenda"><table class="admin-tabla"><thead>${cabeza}</thead><tbody>${filas}</tbody></table></div>
    <p class="admin__mini">La Grilla y Conexiones no están: se arman según la dificultad que elige cada uno.</p>`;
}

// ---------- Eventos ----------

raiz.querySelector<HTMLFormElement>("[data-form-entrar]")!.addEventListener("submit", async (evento) => {
    evento.preventDefault();
    const form = evento.currentTarget as HTMLFormElement;
    const error = form.querySelector<HTMLElement>("[data-error-entrar]")!;
    const boton = form.querySelector<HTMLButtonElement>("button")!;
    boton.disabled = true;
    const respuesta = await api("POST", { accion: "entrar", clave: new FormData(form).get("clave") }).catch(() => null);
    boton.disabled = false;
    if (respuesta?.estado === 204) {
        form.reset();
        error.hidden = true;
        mostrar("cargando", "Cargando…");
        cargar();
        return;
    }
    error.textContent = respuesta?.json?.error ?? "No se pudo entrar.";
    error.hidden = false;
});

raiz.querySelector("[data-salir]")!.addEventListener("click", async () => {
    await api("POST", { accion: "salir" }).catch(() => null);
    datos = null;
    mostrar("entrar");
});
raiz.querySelector("[data-actualizar]")!.addEventListener("click", () => cargar());
window.addEventListener("hashchange", () => {
    dibujar();
    principal.focus({ preventScroll: true });
});

async function copiar(texto: string, boton: HTMLElement) {
    try {
        await navigator.clipboard.writeText(texto);
        const antes = boton.textContent;
        boton.textContent = "¡Copiado!";
        setTimeout(() => (boton.textContent = antes), 1500);
    } catch {
        prompt("Copiá esto:", texto);
    }
}

principal.addEventListener("change", (evento) => {
    const destino = evento.target as HTMLSelectElement;
    if (destino.matches("[data-filtro-juego]")) {
        filtros.reportes.juego = destino.value;
        filtros.reportes.elegido = "";
        dibujar();
    }
});

raiz.addEventListener("click", async (evento) => {
    const destino = (evento.target as HTMLElement).closest<HTMLElement>(
        "[data-elegir-reporte], [data-elegir-sugerencia], [data-filtro-estado-rep], [data-filtro-estado-sug], [data-filtro-clase], [data-estado], [data-borrar], [data-revisar], [data-copiar-reporte], [data-copiar-sugerencia]"
    );
    if (!destino || !datos) {
        return;
    }
    const d = destino.dataset;

    if (d.elegirReporte !== undefined) {
        filtros.reportes.elegido = d.elegirReporte;
        // Desde el resumen: que el elegido esté en la lista que se ve.
        const grupo = datos.reportes.find((item) => item.id === d.elegirReporte);
        if (grupo && !coincideEstado(grupo, filtros.reportes.estado)) {
            filtros.reportes.estado = "todos";
        }
        if (grupo && filtros.reportes.juego && !grupo.id.endsWith(":" + filtros.reportes.juego)) {
            filtros.reportes.juego = "";
        }
        if (location.hash === "#reportes") {
            dibujar();
        }
    } else if (d.elegirSugerencia !== undefined) {
        filtros.sugerencias.elegido = d.elegirSugerencia;
        const grupo = datos.sugerencias.find((item) => item.id === d.elegirSugerencia);
        if (grupo) {
            filtros.sugerencias.clase = grupo.items[0].clase;
            if (!coincideEstado(grupo, filtros.sugerencias.estado)) {
                filtros.sugerencias.estado = "todos";
            }
        }
        if (location.hash === "#sugerencias") {
            dibujar();
        }
    } else if (d.filtroEstadoRep) {
        filtros.reportes.estado = d.filtroEstadoRep;
        filtros.reportes.elegido = "";
        dibujar();
    } else if (d.filtroEstadoSug) {
        filtros.sugerencias.estado = d.filtroEstadoSug;
        filtros.sugerencias.elegido = "";
        dibujar();
    } else if (d.filtroClase) {
        filtros.sugerencias.clase = d.filtroClase;
        filtros.sugerencias.elegido = "";
        dibujar();
    } else if (d.estado && d.tipo && d.id) {
        if (await cambiar({ accion: "estado", tipo: d.tipo, id: d.id, estado: d.estado })) {
            const lista: Grupo<{ hora: number }>[] = d.tipo === "reporte" ? datos.reportes : datos.sugerencias;
            const grupo = lista.find((item) => item.id === d.id);
            if (grupo) {
                grupo.estado = d.estado as Grupo<Reporte>["estado"];
                grupo.marcado = Date.now();
            }
            actualizarCuentas();
            dibujar();
        }
    } else if (d.borrar !== undefined && d.tipo && d.id) {
        if (confirm("¿Borrar este grupo para siempre? No se puede deshacer.") && (await cambiar({ accion: "borrar", tipo: d.tipo, id: d.id }))) {
            if (d.tipo === "reporte") {
                datos.reportes = datos.reportes.filter((item) => item.id !== d.id);
            } else {
                datos.sugerencias = datos.sugerencias.filter((item) => item.id !== d.id);
            }
            actualizarCuentas();
            dibujar();
        }
    } else if (d.revisar) {
        const [fecha, juego] = d.revisar.split(":");
        const revisado = !datos.revisados.includes(d.revisar);
        if (await cambiar({ accion: "revisar", fecha, juego: juego as JuegoId, revisado })) {
            datos.revisados = revisado ? [...datos.revisados, d.revisar] : datos.revisados.filter((item) => item !== d.revisar);
            dibujar();
        }
    } else if (d.copiarReporte) {
        const grupo = datos.reportes.find((item) => item.id === d.copiarReporte);
        if (grupo) {
            copiar(resumenReporte(grupo), destino);
        }
    } else if (d.copiarSugerencia) {
        const grupo = datos.sugerencias.find((item) => item.id === d.copiarSugerencia);
        if (grupo) {
            copiar(entradaSugerencia(grupo), destino);
        }
    }
});

// Las filas de las tablas también se eligen con Enter.
principal.addEventListener("keydown", (evento) => {
    const fila = (evento.target as HTMLElement).closest("tr[tabindex]");
    if (fila && (evento.key === "Enter" || evento.key === " ")) {
        evento.preventDefault();
        (fila as HTMLElement).click();
    }
});

cargar();
