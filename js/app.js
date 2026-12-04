/* =====================================================================
   app.js — Controlador de la interfaz (une todo)
   ---------------------------------------------------------------------
   Flujo:  formulario → leerFormulario() → validar → analizarEdificio()
           → mostrar tarjetas, tablas, gráficas y animación 3D
   Conceptos de JavaScript que se aplican:
     • DOM: querySelector, createElement, textContent, classList, dataset
     • Eventos: input, change, submit, click (delegación), pointermove
     • Validación con mensajes y aria-invalid
     • fetch + async/await para leer data/ejemplos.json
     • localStorage (almacenamiento.js), Blob y FileReader para JSON
   ===================================================================== */

import { analizarEdificio, validarEdificio, rigidezPorColumnas } from "./dinamica.js";
import { formatear, porcentaje } from "./formato.js";
import { Visor3D } from "./escena3d.js";
import { dibujarFormasModales, dibujarEspectro, COLORES_MODOS } from "./graficas.js";
import * as almacen from "./almacenamiento.js";

/* ------------------------- Constantes ------------------------------ */

const MAX_PISOS = 8;

const PISO_POR_DEFECTO = { h: 3, m: 30, k: 60000, ncol: 6, b: 0.4, hc: 0.4 };

// Se usa si no hay última sesión y tampoco se pudo leer ejemplos.json
const EDIFICIO_POR_DEFECTO = {
    nombre: "Edificio de 3 pisos",
    g: 9.81,
    frente: 8,
    fondo: 6,
    modoRigidez: "columnas",
    fc: 28,
    espectro: { Aa: 0.15, Av: 0.2, Fa: 1.5, Fv: 2.0, I: 1.0 },
    pisos: [
        { h: 3.2, m: 32, k: 116578, ncol: 6, b: 0.4, hc: 0.4 },
        { h: 3.0, m: 30, k: 141483, ncol: 6, b: 0.4, hc: 0.4 },
        { h: 3.0, m: 24, k: 82935, ncol: 6, b: 0.35, hc: 0.35 },
    ],
};

/* ------------------------- Referencias al DOM ---------------------- */

const $ = selector => document.querySelector(selector);

const formulario = $("#formulario");
const cuerpoPisos = $("#cuerpoPisos");
const listaErrores = $("#errores");
const textoEstado = $("#estado");
const selectorEjemplos = $("#ejemplos");
const botonesModos = $("#botonesModos");
const rangoAmplificacion = $("#amplificacion");
const rangoVelocidad = $("#velocidad");
const botonPausa = $("#botonPausa");
const tooltip = $("#tooltip");
const buscador = $("#buscador");
const listaHistorial = $("#listaHistorial");

/* ------------------------- Estado de la app ------------------------ */

const estado = {
    edificio: null,       // datos leídos del formulario
    resultados: null,     // salida de analizarEdificio
    vista: 0,             // índice del modo animado, o "srss"
    ejemplos: [],         // lista leída de data/ejemplos.json
    firmaGeometria: "",   // para saber si hay que reconstruir el 3D
};

// El visor 3D se crea una sola vez
const visor = new Visor3D($("#lienzo3d"));

/* =================================================================
   1. Formulario: escribir y leer datos
   ================================================================= */

/** Completa los datos que falten con los valores por defecto. */
function normalizar(edificio) {
    return {
        ...EDIFICIO_POR_DEFECTO,
        ...edificio,
        espectro: { ...EDIFICIO_POR_DEFECTO.espectro, ...edificio.espectro },
        pisos: (edificio.pisos ?? EDIFICIO_POR_DEFECTO.pisos)
            .slice(0, MAX_PISOS)
            .map(p => ({ ...PISO_POR_DEFECTO, ...p })),
    };
}

/** Crea un <input type="number"> para una celda de la tabla de pisos. */
function crearEntrada(indice, campo, valor, etiqueta, paso = "any") {
    const entrada = document.createElement("input");
    entrada.type = "number";
    entrada.step = paso;
    entrada.min = "0";
    entrada.inputMode = "decimal";
    entrada.value = valor;
    entrada.dataset.campo = campo;
    entrada.dataset.ruta = `pisos.${indice}.${campo}`;
    entrada.setAttribute("aria-label", `${etiqueta} del piso ${indice + 1}`);
    return entrada;
}

