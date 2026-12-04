/* =====================================================================
   realidad-aumentada.js — Ver el edificio sobre el piso real (WebXR)
   ---------------------------------------------------------------------
   No usa librerías nuevas: WebXR viene en el navegador y three.js ya
   sabe dibujar en una sesión de realidad aumentada (renderer.xr).
     1. Se lee el último edificio guardado en localStorage.
     2. Se calcula igual que en index.html y se construye el Visor3D.
     3. Al pulsar el botón se pide una sesión "immersive-ar" con
        "hit-test": el celular detecta el piso o una mesa.
     4. Un anillo (retícula) muestra dónde quedaría el edificio;
        al tocar la pantalla se coloca allí como una maqueta.
   Requisitos: HTTPS (GitHub Pages lo da) y Chrome en Android con ARCore.
   ===================================================================== */

import * as THREE from "three";
import { analizarEdificio, validarEdificio } from "./dinamica.js";
import { formatear, porcentaje } from "./formato.js";
import { Visor3D } from "./escena3d.js";
import { leerUltimo } from "./almacenamiento.js";

const $ = selector => document.querySelector(selector);

const botonRA = $("#botonRA");
const mensaje = $("#mensajeRA");
const capa = $("#capaRA");            // textos que se ven encima de la cámara
const textoCapa = $("#textoCapa");
const selectorVista = $("#vistaRA");
const selectorEscala = $("#escalaRA");

$("#avisoServidor").remove();         // los módulos cargaron bien

/* ---------- 1. Edificio y cálculo ---------- */

/** Último edificio de index.html; si no hay, el primer ejemplo del JSON. */
async function obtenerEdificio() {
    const ultimo = leerUltimo();
    if (ultimo && !validarEdificio(ultimo).length) return ultimo;
    const respuesta = await fetch("data/ejemplos.json");
    const ejemplos = await respuesta.json();
    return ejemplos[0];
}

const edificio = await obtenerEdificio();   // await de nivel superior (módulos)

const { modal, espectral } = analizarEdificio(edificio);
$("#nombreEdificio").textContent = edificio.nombre;
$("#resumenEdificio").textContent =
    `${edificio.pisos.length} pisos · T1 = ${formatear(modal.modos[0].periodo)} s · deriva máx. ${porcentaje(espectral.derivaMaxima, 2)} · ${espectral.cumple ? "cumple" : "no cumple"}`;

// Opciones: cada modo + la envolvente SRSS
modal.modos.forEach((modo, i) => selectorVista.append(new Option(`Modo ${modo.numero} (T = ${formatear(modo.periodo)} s)`, i)));
selectorVista.append(new Option("Envolvente SRSS", "srss"));

const visor = new Visor3D($("#lienzoRA"));
visor.construir(edificio);

/** Aplica el modo elegido y la amplificación automática. */
function aplicarVista() {
    const vista = selectorVista.value;
    const altura = edificio.pisos.reduce((s, p) => s + p.h, 0);
    visor.fijarAmplificacion((0.06 * altura) / Math.max(...espectral.u));
    if (vista === "srss") {
        visor.mostrarDeformada(espectral.u, 2, espectral.deriva);
    } else {
        const n = Number(vista);
        visor.mostrarDeformada(espectral.porModo[n].u, 2 * modal.modos[n].periodo / modal.modos[0].periodo);
    }
}
selectorVista.addEventListener("change", aplicarVista);
aplicarVista();

/* ---------- 2. ¿El celular soporta realidad aumentada? ---------- */

async function revisarSoporte() {
    if (!window.isSecureContext) {
        mensaje.textContent = "La realidad aumentada necesita HTTPS. Ábrela desde GitHub Pages (o con localhost en el mismo equipo).";
        return false;
    }
    if (!navigator.xr || !(await navigator.xr.isSessionSupported("immersive-ar"))) {
        mensaje.textContent = "Este navegador no permite realidad aumentada con WebXR. Usa Chrome en un celular Android con ARCore (Servicios de Google Play para RA). En iPhone, Safari todavía no lo soporta: ahí solo se ve el modelo 3D.";
        return false;
    }
    mensaje.textContent = "Tu celular es compatible. Pulsa el botón, apunta la cámara al piso o a una mesa y mueve el celular despacio.";
    return true;
}

