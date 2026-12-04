/* =====================================================================
   almacenamiento.js — Persistencia en el navegador con localStorage
   ---------------------------------------------------------------------
   localStorage guarda TEXTO (pares clave -> valor) en este navegador.
   Por eso los objetos se convierten a JSON con JSON.stringify al
   guardar y se recuperan con JSON.parse al leer.
   Es la "capa de datos" de la aplicación (sin backend).
   ===================================================================== */

const CLAVE_HISTORIAL = "edificioSismico3D.historial";
const CLAVE_ULTIMO = "edificioSismico3D.ultimo";
const MAXIMO_REGISTROS = 50;

/** Lee un valor JSON de localStorage; si falla, devuelve `porDefecto`. */
function leer(clave, porDefecto) {
    try {
        const texto = localStorage.getItem(clave);
        return texto ? JSON.parse(texto) : porDefecto;
    } catch {
        // Modo privado, almacenamiento lleno o JSON dañado
        return porDefecto;
    }
}

/** Escribe un valor como JSON. Devuelve true si se pudo guardar. */
function escribir(clave, valor) {
    try {
        localStorage.setItem(clave, JSON.stringify(valor));
        return true;
    } catch {
        return false;
    }
}

/** Lista de edificios guardados (el más reciente primero). */
export function leerHistorial() {
    return leer(CLAVE_HISTORIAL, []);
}

/**
 * Agrega un edificio al historial junto con un resumen de resultados.
 * Devuelve el registro creado, o null si no se pudo guardar.
 */
export function guardarEnHistorial(edificio, resumen) {
    const registro = {
        id: Date.now(),                       // identificador único
        fecha: new Date().toISOString(),
        nombre: edificio.nombre,
        edificio: structuredClone(edificio),  // copia independiente
        resumen,
    };
    const lista = [registro, ...leerHistorial()].slice(0, MAXIMO_REGISTROS);
    return escribir(CLAVE_HISTORIAL, lista) ? registro : null;
}

/** Elimina un registro por su id. */
export function eliminarDelHistorial(id) {
    escribir(CLAVE_HISTORIAL, leerHistorial().filter(r => r.id !== id));
}

/** Guarda el edificio que está en pantalla, para recuperarlo al volver. */
export function guardarUltimo(edificio) {
    escribir(CLAVE_ULTIMO, edificio);
}

/** Edificio de la última sesión (o null si no hay). */
export function leerUltimo() {
    return leer(CLAVE_ULTIMO, null);
}