/** Dibuja una fila por piso. Se muestran de arriba (techo) hacia abajo. */
function construirFilasPisos(pisos) {
    cuerpoPisos.replaceChildren();
    for (let i = pisos.length - 1; i >= 0; i--) {
        const p = pisos[i];
        const fila = document.createElement("tr");
        fila.dataset.indice = i;

        const encabezado = document.createElement("th");
        encabezado.scope = "row";
        encabezado.textContent = i + 1;
        fila.append(encabezado);

        // [campo, etiqueta, clase CSS (qué modo la muestra), paso]
        const columnas = [
            ["h", "Altura", "", "0.1"],
            ["m", "Masa", "", "any"],
            ["k", "Rigidez", "solo-directa", "any"],
            ["ncol", "Número de columnas", "solo-columnas", "1"],
            ["b", "Lado b de la columna", "solo-columnas", "0.05"],
            ["hc", "Lado hc de la columna", "solo-columnas", "0.05"],
        ];
        for (const [campo, etiqueta, clase, paso] of columnas) {
            const celda = document.createElement("td");
            if (clase) celda.className = clase;
            celda.append(crearEntrada(i, campo, p[campo], etiqueta, paso));
            fila.append(celda);
        }

        // Rigidez calculada (solo lectura) en el modo "columnas"
        const celdaK = document.createElement("td");
        celdaK.className = "solo-columnas k-calculada";
        celdaK.append(document.createElement("output"));
        fila.append(celdaK);

        cuerpoPisos.append(fila);
    }
}

/** Pone los datos de un edificio en el formulario. */
function escribirFormulario(edificio) {
    const campos = formulario.elements;
    campos.nombre.value = edificio.nombre;
    campos.nPisos.value = edificio.pisos.length;
    campos.modoRigidez.value = edificio.modoRigidez;
    campos.fc.value = String(edificio.fc);
    campos.g.value = edificio.g;
    campos.frente.value = edificio.frente;
    campos.fondo.value = edificio.fondo;
    for (const clave of ["Aa", "Av", "Fa", "Fv"]) campos[clave].value = edificio.espectro[clave];
    campos.I.value = String(edificio.espectro.I);
    formulario.dataset.modo = edificio.modoRigidez;
    construirFilasPisos(edificio.pisos);
}

/** Convierte el texto de un input en número (vacío → NaN). */
function aNumero(texto) {
    return texto.trim() === "" ? NaN : Number(texto);
}

/** Lee el formulario y arma el objeto "edificio". */
function leerFormulario() {
    const datos = new FormData(formulario);   // lee todos los campos con name
    const numero = nombre => aNumero(String(datos.get(nombre) ?? ""));

    const pisos = [];
    for (const fila of cuerpoPisos.rows) {
        const i = Number(fila.dataset.indice);
        const piso = {};
        for (const entrada of fila.querySelectorAll("input")) piso[entrada.dataset.campo] = aNumero(entrada.value);
        pisos[i] = piso;
    }

    return {
        nombre: String(datos.get("nombre")).trim() || "Edificio sin nombre",
        g: numero("g"),
        frente: numero("frente"),
        fondo: numero("fondo"),
        modoRigidez: datos.get("modoRigidez"),
        fc: numero("fc"),
        espectro: { Aa: numero("Aa"), Av: numero("Av"), Fa: numero("Fa"), Fv: numero("Fv"), I: numero("I") },
        pisos,
    };
}

/** Cambia la cantidad de filas conservando lo ya escrito. */
function cambiarNumeroPisos() {
    const n = Number(formulario.elements.nPisos.value);
    if (!Number.isInteger(n) || n < 1 || n > MAX_PISOS) return; // la validación lo marcará
    const pisos = leerFormulario().pisos;
    while (pisos.length < n) pisos.push({ ...(pisos.at(-1) ?? PISO_POR_DEFECTO) }); // copia el último
    construirFilasPisos(pisos.slice(0, n));
}

/* =================================================================
   2. Validación
   ================================================================= */

/** Reglas propias de la interfaz (las de cálculo están en dinamica.js). */
function validarInterfaz(edificio) {
    const errores = [];
    const n = Number(formulario.elements.nPisos.value);
    if (!Number.isInteger(n) || n < 1 || n > MAX_PISOS)
        errores.push({ ruta: "nPisos", mensaje: `El número de pisos debe ser un entero entre 1 y ${MAX_PISOS}.` });
    for (const [clave, nombre] of [["frente", "El frente"], ["fondo", "El fondo"]])
        if (!(edificio[clave] > 0)) errores.push({ ruta: clave, mensaje: `${nombre} en planta debe ser mayor que cero.` });
    return errores;
}

