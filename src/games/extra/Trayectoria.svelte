<script lang="ts">
    // Adiviná la campaña: cada temporada es la puerta del auto (color de la marca, logo y el
    // número en el círculo blanco) con las victorias y podios de ese año. Se ven tres; cada
    // error despega la cinta de dos más. En el celular las puertas van en una fila que se
    // desliza; en PC, toda la campaña en una grilla que entra en la pantalla. Abajo del
    // buscador, las rayitas de los intentos y la cara de cada piloto que no era.
    import { tick } from "svelte";
    import Buscador from "../../components/Buscador.svelte";
    import ResultadoEnLinea from "../../components/ResultadoEnLinea.svelte";
    import OpcionPiloto from "../../components/OpcionPiloto.svelte";
    import PanelIntento from "../../components/PanelIntento.svelte";
    import { pilotos } from "../../data/catalogo/pilotos";
    import type { Piloto } from "../../data/tipos";
    import { obtenerAlmacenamiento } from "../../lib/almacenamiento";
    import { construirTextoCompartir } from "../../lib/compartir";
    import { leerDiaJuego } from "../../lib/dia-juego";
    import { contarTemporadasVisibles, elegirTrayectoria, limpiarMarca, LOGOS_PUERTA, MAXIMO_INTENTOS_TRAYECTORIA, type FichaPiloto } from "../../lib/extra";
    import { palabraIntentos } from "../../lib/intentos";
    import { crearPartidaExtra } from "../../lib/partida-extra";
    import { obtenerApellidoPiloto, obtenerImagenMiniPiloto, obtenerTextoBusquedaPiloto } from "../../lib/pilotos";
    import { urlImagen, urlSitio } from "../../lib/rutas";
    import { obtenerLogoMarca } from "../../lib/top10";

    let { fichas }: { fichas: FichaPiloto[] } = $props();

    const dia = leerDiaJuego(location.search);
    const fecha = dia.fecha;
    const secreto = elegirTrayectoria(fichas, dia.fechaSeleccion);
    const partida = crearPartidaExtra<number[]>(obtenerAlmacenamiento(), "trayectoria", dia);

    let intentos = $state<number[]>(partida.leer() ?? []);
    let mensaje = $state("");
    let campoBuscador: ReturnType<typeof Buscador<Piloto>> | undefined = $state();
    let modal: ReturnType<typeof ResultadoEnLinea> | undefined = $state();
    /** Desde qué puerta se despega la cinta (la jugada de recién); null al cargar, así no se anima. */
    let destaparDesde = $state<number | null>(null);
    /** El último intento errado entra animado (la cara sube); los anteriores, quietos. */
    let caraNueva = $state<number | null>(null);
    let fila: HTMLElement | undefined = $state();

    const acerto = $derived(intentos.includes(secreto.id));
    const terminada = $derived(acerto || intentos.length >= MAXIMO_INTENTOS_TRAYECTORIA);
    const errores = $derived(intentos.filter((id) => id !== secreto.id).length);
    const visibles = $derived(contarTemporadasVisibles(secreto.temporadas.length, errores, terminada));
    const fallados = $derived(
        intentos
            .filter((id) => id !== secreto.id)
            .map((id) => pilotos.find((piloto) => piloto.id === id))
            .filter((piloto) => piloto !== undefined)
    );
    const filasPuertas = secreto.temporadas.length > 7 ? 2 : 1;
    const fotoSecreto =$derived(pilotos.find((piloto) => piloto.id === secreto.id)?.foto ?? secreto.foto);
    /** Años sin finales entre una temporada y la siguiente: un hueco en la barra de colores. */
    const hayHueco = (indice: number) => {
        const siguiente = secreto.temporadas[indice + 1];
        return Boolean(siguiente) && siguiente.anio !== secreto.temporadas[indice].anio + 1;
    };
    /** "Ford (Mustang)" → "ford": da el color de la puerta (extra.css) y el logo grande en blanco. */
    const claveMarca = (marca: string) =>
        limpiarMarca(marca)
            .toLowerCase()
            .normalize("NFD")
            .replace(/[̀-ͯ]/g, "")
            .replace(/\s+/g, "-");
    /**
     * Nueva Generación ("Ford (Mustang)", desde 2024): el logo del modelo que ya usa el sitio,
     * con sus colores. Antes: el logo grande en blanco de la marca (LOGOS_PUERTA). Una marca
     * sin ninguno de los dos (o sin logo en el sitio) muestra su nombre escrito.
     */
    const logoMarca = (marca: string): { src: string; nueva: boolean } | null => {
        const blanco = marca.includes("(") ? undefined : LOGOS_PUERTA[limpiarMarca(marca)];
        if (blanco) {
            return { src: urlImagen("marcas/" + blanco), nueva: false };
        }
        const delSitio = obtenerLogoMarca(marca);
        return delSitio ? { src: urlImagen(delSitio), nueva: true } : null;
    };
    const plural = (n: number, uno: string, varios: string) => (n === 1 ? uno : varios);

    const marcador = $derived({ puntaje: acerto ? intentos.length : null, maximo: MAXIMO_INTENTOS_TRAYECTORIA, gano: acerto });
    const armarTexto = (racha: number) =>
        construirTextoCompartir({
            juego: "trayectoria",
            fecha,
            puntaje: marcador.puntaje,
            maximo: MAXIMO_INTENTOS_TRAYECTORIA,
            racha,
            filas: [intentos.map((id) => (id === secreto.id ? "verde" : "negro"))],
            url: urlSitio(),
        });

    function guardar() {
        partida.guardar(intentos, { terminada, gano: acerto, intentos });
    }

    // Registra la racha de una partida terminada (no la suma dos veces el mismo día).
    if (terminada) {
        guardar();
    }

    /** En el celular la fila se desliza: lleva a la vista la primera puerta que se destapó. */
    function mostrarPuerta(indice: number) {
        const puerta = fila?.querySelector<HTMLElement>(`[data-indice="${indice}"]`);
        if (!fila || !puerta || fila.scrollWidth <= fila.clientWidth) {
            return;
        }
        const reducir = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        fila.scrollTo({ left: Math.max(0, puerta.offsetLeft - fila.offsetLeft - 8), behavior: reducir ? "auto" : "smooth" });
    }

    async function intentar() {
        if (terminada) {
            return;
        }
        const { elemento } = campoBuscador!.resolver();
        if (!elemento) {
            mensaje = "Elegí un piloto de la lista.";
            campoBuscador!.sacudir();
            return;
        }
        if (intentos.includes(elemento.id)) {
            mensaje = "Ya probaste con " + elemento.nombre + ".";
            return;
        }

        const tapadasDesde = visibles;
        intentos = [...intentos, elemento.id];
        guardar();
        campoBuscador!.limpiar();
        mensaje = "";
        destaparDesde = tapadasDesde;
        caraNueva = elemento.id === secreto.id ? null : elemento.id;
        await tick();
        mostrarPuerta(tapadasDesde);
        if (terminada) {
            modal?.abrir();
        } else {
            campoBuscador!.enfocar();
        }
    }

    // Al cargar, la fila del celular arranca en la última puerta a la vista.
    $effect(() => {
        if (fila && destaparDesde === null) {
            mostrarPuerta(Math.max(0, visibles - 1));
        }
    });
