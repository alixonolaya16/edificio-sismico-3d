/* =====================================================================
   formato.js — Cómo se muestran los números en pantalla
   ---------------------------------------------------------------------
   Regla para que las tablas sean fáciles de leer:
     |x| < 1               -> 4 cifras significativas   (0.0236)
     1 ≤ |x| < 100 000     -> hasta 3 decimales          (12.346)
     |x| ≥ 100 000         -> entero                      (245678)
   Nunca se muestran ceros de relleno a la derecha (2.500 -> 2.5).
   ===================================================================== */

export function formatear(x) {
    if (x === null || x === undefined || !Number.isFinite(x)) return "—";
    const a = Math.abs(x);
    if (a === 0) return "0";
    if (a < 1) return quitarCeros(x.toPrecision(4));
    if (a < 100000) return quitarCeros(x.toFixed(3));
    return Math.round(x).toString();
}

/** Porcentaje: 0.8734 -> "87.3 %" (1 decimal por defecto). */
export function porcentaje(fraccion, decimales = 1) {
    return Number.isFinite(fraccion) ? `${(fraccion * 100).toFixed(decimales)} %` : "—";
}

/** Quita ceros finales: "2.5000" -> "2.5", "3.000" -> "3". */
function quitarCeros(texto) {
    if (!texto.includes(".") || texto.includes("e")) return texto;
    return texto.replace(/0+$/, "").replace(/\.$/, "");
}