/** Marca en rojo los campos con error y lista los mensajes. */
function mostrarErrores(errores) {
    formulario.querySelectorAll("[aria-invalid]").forEach(e => e.removeAttribute("aria-invalid"));
    listaErrores.replaceChildren();
    for (const error of errores) {
        formulario.querySelector(`[data-ruta="${error.ruta}"]`)?.setAttribute("aria-invalid", "true");
        const item = document.createElement("li");
        item.textContent = error.mensaje;
        listaErrores.append(item);
    }
}

/* =================================================================
   3. Cálculo y presentación de resultados
   ================================================================= */

/** Lee, valida y, si todo está bien, calcula y muestra. */
function recalcular() {
    const edificio = leerFormulario();
    formulario.dataset.modo = edificio.modoRigidez;

    const errores = [...validarInterfaz(edificio), ...validarEdificio(edificio)];
    mostrarErrores(errores);
    if (errores.length) {
        avisar("Corrige los campos marcados para ver los resultados.", "error");
        return;
    }

    const resultados = analizarEdificio(edificio);
    estado.edificio = edificio;
    estado.resultados = resultados;
    if (estado.vista !== "srss" && estado.vista >= edificio.pisos.length) estado.vista = 0;

    mostrarRigidecesCalculadas(resultados.rigideces);
    mostrarTarjetas(edificio, resultados);
    mostrarTablaModal(resultados);
    mostrarTablaRespuesta(edificio, resultados);
    mostrarMatrices(resultados);
    crearBotonesModos(resultados.modal.modos);

    // El modelo 3D solo se reconstruye si cambió la geometría
    const firma = JSON.stringify([edificio.frente, edificio.fondo, edificio.pisos.map(p => [p.h, p.ncol, p.b, p.hc])]);
    if (firma !== estado.firmaGeometria) {
        visor.construir(edificio);
        estado.firmaGeometria = firma;
    }
    actualizarVista();

    almacen.guardarUltimo(edificio);   // se recupera al volver a abrir la página
    avisar("");
}

/** Escribe la k calculada con columnas junto a cada fila. */
function mostrarRigidecesCalculadas(rigideces) {
    for (const fila of cuerpoPisos.rows) {
        fila.querySelector(".k-calculada output").textContent = formatear(rigideces[Number(fila.dataset.indice)]);
    }
}

/** Crea una tarjeta de resumen. */
function tarjeta(titulo, valor, detalle, clase = "") {
    const articulo = document.createElement("article");
    articulo.className = `tarjeta ${clase}`;
    const h = document.createElement("h3");
    h.textContent = titulo;
    const p = document.createElement("p");
    p.className = "valor";
    p.textContent = valor;
    const d = document.createElement("p");
    d.className = "detalle";
    d.textContent = detalle;
    articulo.append(h, p, d);
    return articulo;
}

function mostrarTarjetas(edificio, { modal, espectral }) {
    const modo1 = modal.modos[0];
    const peso = modal.masaTotal * edificio.g;   // W = m·g (kN)
    const pisoCritico = espectral.derivaRelativa.indexOf(espectral.derivaMaxima) + 1;
    const modos90 = modal.modos.findIndex(m => m.participacionAcumulada >= 0.9) + 1;

    $("#tarjetas").replaceChildren(
        tarjeta("Periodo fundamental", `${formatear(modo1.periodo)} s`, `f = ${formatear(modo1.frecuencia)} Hz · ω = ${formatear(modo1.omega)} rad/s`),
        tarjeta("Cortante basal", `${formatear(espectral.cortanteBasal)} kN`, `${porcentaje(espectral.cortanteBasal / peso)} del peso W = ${formatear(peso)} kN`),
        tarjeta("Desplazamiento del techo", `${formatear(espectral.u.at(-1) * 1000)} mm`, "Combinación SRSS de todos los modos"),
        tarjeta("Deriva máxima", porcentaje(espectral.derivaMaxima, 2),
            `Piso ${pisoCritico} · límite ${porcentaje(espectral.limiteDeriva)} · ${espectral.cumple ? "CUMPLE" : "NO CUMPLE"}`,
            espectral.cumple ? "tarjeta-bien" : "tarjeta-mal"),
        tarjeta("Modos para el 90 % de la masa", String(modos90), `El modo 1 moviliza ${porcentaje(modo1.participacion)} de la masa`),
    );
}

