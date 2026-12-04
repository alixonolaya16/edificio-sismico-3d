/* =====================================================================
   graficas.js — Gráficas 2D dibujadas a mano con <canvas>
   ---------------------------------------------------------------------
   1) Formas modales: φ de cada modo contra el nivel del piso.
   2) Espectro de diseño NSR-10 con los periodos Tn del edificio.
   No se usa ninguna librería: solo la API 2D del canvas.
   Los colores se leen de las variables CSS para respetar el modo oscuro.
   ===================================================================== */

import { aceleracionEspectral, periodosEspectro } from "./dinamica.js";
import { formatear } from "./formato.js";

/** Colores de cada modo (se repiten si hay más de 8). */
export const COLORES_MODOS = ["#e4572e", "#2e86ab", "#3aa66b", "#a259c4", "#f2a541", "#17a2a2", "#c2416b", "#6c757d"];

/**
 * Ajusta el tamaño interno del canvas a su tamaño en pantalla
 * multiplicado por devicePixelRatio, para que se vea nítido en celulares.
 * Devuelve el contexto 2D y el ancho/alto en píxeles CSS.
 */
function prepararCanvas(canvas) {
    const dpr = window.devicePixelRatio || 1;
    const ancho = canvas.clientWidth;
    const alto = canvas.clientHeight;
    canvas.width = Math.round(ancho * dpr);
    canvas.height = Math.round(alto * dpr);
    const ctx = canvas.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); // dibujamos en píxeles CSS
    ctx.clearRect(0, 0, ancho, alto);
    return { ctx, ancho, alto };
}

/** Lee una variable CSS (por ejemplo --texto) del documento. */
function colorCSS(nombre) {
    return getComputedStyle(document.documentElement).getPropertyValue(nombre).trim();
}

