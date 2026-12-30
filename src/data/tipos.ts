/*
 * Esquema de los catálogos. Estos tipos son la documentación de los datos:
 * si un JSON no los cumple, `validar.ts` frena el build y los tests.
 *
 * IMPORTANTE: el piloto, el auto, el circuito y la palabra de cada día salen
 * de mezclar cada catálogo con una semilla que depende de su ORDEN y su
 * CANTIDAD. Lo que se suma lleva fecha de alta en altas.json (de mañana en
 * adelante): cada día se sortea solo entre lo que ya estaba (src/lib/altas.ts),
 * así no cambia ningún día que ya salió. Después se regenera el fixture con
 * `node tests/fixtures/generar-seleccion.mjs`, que se niega si cambia algún día
 * hasta hoy. Sacar o reordenar lo que ya está sí cambia los días pasados.
 */

/** "carrerasGanadas" > "series" > "clasificaciones" > "carrerasCorridas": se usa el primero que tenga sentido. */
export type TipoEstadistica = "carrerasGanadas" | "series" | "clasificaciones" | "carrerasCorridas";

export interface EstadisticaDestacada {
    tipo: TipoEstadistica;
    valor: number;
}

/**
 * Marcas con su logo en public/assets/images/marcas (ver LOGOS_MARCAS en
 * src/lib/pilotos.ts). Los pilotos actuales llevan "(NG)" (Nueva Generación)
 * y usan el logo actual; las leyendas van sin "(NG)" y usan el logo clásico,
 * salvo que su último auto haya sido de la Nueva Generación.
 */
export interface Piloto {
    /** Único y estable: es lo que se guarda en la partida. */
    id: number;
    nombre: string;
    /** También se busca: "pechito" encuentra a José María López. */
    apodo?: string;
    marca: string;
    /** Último equipo; sin equipo formal, "Estructura propia". */
    equipo: string;
    localidad: string;
    provincia: string;
    /** AAAA-MM-DD */
    fechaNacimiento: string;
    /** AAAA-MM-DD. Si falleció, la edad se muestra al morir, con †. */
    fechaFallecimiento?: string;
    campeonTC: boolean;
    anioDebutTC: number;
    /** Leyendas que ya no corren: la pista del número dice "Corría con…". */
    retirado?: boolean;
    /**
     * Dejó de correr en el TC después de esa temporada, pero no se lo marca `retirado`
     * (eso lo sacaría de Conexiones y cambiaría días que ya salieron). Solo cambia el
     * texto de la pista del número: "En su última carrera de TC corrió con el número…".
     */
    ultimaTemporada?: number;
    /** Foto, relativa a public/assets/images. La miniatura está en pilotos/mini/<nombre>.webp. */
    foto: string;
    /** Pistas extra del modo piloto: null mientras no se cargue el dato (no se muestra la pista). */
    numeroAuto: number | null;
    datoPeculiar: string | null;
    /** No está en pilotos.json: se calcula de las finales (src/lib/estadisticas-pilotos.ts). */
    estadisticaDestacada: EstadisticaDestacada | null;
}

/**
 * Un auto sorteable del modo Auto. Para sumar una temporada de un piloto se
 * agrega una entrada con el mismo pilotoId, otro archivo y su año.
 * La etiqueta que fija la selección diaria es `archivo`: no se renombra.
 */
export interface Auto {
    /** Piloto de pilotos.json que hay que adivinar. */
    pilotoId: number;
    /** Imagen dentro de public/assets/images/autos. */
    archivo: string;
    /** Año del diseño de ese auto: habilita la ronda extra del año. */
    anio: number | null;
}

/** Una configuración jugable de un autódromo (las variantes que cambian la silueta van separadas). */
export interface Circuito {
    id: string;
    /** Agrupa las variantes de un mismo autódromo. */
    sedeId: string;
    nombre: string;
    /** "Circuito principal" o el nombre de la variante. */
    variante: string;
    /** Respuestas alternativas que también se aceptan. */
    aliases: string[];
    ciudad: string;
    provincia: string;
    /** Ubicación aproximada del autódromo (grados decimales): la distancia y la dirección de cada intento. */
    coordenadas: { lat: number; lon: number };
    longitud: string;
    participacionTC: string;
    /** SVG dentro de public/assets/images/circuitos. */
    imagen: string;
    fuente: string;
}

/** Una posición de la final de una carrera. */
export interface ResultadoCarrera {
    /** 1..n, sin huecos; incluye a los que abandonaron. */
    posicion: number;
    numero: number;
    /** "Nombre Apellido". */
    piloto: string;
    /** El apellido según la ACTC: "Ponce de León", "Catalán Magni". */
    apellido: string;
    marca: string;
    vueltas: number;
    /** Diferencia con el ganador según la ACTC; null para el ganador. */
    diferencia: string | null;
}

/**
 * Final de una carrera del TC. Viene del repo tcdle-resultados (scripts/bajar-carreras.mjs):
 * no se edita a mano. El id es estable ("2019-05-rosario"); sumar o sacar carreras
 * cambia la selección diaria igual que en los otros catálogos.
 */
export interface Carrera {
    id: string;
    anio: number;
    fechaNro: number;
    nombre: string;
    circuito: string;
    /** AAAA-MM-DD */
    fecha: string;
    resultados: ResultadoCarrera[];
}

/**
 * Foto de la ACTC de un piloto de las carreras que no está en pilotos.json.
 * Viene del repo tcdle-resultados (scripts/bajar-carreras.mjs), igual que
 * carreras.json. Los que no tienen ninguna foto llevan la silueta genérica.
 */
export interface FotoCarrera {
    /** Nombre como figura en los resultados. */
    piloto: string;
    /** Archivo dentro de public/assets/images/pilotos-carreras. */
    archivo: string;
    /** La imagen original en el sitio de la ACTC. */
    origenUrl: string;
}

/**
 * Palabras del Wordle del TC: solo letras A-Z o Ñ en mayúsculas, sin tildes
 * ni espacios, de 4 a 8 letras, sin repetir. La palabra es su propio id.
 */
export type Palabra = string;

export const LARGO_MINIMO_PALABRA = 4;
export const LARGO_MAXIMO_PALABRA = 8;