/** Crea una fila <tr> a partir de una lista de textos. */
function filaTabla(celdas) {
    const fila = document.createElement("tr");
    celdas.forEach((texto, i) => {
        const celda = document.createElement(i === 0 ? "th" : "td");
        if (i === 0) celda.scope = "row";
        celda.textContent = texto;
        fila.append(celda);
    });
    return fila;
}

function mostrarTablaModal({ modal, espectral }) {
    const cuerpo = $("#tablaModal tbody");
    cuerpo.replaceChildren(...modal.modos.map((m, i) => {
        const fila = filaTabla([m.numero, formatear(m.omega), formatear(m.periodo), formatear(m.frecuencia),
            formatear(m.gamma), formatear(m.masaEfectiva), porcentaje(m.participacion),
            porcentaje(m.participacionAcumulada), formatear(espectral.porModo[i].Sa)]);
        fila.firstChild.style.setProperty("--color-modo", COLORES_MODOS[i % COLORES_MODOS.length]);
        fila.firstChild.classList.add("punto-modo");
        return fila;
    }));
}

function mostrarTablaRespuesta(edificio, { rigideces, espectral }) {
    const cuerpo = $("#tablaRespuesta tbody");
    const filas = [];
    for (let i = edificio.pisos.length - 1; i >= 0; i--) {
        const cumple = espectral.derivaRelativa[i] <= espectral.limiteDeriva;
        const fila = filaTabla([i + 1, formatear(rigideces[i]), formatear(espectral.u[i] * 1000),
            formatear(espectral.deriva[i] * 1000), porcentaje(espectral.derivaRelativa[i], 2),
            formatear(espectral.V[i]), cumple ? "Cumple" : "No cumple"]);
        fila.dataset.piso = i;
        fila.lastChild.className = cumple ? "etiqueta-bien" : "etiqueta-mal";
        filas.push(fila);
    }
    cuerpo.replaceChildren(...filas);
}

/** Dibuja una matriz como tabla pequeña. */
function tablaMatriz(titulo, matriz, encabezados) {
    const figura = document.createElement("figure");
    const leyenda = document.createElement("figcaption");
    leyenda.textContent = titulo;
    const contenedor = document.createElement("div");
    contenedor.className = "tabla-desplazable";
    const tabla = document.createElement("table");
    tabla.className = "tabla tabla-numeros tabla-matriz";
    const cabecera = document.createElement("thead");
    cabecera.append(filaTabla(["", ...encabezados]));
    const cuerpo = document.createElement("tbody");
    matriz.forEach((fila, i) => cuerpo.append(filaTabla([`P${i + 1}`, ...fila.map(formatear)])));
    tabla.append(cabecera, cuerpo);
    contenedor.append(tabla);
    figura.append(leyenda, contenedor);
    return figura;
}

function mostrarMatrices({ modal }) {
    const n = modal.M.length;
    const pisos = Array.from({ length: n }, (_, i) => `P${i + 1}`);
    // Φ: cada columna es un modo
    const phi = Array.from({ length: n }, (_, i) => modal.modos.map(m => m.phi[i]));
    $("#matrices").replaceChildren(
        tablaMatriz("[M] Matriz de masa (t)", modal.M, pisos),
        tablaMatriz("[K] Matriz de rigidez (kN/m)", modal.K, pisos),
        tablaMatriz("[Φ] Formas modales (columnas = modos)", phi, modal.modos.map(m => `Modo ${m.numero}`)),
    );
}

/* =================================================================
   4. Visor 3D: modos, amplificación y velocidad
   ================================================================= */

function crearBotonesModos(modos) {
    const opciones = [...modos.map((m, i) => [i, `Modo ${m.numero}`, `T = ${formatear(m.periodo)} s`]), ["srss", "Envolvente", "SRSS"]];
    botonesModos.replaceChildren(...opciones.map(([valor, texto, detalle], i) => {
        const boton = document.createElement("button");
        boton.type = "button";
        boton.className = "boton-modo";
        boton.dataset.vista = valor;
        // La envolvente usa el color del texto; cada modo, el suyo
        boton.style.setProperty("--color-modo", valor === "srss" ? "var(--texto-suave)" : COLORES_MODOS[i % COLORES_MODOS.length]);
        const fuerte = document.createElement("strong");
        fuerte.textContent = texto;
        const pequeno = document.createElement("small");
        pequeno.textContent = detalle;
        boton.append(fuerte, pequeno);
        return boton;
    }));
}