/** Dibuja líneas de cuadrícula y etiquetas de un eje. */
function dibujarMarco(ctx, area, opciones) {
    const { x0, y0, ancho, alto } = area;
    ctx.save();
    ctx.strokeStyle = colorCSS("--borde");
    ctx.fillStyle = colorCSS("--texto-suave");
    ctx.lineWidth = 1;
    ctx.font = "11px system-ui, sans-serif";

    // Marcas verticales (eje x)
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    for (const valor of opciones.marcasX) {
        const x = x0 + (valor - opciones.xMin) / (opciones.xMax - opciones.xMin) * ancho;
        ctx.beginPath();
        ctx.moveTo(x, y0);
        ctx.lineTo(x, y0 + alto);
        ctx.stroke();
        ctx.fillText(opciones.etiquetaX(valor), x, y0 + alto + 4);
    }

    // Marcas horizontales (eje y)
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";
    for (const valor of opciones.marcasY) {
        const y = y0 + alto - (valor - opciones.yMin) / (opciones.yMax - opciones.yMin) * alto;
        ctx.beginPath();
        ctx.moveTo(x0, y);
        ctx.lineTo(x0 + ancho, y);
        ctx.stroke();
        ctx.fillText(opciones.etiquetaY(valor), x0 - 6, y);
    }

    // Títulos de los ejes
    ctx.fillStyle = colorCSS("--texto");
    ctx.textAlign = "center";
    ctx.textBaseline = "bottom";
    ctx.fillText(opciones.tituloX, x0 + ancho / 2, y0 + alto + 32);
    ctx.save();
    ctx.translate(12, y0 + alto / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.textBaseline = "top";
    ctx.fillText(opciones.tituloY, 0, 0);
    ctx.restore();
    ctx.restore();
}

/**
 * Formas modales: eje vertical = nivel (0 = base, N = techo),
 * eje horizontal = φ (normalizada con techo = 1).
 * @param {HTMLCanvasElement} canvas
 * @param {object} modal   resultado de analisisModal
 * @param {number|"srss"} modoActivo  índice del modo resaltado
 */
export function dibujarFormasModales(canvas, modal, modoActivo) {
    const { ctx, ancho, alto } = prepararCanvas(canvas);
    const N = modal.modos[0].phi.length;
    const area = { x0: 48, y0: 12, ancho: ancho - 60, alto: alto - 52 };

    // Rango simétrico en x para que el cero quede en el centro
    const maximo = Math.max(1, ...modal.modos.flatMap(m => m.phi.map(Math.abs)));
    const xMax = Math.ceil(maximo * 2) / 2;

    dibujarMarco(ctx, area, {
        xMin: -xMax, xMax, yMin: 0, yMax: N,
        marcasX: [-xMax, -xMax / 2, 0, xMax / 2, xMax],
        marcasY: Array.from({ length: N + 1 }, (_, i) => i),
        etiquetaX: formatear,
        etiquetaY: v => (v === 0 ? "Base" : `P${v}`),
        tituloX: "φ (techo = 1)",
        tituloY: "Nivel",
    });

    // Convierte (φ, nivel) en coordenadas del canvas
    const aX = v => area.x0 + (v + xMax) / (2 * xMax) * area.ancho;
    const aY = nivel => area.y0 + area.alto - nivel / N * area.alto;

    // Primero los modos no activos (tenues) y al final el activo encima
    const orden = modal.modos.map((_, i) => i).sort((a, b) => (a === modoActivo) - (b === modoActivo));
    for (const i of orden) {
        const activo = modoActivo === "srss" || i === modoActivo;
        const puntos = [0, ...modal.modos[i].phi];      // la base no se mueve
        ctx.strokeStyle = COLORES_MODOS[i % COLORES_MODOS.length];
        ctx.fillStyle = ctx.strokeStyle;
        ctx.globalAlpha = activo ? 1 : 0.25;
        ctx.lineWidth = activo ? 2.5 : 1.5;
        ctx.beginPath();
        puntos.forEach((v, nivel) => (nivel === 0 ? ctx.moveTo(aX(v), aY(nivel)) : ctx.lineTo(aX(v), aY(nivel))));
        ctx.stroke();
        puntos.forEach((v, nivel) => {
            ctx.beginPath();
            ctx.arc(aX(v), aY(nivel), activo ? 4 : 2.5, 0, 2 * Math.PI);
            ctx.fill();
        });
    }
    ctx.globalAlpha = 1;
}

/**
 * Espectro elástico de aceleraciones NSR-10 (A.2.6) con los periodos
 * de los modos marcados como líneas verticales.
 */
export function dibujarEspectro(canvas, espectro, modos, modoActivo) {
    const { ctx, ancho, alto } = prepararCanvas(canvas);
    const area = { x0: 48, y0: 12, ancho: ancho - 60, alto: alto - 52 };
    const { T0, Tc, TL } = periodosEspectro(espectro);

    // El eje T llega al menos a 2 s, o 1.5 veces el periodo fundamental
    const tMax = Math.max(2, Math.ceil(modos[0].periodo * 1.5 * 2) / 2);
    const saMeseta = aceleracionEspectral(Tc / 2, espectro);
    const yMax = Math.ceil(saMeseta * 1.2 * 10) / 10;

    const pasoX = tMax <= 2 ? 0.5 : 1;
    dibujarMarco(ctx, area, {
        xMin: 0, xMax: tMax, yMin: 0, yMax,
        marcasX: Array.from({ length: Math.floor(tMax / pasoX) + 1 }, (_, i) => i * pasoX),
        marcasY: Array.from({ length: 5 }, (_, i) => (yMax * i) / 4),
        etiquetaX: formatear,
        etiquetaY: formatear,
        tituloX: "Periodo T (s)",
        tituloY: "Sa (g)",
    });

    const aX = T => area.x0 + T / tMax * area.ancho;
    const aY = Sa => area.y0 + area.alto - Sa / yMax * area.alto;

    // Curva del espectro (200 puntos)
    ctx.strokeStyle = colorCSS("--texto");
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let i = 0; i <= 200; i++) {
        const T = (tMax * i) / 200;
        const Sa = aceleracionEspectral(Math.max(T, 1e-6), espectro);
        i === 0 ? ctx.moveTo(aX(T), aY(Sa)) : ctx.lineTo(aX(T), aY(Sa));
    }
    ctx.stroke();

    // Rampa inicial que la NSR-10 permite para los modos 2, 3, … (T < T0)
    ctx.setLineDash([2, 3]);
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (let i = 0; i <= 20; i++) {
        const T = (T0 * i) / 20;
        const Sa = aceleracionEspectral(T, espectro, true);
        i === 0 ? ctx.moveTo(aX(T), aY(Sa)) : ctx.lineTo(aX(T), aY(Sa));
    }
    ctx.stroke();
    ctx.setLineDash([]);

    // Periodos característicos T0, Tc y TL (líneas punteadas)
    ctx.setLineDash([4, 4]);
    ctx.strokeStyle = colorCSS("--texto-suave");
    ctx.fillStyle = colorCSS("--texto-suave");
    ctx.font = "11px system-ui, sans-serif";
    ctx.textAlign = "left";
    for (const [nombre, T] of [["T0", T0], ["Tc", Tc], ["TL", TL]]) {
        if (T > tMax) continue;
        ctx.beginPath();
        ctx.moveTo(aX(T), area.y0);
        ctx.lineTo(aX(T), area.y0 + area.alto);
        ctx.stroke();
        ctx.fillText(nombre, aX(T) + 3, area.y0 + 10);
    }
    ctx.setLineDash([]);

    // Un punto por cada modo sobre la curva
    modos.forEach((modo, i) => {
        const activo = modoActivo === "srss" || i === modoActivo;
        const T = Math.min(modo.periodo, tMax);
        const Sa = aceleracionEspectral(modo.periodo, espectro, i > 0);
        ctx.fillStyle = COLORES_MODOS[i % COLORES_MODOS.length];
        ctx.globalAlpha = activo ? 1 : 0.35;
        ctx.beginPath();
        ctx.arc(aX(T), aY(Sa), activo ? 6 : 4, 0, 2 * Math.PI);
        ctx.fill();
        // Etiqueta solo del modo elegido (en SRSS, la del fundamental) para que no se encimen
        if (i === modoActivo || (modoActivo === "srss" && i === 0)) {
            ctx.fillStyle = colorCSS("--texto");
            ctx.textAlign = "left";
            ctx.fillText(`T${i + 1} = ${formatear(modo.periodo)} s`, aX(T) + 8, aY(Sa) - 8);
        }
    });
    ctx.globalAlpha = 1;
}