botonRA.disabled = !(await revisarSoporte());

/* ---------- 3. Sesión de realidad aumentada ---------- */

// Retícula: anillo plano que sigue la superficie detectada
const reticula = new THREE.Mesh(
    new THREE.RingGeometry(0.08, 0.11, 32).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: 0xffffff }),
);
reticula.matrixAutoUpdate = false;   // su matriz la da WebXR
reticula.visible = false;
visor.escena.add(reticula);

let fuenteHitTest = null;   // de dónde salen los resultados de hit-test
let escala = 1;             // factor de tamaño de la maqueta

/** Escala inicial: la altura elegida dividida entre la altura real del edificio. */
function escalaInicial() {
    if (selectorEscala.value === "real") return 1;
    const alturaReal = edificio.pisos.reduce((s, p) => s + p.h, 0);
    return Number(selectorEscala.value) / alturaReal;
}

/** Aplica la escala al grupo del edificio y la muestra como 1:N. */
function aplicarEscala(nueva) {
    escala = Math.min(Math.max(nueva, 0.005), 1);   // entre 1:200 y 1:1
    visor.edificio.scale.setScalar(escala);
    textoCapa.textContent = `Escala 1:${Math.round(1 / escala)}. Toca la pantalla para moverlo; usa − y + para cambiar el tamaño.`;
}

async function iniciarRA() {
    const sesion = await navigator.xr.requestSession("immersive-ar", {
        requiredFeatures: ["hit-test"],
        optionalFeatures: ["dom-overlay"],
        domOverlay: { root: capa },
    });

    // El edificio se ve como maqueta: se escala todo el grupo
    escala = escalaInicial();
    visor.edificio.scale.setScalar(escala);
    visor.edificio.visible = false;    // aparece al tocar la pantalla
    visor.suelo.visible = false;       // la cuadrícula no hace falta
    capa.hidden = false;
    textoCapa.textContent = "Mueve el celular despacio hasta ver el anillo blanco en el piso.";

    visor.renderizador.xr.setReferenceSpaceType("local");
    await visor.renderizador.xr.setSession(sesion);

    // Rayo desde el centro de la pantalla ("viewer") contra el mundo real
    const espacioVisor = await sesion.requestReferenceSpace("viewer");
    fuenteHitTest = await sesion.requestHitTestSource({ space: espacioVisor });

    // "select" = el usuario tocó la pantalla
    sesion.addEventListener("select", () => {
        if (!reticula.visible) return;
        visor.edificio.position.setFromMatrixPosition(reticula.matrix);
        visor.edificio.visible = true;
        aplicarEscala(escala);   // también actualiza el texto de la capa
    });

    sesion.addEventListener("end", () => {
        fuenteHitTest = null;
        reticula.visible = false;
        visor.edificio.position.set(0, 0, 0);
        visor.edificio.scale.setScalar(1);
        visor.edificio.visible = true;
        visor.suelo.visible = true;
        capa.hidden = true;
    });
}

// En cada cuadro de la sesión se actualiza la retícula
visor.alDibujar = frame => {
    if (!frame || !fuenteHitTest) return;
    const resultados = frame.getHitTestResults(fuenteHitTest);
    if (resultados.length) {
        const pose = resultados[0].getPose(visor.renderizador.xr.getReferenceSpace());
        reticula.visible = true;
        reticula.matrix.fromArray(pose.transform.matrix);
    } else {
        reticula.visible = false;
    }
};

botonRA.addEventListener("click", () => {
    iniciarRA().catch(error => {
        mensaje.textContent = `No se pudo iniciar la realidad aumentada: ${error.message}`;
    });
});

// Los botones están encima de la cámara: que su toque no mueva el edificio
for (const boton of document.querySelectorAll(".botones-ra button")) {
    boton.addEventListener("beforexrselect", evento => evento.preventDefault());
}
$("#botonSalirRA").addEventListener("click", () => visor.renderizador.xr.getSession()?.end());
$("#botonMasRA").addEventListener("click", () => aplicarEscala(escala * 1.5));
$("#botonMenosRA").addEventListener("click", () => aplicarEscala(escala / 1.5));