/** Aplica al visor la vista elegida (un modo o la envolvente). */
function actualizarVista() {
    const { edificio, resultados } = estado;
    if (!resultados) return;
    const { modal, espectral } = resultados;
    const velocidad = Number(rangoVelocidad.value);

    // Botón activo
    for (const boton of botonesModos.children) {
        boton.setAttribute("aria-pressed", String(boton.dataset.vista === String(estado.vista)));
    }

    // Amplificación automática: el techo se mueve ~6 % de la altura total
    const alturaTotal = edificio.pisos.reduce((s, p) => s + p.h, 0);
    const uMaximo = Math.max(...espectral.u);
    const automatica = (0.06 * alturaTotal) / uMaximo;
    const amplificacion = automatica * 2 ** ((Number(rangoAmplificacion.value) - 50) / 25); // ¼× a 4×
    visor.fijarAmplificacion(amplificacion);
    $("#valorAmplificacion").textContent = `×${Math.round(amplificacion)}`;
    $("#valorVelocidad").textContent = `${velocidad}×`;

    const nota = $("#notaVista");
    if (estado.vista === "srss") {
        visor.mostrarDeformada(espectral.u, 2 / velocidad, espectral.deriva);
        nota.textContent = "Envolvente SRSS: combina el máximo de cada modo, √(Σ uₙ²). Esos máximos no ocurren al mismo tiempo, por eso es una envolvente de diseño y no una foto del movimiento.";
    } else {
        const n = estado.vista;
        const modo = modal.modos[n];
        // Periodo en pantalla proporcional al real: los modos altos vibran más rápido
        visor.mostrarDeformada(espectral.porModo[n].u, (2 * modo.periodo / modal.modos[0].periodo) / velocidad);
        nota.textContent = `Modo ${modo.numero}: T = ${formatear(modo.periodo)} s, moviliza ${porcentaje(modo.participacion)} de la masa. `
            + (n === 0
                ? "Todos los pisos se mueven hacia el mismo lado."
                : `La forma cambia de sentido ${n === 1 ? "una vez" : `${n} veces`} a lo alto del edificio: unos pisos van en sentido contrario a otros.`);
    }

    dibujarGraficas();
}

function dibujarGraficas() {
    const { edificio, resultados } = estado;
    if (!resultados) return;
    dibujarFormasModales($("#graficaModos"), resultados.modal, estado.vista);
    dibujarEspectro($("#graficaEspectro"), edificio.espectro, resultados.modal.modos, estado.vista);
}

/** Tooltip con los datos del piso que señala el puntero (Raycaster). */
visor.alPasarSobrePiso = (indice, evento) => {
    document.querySelectorAll("#tablaRespuesta tr.resaltada").forEach(f => f.classList.remove("resaltada"));
    if (indice === null || !estado.resultados) {
        tooltip.hidden = true;
        return;
    }
    const { espectral, rigideces } = estado.resultados;
    const enModo = estado.vista !== "srss";
    const u = enModo ? espectral.porModo[estado.vista].u[indice] : espectral.u[indice];
    const deriva = enModo ? espectral.porModo[estado.vista].deriva[indice] : espectral.deriva[indice];

    tooltip.replaceChildren();
    const titulo = document.createElement("strong");
    titulo.textContent = `Piso ${indice + 1}${enModo ? ` · modo ${estado.vista + 1}` : " · SRSS"}`;
    tooltip.append(titulo);
    for (const linea of [
        `u = ${formatear(u * 1000)} mm`,
        `Deriva = ${porcentaje(Math.abs(deriva) / estado.edificio.pisos[indice].h, 2)}`,
        `V = ${formatear(espectral.V[indice])} kN (SRSS)`,
        `k = ${formatear(rigideces[indice])} kN/m`,
    ]) {
        const span = document.createElement("span");
        span.textContent = linea;
        tooltip.append(span);
    }

    // Posición junto al puntero, dentro del visor
    const caja = $("#lienzo3d").getBoundingClientRect();
    tooltip.style.left = `${Math.min(evento.clientX - caja.left + 14, caja.width - 190)}px`;
    tooltip.style.top = `${Math.max(evento.clientY - caja.top - 10, 8)}px`;
    tooltip.hidden = false;
    document.querySelector(`#tablaRespuesta tr[data-piso="${indice}"]`)?.classList.add("resaltada");
};

