/* =====================================================================
   pruebas.js — Pruebas automáticas del núcleo de cálculo
   ---------------------------------------------------------------------
   Comparan los resultados de dinamica.js contra soluciones conocidas
   (fórmulas cerradas y ejercicios resueltos a mano).
   Las usa pruebas.html para mostrar una tabla con ✔ / ✘.
   ===================================================================== */

import {
    analisisModal, rigidezPorColumnas, moduloElasticidad,
    aceleracionEspectral, periodosEspectro, respuestaEspectral,
    matrizMasa, matrizRigidez, validarEdificio,
} from "./dinamica.js";
import { formatear } from "./formato.js";

/** Compara dos números con tolerancia relativa. */
function cerca(a, b, tolerancia = 1e-6) {
    return Math.abs(a - b) <= tolerancia * Math.max(1, Math.abs(b));
}

/** Producto {a}ᵀ[A]{b}. */
function productoMatricial(a, A, b) {
    let suma = 0;
    for (let i = 0; i < a.length; i++)
        for (let j = 0; j < b.length; j++) suma += a[i] * A[i][j] * b[j];
    return suma;
}

/** Lista de pruebas: cada una devuelve { ok, detalle }. */
const PRUEBAS = [
    {
        nombre: "2 pisos iguales: frecuencias exactas ω² = (k/m)(3 ∓ √5)/2",
        ejecutar() {
            const m = 10, k = 20000;
            const { modos } = analisisModal([m, m], [k, k]);
            const w1 = Math.sqrt(k / m * (3 - Math.sqrt(5)) / 2);
            const w2 = Math.sqrt(k / m * (3 + Math.sqrt(5)) / 2);
            return {
                ok: cerca(modos[0].omega, w1) && cerca(modos[1].omega, w2),
                detalle: `ω1 = ${formatear(modos[0].omega)} (exacto ${formatear(w1)}), ω2 = ${formatear(modos[1].omega)} (exacto ${formatear(w2)}) rad/s`,
            };
        },
    },
    {
        nombre: "2 pisos iguales: formas modales φ1 = [0.618, 1] y φ2 = [−1.618, 1]",
        ejecutar() {
            const { modos } = analisisModal([10, 10], [20000, 20000]);
            const aureo = (Math.sqrt(5) - 1) / 2;
            return {
                ok: cerca(modos[0].phi[0], aureo) && cerca(modos[1].phi[0], -1 / aureo),
                detalle: `φ1 = [${modos[0].phi.map(formatear)}], φ2 = [${modos[1].phi.map(formatear)}]`,
            };
        },
    },
    {
        nombre: "5 pisos uniformes: ωj = 2√(k/m)·sen[(2j−1)π / (2(2N+1))]",
        ejecutar() {
            const N = 5, m = 25, k = 45000;
            const { modos } = analisisModal(Array(N).fill(m), Array(N).fill(k));
            const exactas = modos.map((_, j) => 2 * Math.sqrt(k / m) * Math.sin((2 * (j + 1) - 1) * Math.PI / (2 * (2 * N + 1))));
            const ok = modos.every((modo, j) => cerca(modo.omega, exactas[j], 1e-9));
            return { ok, detalle: `T = [${modos.map(x => formatear(x.periodo)).join(", ")}] s` };
        },
    },
    {
        nombre: "Ortogonalidad: φ1ᵀ·M·φ2 = 0 y φ1ᵀ·K·φ2 = 0",
        ejecutar() {
            const masas = [32, 30, 24], rigideces = [60000, 54000, 40000];
            const { modos } = analisisModal(masas, rigideces);
            const M = matrizMasa(masas), K = matrizRigidez(rigideces);
            const m12 = productoMatricial(modos[0].phi, M, modos[1].phi);
            const k12 = productoMatricial(modos[0].phi, K, modos[1].phi);
            return { ok: Math.abs(m12) < 1e-8 && Math.abs(k12) < 1e-4, detalle: `φ1ᵀMφ2 = ${m12.toExponential(2)}, φ1ᵀKφ2 = ${k12.toExponential(2)}` };
        },
    },
    {
        nombre: "La suma de masas efectivas es igual a la masa total",
        ejecutar() {
            const masas = [32, 30, 24], rigideces = [60000, 54000, 40000];
            const modal = analisisModal(masas, rigideces);
            const suma = modal.modos.reduce((s, x) => s + x.masaEfectiva, 0);
            return { ok: cerca(suma, modal.masaTotal), detalle: `Σ M* = ${formatear(suma)} ; masa total = ${formatear(modal.masaTotal)} t` };
        },
    },
    {
        nombre: "Rigidez por columnas: k = n·12EI/h³ con E = 4700√f'c",
        ejecutar() {
            // 4 columnas de 0.40 x 0.40 m, h = 3 m, f'c = 21 MPa (resuelto a mano)
            const E = 4700 * Math.sqrt(21) * 1000;          // 21 538 106 kN/m²
            const I = 0.40 * 0.40 ** 3 / 12;                // 0.0021333 m⁴
            const aMano = 4 * 12 * E * I / 3 ** 3;          // ≈ 81 690 kN/m
            const k = rigidezPorColumnas(4, 0.40, 0.40, 3, 21);
            return { ok: cerca(k, aMano) && cerca(moduloElasticidad(21), E), detalle: `k = ${formatear(k)} kN/m` };
        },
    },
    {
        nombre: "Espectro NSR-10 continuo en Tc y en TL",
        ejecutar() {
            const espectro = { Aa: 0.15, Av: 0.20, Fa: 1.5, Fv: 2.0, I: 1.0 };
            const { Tc, TL } = periodosEspectro(espectro);
            const saltoTc = Math.abs(aceleracionEspectral(Tc - 1e-9, espectro) - aceleracionEspectral(Tc + 1e-9, espectro));
            const saltoTL = Math.abs(aceleracionEspectral(TL - 1e-9, espectro) - aceleracionEspectral(TL + 1e-9, espectro));
            return { ok: saltoTc < 1e-6 && saltoTL < 1e-6, detalle: `Tc = ${formatear(Tc)} s, TL = ${formatear(TL)} s, Sa meseta = ${formatear(aceleracionEspectral(0.2, espectro))} g` };
        },
    },
    {
        nombre: "1 piso: u = Sa·g/ω² y cortante basal V = m·Sa·g",
        ejecutar() {
            const m = 20, k = 30000, h = 3, g = 9.81;
            const espectro = { Aa: 0.15, Av: 0.20, Fa: 1.5, Fv: 2.0, I: 1.0 };
            const modal = analisisModal([m], [k]);
            const r = respuestaEspectral([m], [h], modal, espectro, g);
            const w = Math.sqrt(k / m);
            const Sa = aceleracionEspectral(2 * Math.PI / w, espectro);
            return {
                ok: cerca(r.u[0], Sa * g / (w * w)) && cerca(r.cortanteBasal, m * Sa * g),
                detalle: `u = ${formatear(r.u[0])} m, V = ${formatear(r.cortanteBasal)} kN`,
            };
        },
    },
    {
        nombre: "Validación: rechaza masas negativas y columnas no enteras",
        ejecutar() {
            const edificio = {
                g: 9.81, modoRigidez: "columnas", fc: 28,
                espectro: { Aa: 0.15, Av: 0.2, Fa: 1.5, Fv: 2, I: 1 },
                pisos: [{ h: 3, m: -5, ncol: 2.5, b: 0.4, hc: 0.4 }],
            };
            const errores = validarEdificio(edificio).map(e => e.ruta);
            return { ok: errores.includes("pisos.0.m") && errores.includes("pisos.0.ncol"), detalle: `campos marcados: ${errores.join(", ")}` };
        },
    },
    {
        nombre: "Formato de números: 4 cifras significativas, hasta 3 decimales o entero",
        ejecutar() {
            const casos = [[0.0234567, "0.02346"], [2.5, "2.5"], [12.34567, "12.346"], [245678.9, "245679"]];
            const ok = casos.every(([x, esperado]) => formatear(x) === esperado);
            return { ok, detalle: casos.map(([x]) => `${x} → ${formatear(x)}`).join(" ; ") };
        },
    },
];

/** Ejecuta todas las pruebas y devuelve sus resultados. */
export function ejecutarPruebas() {
    return PRUEBAS.map(prueba => {
        try {
            return { nombre: prueba.nombre, ...prueba.ejecutar() };
        } catch (error) {
            return { nombre: prueba.nombre, ok: false, detalle: `Error: ${error.message}` };
        }
    });
}