</script>

<!--
    En PC: una fila hasta siete temporadas (más grandes y centradas) y dos filas parejas
    desde ocho (diez: cinco y cinco; diecisiete: nueve y ocho). Tres filas las achicaban demasiado.
-->
<div
    class="campana"
    class:campana--terminada={terminada}
    style:--columnas={Math.ceil(secreto.temporadas.length / filasPuertas)}
    style:--filas={filasPuertas}
>
    <ol class="campana__puertas" aria-label="Temporadas del piloto" bind:this={fila}>
        {#each secreto.temporadas as temporada, indice (temporada.anio)}
            {@const visible = indice < visibles}
            {@const logo = logoMarca(temporada.marca)}
            {#if visible}
                <li
                    class={"puerta puerta--" + claveMarca(temporada.marca)}
                    class:puerta--nueva={destaparDesde !== null && indice >= destaparDesde}
                    style:--i={destaparDesde !== null ? indice - destaparDesde : 0}
                    data-indice={indice}
                >
                    <span class="puerta__cabeza">
                        <span class="puerta__anio">{temporada.anio}</span>
                        {#if logo}
                            <img class="puerta__logo" class:puerta__logo--nueva={logo.nueva} src={logo.src} alt={limpiarMarca(temporada.marca)} />
                        {:else}
                            <span class="puerta__marca">{limpiarMarca(temporada.marca)}</span>
                        {/if}
                    </span>
                    <span class="puerta__numero" class:puerta__numero--largo={String(temporada.numero).length > 2}>{temporada.numero}</span>
                    <span class="puerta__datos">
                        <span
                            ><b>{temporada.victorias}</b>
                            <i class="puerta__largo">{plural(temporada.victorias, "victoria", "victorias")}</i><i class="puerta__corto" aria-hidden="true"
                                >vic.</i
                            ></span
                        >
                        <span
                            ><b>{temporada.podios}</b>
                            <i class="puerta__largo">{plural(temporada.podios, "podio", "podios")}</i><i class="puerta__corto" aria-hidden="true">pod.</i></span
                        >
                    </span>
                </li>
            {:else}
                <li class="puerta puerta--tapada" data-indice={indice}>
                    <span class="puerta__cabeza"><span class="puerta__anio">{temporada.anio}</span></span>
                    <span class="puerta__cinta" aria-label="Temporada sin destapar">?</span>
                </li>
            {/if}
        {/each}
    </ol>

    <div class="campana__barra" aria-hidden="true">
        <div class="campana__colores">
            {#each secreto.temporadas as temporada, indice (temporada.anio)}
                <span class={indice < visibles ? "puerta--" + claveMarca(temporada.marca) : ""}></span>
                {#if hayHueco(indice)}<span class="campana__hueco"></span>{/if}
            {/each}
        </div>
        <div class="campana__extremos">
            <span>{secreto.temporadas[0].anio}</span>
            <span>{secreto.temporadas[secreto.temporadas.length - 1].anio}</span>
        </div>
    </div>

    <PanelIntento titulo="Elegí un piloto" oculto={terminada} deshabilitado={terminada} alIntentar={intentar}>
        {#snippet buscador()}
            <Buscador
                bind:this={campoBuscador}
                id="nombre-trayectoria"
                idLista="sugerencias-trayectoria"
                etiquetaCampo="Nombre del piloto"
                consejoVacio="Probá con el apellido."
                placeholder="Nombre del piloto"
                elementos={pilotos}
                obtenerEtiqueta={(piloto: Piloto) => piloto.nombre}
                obtenerTextoBusqueda={obtenerTextoBusquedaPiloto}
                obtenerTextoCorto={obtenerApellidoPiloto}
                minimoCaracteres={1}
                deshabilitado={terminada}
                estaExcluido={(piloto: Piloto) => intentos.includes(piloto.id)}
                alEnviar={intentar}
                alCambiar={() => (mensaje = "")}
            >
                {#snippet opcion(piloto: Piloto)}
                    <OpcionPiloto {piloto} />
                {/snippet}
            </Buscador>
        {/snippet}
        {#snippet pie()}
            <p class="mensaje-juego" aria-live="polite">{mensaje}</p>
        {/snippet}
    </PanelIntento>

    <ResultadoEnLinea
        bind:this={modal}
        clase="campana__cierre"
        juego="trayectoria"
        {fecha}
        {terminada}
        correcto={acerto}
        nombre={secreto.nombre}
        detalle={acerto
            ? "Lo sacaste en " + intentos.length + " " + palabraIntentos(intentos.length) + "."
            : "No lo sacaste en los " + MAXIMO_INTENTOS_TRAYECTORIA + " intentos."}
        foto={urlImagen(fotoSecreto)}
        etiqueta={acerto ? "Bandera a cuadros · " + intentos.length + " " + palabraIntentos(intentos.length) : "Era la campaña de"}
        cuentaRegresiva="Nueva campaña en"
        {armarTexto}
        {marcador}
        espera={destaparDesde === null ? 0 : Math.min(900, (secreto.temporadas.length - destaparDesde) * 90 + 300)}
    />

    <div class="campana__intentos" role="img" aria-label={"Intentos: " + intentos.length + " de " + MAXIMO_INTENTOS_TRAYECTORIA}>
        {#each { length: MAXIMO_INTENTOS_TRAYECTORIA }, indice}
            {@const id = intentos[indice]}
            <i class:campana__intento--bien={id !== undefined && id === secreto.id} class:campana__intento--mal={id !== undefined && id !== secreto.id}></i>
        {/each}
    </div>

    {#if fallados.length > 0}
        <ul class="campana__fallados" aria-label="Pilotos que no eran">
            {#each fallados as piloto (piloto.id)}
                <li class="campana__fallado" class:campana__fallado--nuevo={piloto.id === caraNueva} aria-label={"No es " + piloto.nombre}>
                    <span class="campana__cara"><img src={urlImagen(obtenerImagenMiniPiloto(piloto))} alt="" /><i aria-hidden="true">✕</i></span>
                    <span class="campana__apellido" aria-hidden="true">{obtenerApellidoPiloto(piloto)}</span>
                </li>
            {/each}
        </ul>
    {/if}
</div>