/* =================================================================
   5. Historial (localStorage), exportar e importar JSON
   ================================================================= */

function resumenActual() {
    const { modal, espectral } = estado.resultados;
    return {
        pisos: estado.edificio.pisos.length,
        T1: modal.modos[0].periodo,
        Vb: espectral.cortanteBasal,
        deriva: espectral.derivaMaxima,
        cumple: espectral.cumple,
    };
}

function mostrarHistorial() {
    const filtro = buscador.value.trim().toLowerCase();
    const registros = almacen.leerHistorial().filter(r => r.nombre.toLowerCase().includes(filtro));
    listaHistorial.replaceChildren();

    if (!registros.length) {
        const vacio = document.createElement("li");
        vacio.className = "vacio";
        vacio.textContent = filtro ? "Ningún edificio coincide con la búsqueda." : "Aún no hay edificios guardados. Usa «Guardar en historial».";
        listaHistorial.append(vacio);
        return;
    }

    for (const registro of registros) {
        const item = document.createElement("li");
        const info = document.createElement("div");
        const nombre = document.createElement("strong");
        nombre.textContent = registro.nombre;
        const fecha = document.createElement("small");
        fecha.textContent = new Date(registro.fecha).toLocaleString("es-CO", { dateStyle: "medium", timeStyle: "short" });
        const r = registro.resumen;
        const datos = document.createElement("span");
        datos.className = "resumen";
        datos.textContent = `${r.pisos} pisos · T1 = ${formatear(r.T1)} s · Vb = ${formatear(r.Vb)} kN · deriva ${porcentaje(r.deriva, 2)}`;
        const marca = document.createElement("span");
        marca.className = r.cumple ? "etiqueta-bien" : "etiqueta-mal";
        marca.textContent = r.cumple ? "Cumple" : "No cumple";
        info.append(nombre, fecha, datos, marca);

        const acciones = document.createElement("div");
        acciones.className = "acciones-item";
        for (const [accion, texto] of [["cargar", "Cargar"], ["eliminar", "Eliminar"]]) {
            const boton = document.createElement("button");
            boton.type = "button";
            boton.className = `boton boton-pequeno ${accion === "eliminar" ? "boton-peligro" : ""}`;
            boton.dataset.accion = accion;
            boton.dataset.id = registro.id;
            boton.textContent = texto;
            acciones.append(boton);
        }
        item.append(info, acciones);
        listaHistorial.append(item);
    }
}

/** Descarga el edificio actual como archivo .json (Blob). */
function exportarJSON() {
    if (!estado.resultados) return;
    const contenido = JSON.stringify({ edificio: estado.edificio, resumen: resumenActual() }, null, 2);
    const blob = new Blob([contenido], { type: "application/json" });
    const enlace = document.createElement("a");
    enlace.href = URL.createObjectURL(blob);
    enlace.download = `${estado.edificio.nombre.replace(/[^\wáéíóúñ-]+/gi, "_")}.json`;
    enlace.click();
    URL.revokeObjectURL(enlace.href);
}

/** Lee un .json elegido por el usuario y lo carga en el formulario. */
async function importarJSON(archivo) {
    try {
        const datos = JSON.parse(await archivo.text());
        const edificio = datos.edificio ?? datos;
        if (!Array.isArray(edificio.pisos) || !edificio.pisos.length) throw new Error("no tiene la lista de pisos");
        cargarEdificio(edificio);
        avisar(`Se abrió «${archivo.name}».`, "bien");
    } catch (error) {
        avisar(`No se pudo abrir el archivo: ${error.message}.`, "error");
    }
}

/* =================================================================
   6. Ejemplos con fetch (async/await)
   ================================================================= */

async function cargarEjemplos() {
    try {
        const respuesta = await fetch("data/ejemplos.json");
        if (!respuesta.ok) throw new Error(`HTTP ${respuesta.status}`);
        estado.ejemplos = await respuesta.json();

        selectorEjemplos.replaceChildren(new Option("— Elige un ejemplo —", ""));
        estado.ejemplos.forEach((ejemplo, i) => selectorEjemplos.append(new Option(ejemplo.nombre, i)));
    } catch (error) {
        selectorEjemplos.replaceChildren(new Option("Ejemplos no disponibles", ""));
        avisar(`No se pudieron leer los ejemplos (${error.message}).`, "error");
    }
}

