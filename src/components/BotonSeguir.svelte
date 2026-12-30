<script lang="ts">
    // Al terminar: el próximo juego pendiente de hoy, a un toque ("Seguí: Auto · quedan 7").
    // Con los ocho hechos lleva a la portada, donde se comparte el día. Se dibuja recién con
    // la partida terminada, cuando su resultado ya está guardado.
    import { obtenerAlmacenamiento } from "../lib/almacenamiento";
    import type { JuegoId } from "../lib/juegos";
    import { contarPendientes, obtenerEstadoJuegos, obtenerSiguienteJuego } from "../lib/rachas";
    import { urlInicio, urlJuego } from "../lib/rutas";

    let { juego }: { juego: JuegoId } = $props();

    const juegos = obtenerEstadoJuegos(obtenerAlmacenamiento());
    const siguiente = $derived(obtenerSiguienteJuego(juego, juegos));
    const pendientes = $derived(contarPendientes(juego, juegos));
</script>

<a class="jugar-mas" href={siguiente ? urlJuego(siguiente.archivo) : urlInicio()}>
    {#if siguiente}
        <span class="jugar-mas__texto">
            <span>Seguí: {siguiente.corto}</span>
            <small>{pendientes === 1 ? "Te queda 1 juego hoy" : "Te quedan " + pendientes + " hoy"}</small>
        </span>
    {:else}
        <span class="jugar-mas__texto">
            <span>¡Los {juegos.length} listos!</span>
            <small>Compartí tu día</small>
        </span>
    {/if}
    <svg class="icono" viewBox="0 0 22 16" aria-hidden="true"><use href="#icono-avanzar"></use></svg>
</a>
