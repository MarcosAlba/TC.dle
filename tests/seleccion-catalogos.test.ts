// Red de seguridad para los catálogos: lo que sale cada día (piloto, auto,
// circuito, palabra y final del Top 10) tiene que seguir siendo exactamente lo
// mismo, porque la gente comparte y compara el resultado del día y el archivo
// deja jugar los días anteriores.
//
// Sumar algo a un catálogo se hace con fecha de alta (src/data/altas.json y
// src/lib/altas.ts): cambia solo los días desde esa fecha. Después se regenera el
// fixture, y el script se niega si cambia algún día hasta hoy.
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import altas from "../src/data/altas.json";
import { calcularSeleccion, fechaDelDia, modos } from "./ayuda/calcular-seleccion";
import { vigentes } from "../src/lib/altas";

const esperado = JSON.parse(readFileSync(path.join(import.meta.dirname, "fixtures/seleccion-diaria.json"), "utf8"));
const actual = calcularSeleccion();
const AYUDA =
    "Si sumaste algo a un catálogo, ponele fecha de alta (de mañana en adelante) en src/data/altas.json y regenerá: node tests/fixtures/generar-seleccion.mjs";

describe("selección diaria fijada por el fixture", () => {
    it("el algoritmo no cambia: el piloto del día seguiría siendo el mismo para todos", () => {
        expect(actual.algoritmo).toEqual(esperado.algoritmo);
    });

    for (const [modo, datos] of Object.entries<any>(esperado.modos)) {
        describe(modo, () => {
            it("mantiene el catálogo, su orden y sus fechas de alta", () => {
                expect(actual.modos[modo].catalogo, AYUDA).toEqual(datos.catalogo);
            });

            it(`elige lo mismo cada día durante ${esperado.dias} días`, () => {
                expect(actual.modos[modo].seleccion, AYUDA).toEqual(datos.seleccion);
            });
        });
    }
});

describe("fechas de alta", () => {
    it("cada fecha de altas.json es AAAA-MM-DD y nombra algo que existe", () => {
        const existentes: Record<string, Set<string>> = {
            pilotos: new Set([...modos.pilotos.elementos.map(modos.pilotos.etiqueta)]),
            autos: new Set(modos.autos.elementos.map(modos.autos.etiqueta)),
            circuitos: new Set(modos.circuitos.elementos.map(modos.circuitos.etiqueta)),
            palabras: new Set(JSON.parse(readFileSync(path.join(import.meta.dirname, "../src/data/palabras.json"), "utf8"))),
            carreras: new Set(JSON.parse(readFileSync(path.join(import.meta.dirname, "../src/data/carreras.json"), "utf8")).map((c: { id: string }) => c.id)),
        };
        // Los pilotos de pilotos-extra.json (Grilla y Conexiones) también pueden tener alta.
        for (const piloto of JSON.parse(readFileSync(path.join(import.meta.dirname, "../src/data/pilotos-extra.json"), "utf8"))) {
            existentes.pilotos.add(String(piloto.id));
        }
        for (const [catalogo, fechas] of Object.entries<Record<string, string>>(altas)) {
            expect(existentes[catalogo], `catálogo desconocido en altas.json: ${catalogo}`).toBeDefined();
            for (const [etiqueta, fecha] of Object.entries(fechas)) {
                expect(fecha, `${catalogo} ${etiqueta}`).toMatch(/^\d{4}-\d{2}-\d{2}$/);
                expect(existentes[catalogo].has(etiqueta), `${catalogo}: "${etiqueta}" no está en el catálogo`).toBe(true);
            }
        }
    });

    it("algo dado de alta no cuenta los días anteriores y sí desde su fecha", () => {
        const elementos = ["a", "c", "b"];
        const altasPrueba = { c: "2026-12-01" };
        const etiqueta = (letra: string) => letra;
        expect(vigentes(elementos, "palabras", etiqueta, new Date(2026, 10, 30, 23, 59), altasPrueba)).toEqual(["a", "b"]);
        expect(vigentes(elementos, "palabras", etiqueta, new Date(2026, 11, 1), altasPrueba)).toEqual(["a", "c", "b"]);
        // Sin altas, vigentes() devuelve el catálogo entero en el mismo orden (el sorteo no cambia).
        expect(vigentes(elementos, "palabras", etiqueta, fechaDelDia(0), {})).toEqual(elementos);
    });
});