/* =================================================================
   7. Utilidades y eventos
   ================================================================= */

function cargarEdificio(edificio) {
    escribirFormulario(normalizar(edificio));
    recalcular();
}

/** Mensaje corto debajo del formulario. */
function avisar(texto, tipo = "") {
    textoEstado.textContent = texto;
    textoEstado.dataset.tipo = tipo;
}

/** Espera a que el usuario deje de escribir para recalcular. */
function conRetraso(funcion, ms) {
    let temporizador;
    return (...argumentos) => {
        clearTimeout(temporizador);
        temporizador = setTimeout(() => funcion(...argumentos), ms);
    };
}
const recalcularConRetraso = conRetraso(recalcular, 250);

// Cualquier cambio en el formulario → recalcular
formulario.addEventListener("input", evento => {
    if (evento.target.name === "nPisos") cambiarNumeroPisos();
    if (evento.target.id === "ejemplos" || evento.target.id === "archivoImportar") return;
    recalcularConRetraso();
});

// Los <select> disparan "change"
formulario.addEventListener("change", evento => {
    if (evento.target.name === "modoRigidez") formulario.dataset.modo = evento.target.value;
});

selectorEjemplos.addEventListener("change", () => {
    const ejemplo = estado.ejemplos[selectorEjemplos.value];
    if (!ejemplo) return;
    cargarEdificio(ejemplo);
    avisar(`Ejemplo cargado: ${ejemplo.descripcion}`, "bien");
    selectorEjemplos.value = "";
});

// Guardar en historial (submit del formulario)
formulario.addEventListener("submit", evento => {
    evento.preventDefault();   // evita que la página se recargue
    recalcular();
    if (!estado.resultados || listaErrores.children.length) return;
    const registro = almacen.guardarEnHistorial(estado.edificio, resumenActual());
    avisar(registro ? `«${registro.nombre}» se guardó en el historial.` : "El navegador no permitió guardar (¿modo privado?).", registro ? "bien" : "error");
    mostrarHistorial();
});

$("#botonExportar").addEventListener("click", exportarJSON);

$("#archivoImportar").addEventListener("change", evento => {
    const archivo = evento.target.files[0];
    if (archivo) importarJSON(archivo);
    evento.target.value = "";   // permite volver a elegir el mismo archivo
});

// Delegación de eventos: un solo listener para todos los botones de la lista
listaHistorial.addEventListener("click", evento => {
    const boton = evento.target.closest("button[data-accion]");
    if (!boton) return;
    const id = Number(boton.dataset.id);
    const registro = almacen.leerHistorial().find(r => r.id === id);
    if (!registro) return;

    if (boton.dataset.accion === "cargar") {
        cargarEdificio(registro.edificio);
        avisar(`Se cargó «${registro.nombre}».`, "bien");
        $("#datos").scrollIntoView({ behavior: "smooth" });
    } else if (confirm(`¿Eliminar «${registro.nombre}» del historial?`)) {
        almacen.eliminarDelHistorial(id);
        mostrarHistorial();
    }
});

buscador.addEventListener("input", mostrarHistorial);

botonesModos.addEventListener("click", evento => {
    const boton = evento.target.closest("button[data-vista]");
    if (!boton) return;
    estado.vista = boton.dataset.vista === "srss" ? "srss" : Number(boton.dataset.vista);
    actualizarVista();
});

rangoAmplificacion.addEventListener("input", actualizarVista);
rangoVelocidad.addEventListener("input", actualizarVista);

botonPausa.addEventListener("click", () => {
    const pausado = botonPausa.getAttribute("aria-pressed") !== "true";
    visor.pausar(pausado);
    botonPausa.setAttribute("aria-pressed", String(pausado));
    botonPausa.textContent = pausado ? "Continuar" : "Pausar";
});

// Redibujar las gráficas cuando cambie su tamaño (girar el celular, etc.)
new ResizeObserver(conRetraso(dibujarGraficas, 100)).observe($(".graficas"));

// Redibujar si el sistema cambia entre modo claro y oscuro
matchMedia("(prefers-color-scheme: dark)").addEventListener("change", dibujarGraficas);

/* =================================================================
   8. Arranque
   ================================================================= */

$("#avisoServidor").remove();          // los módulos cargaron bien
cargarEdificio(almacen.leerUltimo() ?? EDIFICIO_POR_DEFECTO);
mostrarHistorial();
cargarEjemplos();
