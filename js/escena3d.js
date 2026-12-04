/* =====================================================================
   escena3d.js — Visor 3D del edificio con three.js
   ---------------------------------------------------------------------
   Conceptos del taller de three.js que se aplican aquí:
     • Scene + PerspectiveCamera + WebGLRenderer + setAnimationLoop
     • Mesh = Geometry + Material, luces, OrbitControls
     • Grafo de escena: cada piso es un Group (losa) que se desplaza
     • Deformación vértice a vértice de las columnas (BufferGeometry)
     • Colores por vértice con Color.lerpColors (azul → rojo)
     • Raycaster para saber sobre qué losa está el puntero
     • ArrowHelper para indicar la dirección del sismo
   ===================================================================== */

import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";

const ESPESOR_LOSA = 0.15;           // m
const COLOR_FRIO = new THREE.Color("#2e86ab");   // deriva baja
const COLOR_CALIENTE = new THREE.Color("#e4572e"); // deriva en el límite

export class Visor3D {
    /**
     * @param {HTMLElement} contenedor  elemento donde se inserta el <canvas>
     */
    constructor(contenedor) {
        this.contenedor = contenedor;

        // --- Escena, cámara y renderizador ---------------------------
        this.escena = new THREE.Scene();
        this.camara = new THREE.PerspectiveCamera(45, 1, 0.1, 500);
        this.renderizador = new THREE.WebGLRenderer({ antialias: true, alpha: true });
        this.renderizador.setPixelRatio(Math.min(window.devicePixelRatio, 2));
        this.renderizador.setClearColor(0x000000, 0); // fondo transparente: lo pone el CSS
        contenedor.appendChild(this.renderizador.domElement);

        // --- Controles de órbita (rotar, acercar, desplazar) ---------
        this.controles = new OrbitControls(this.camara, this.renderizador.domElement);
        this.controles.enableDamping = true;

        // --- Luces ----------------------------------------------------
        this.escena.add(new THREE.HemisphereLight(0xffffff, 0x8899aa, 1.6));
        const sol = new THREE.DirectionalLight(0xffffff, 1.6);
        sol.position.set(10, 20, 12);
        this.escena.add(sol);

        // --- Suelo: cuadrícula ----------------------------------------
        this.suelo = new THREE.GridHelper(40, 40, 0x8a96a3, 0xc3ccd5);
        this.escena.add(this.suelo);

        // Grupo que contiene todo el edificio (se reemplaza al reconstruir)
        this.edificio = null;
        this.pisos = [];      // [{ grupo, losa, columnas:[mesh], h, yBase }]

        // Estado de la animación
        this.desplazamientos = [];   // amplitud de u por piso (m)
        this.derivas = null;         // deriva Δ por piso (m) para el color
        this.amplificacion = 100;    // factor para que la deformación se vea
        this.periodoAnimacion = 2;   // s que dura un ciclo en pantalla
        this.pausado = false;
        this.limiteDeriva = 0.01;
        this.reloj = new THREE.Clock();
        this.fase = 0;

        // Raycaster: devuelve el piso que está bajo el puntero
        this.raycaster = new THREE.Raycaster();
        this.puntero = new THREE.Vector2();
        this.alPasarSobrePiso = null;    // callback (indice | null, evento)
        this.renderizador.domElement.addEventListener("pointermove", e => this.#detectarPiso(e));
        this.renderizador.domElement.addEventListener("pointerleave", e => this.alPasarSobrePiso?.(null, e));

        // Redimensionar cuando cambie el tamaño del contenedor (responsive)
        new ResizeObserver(() => this.#ajustarTamano()).observe(contenedor);
        this.#ajustarTamano();

        // Función extra que se llama en cada cuadro (la usa la página de RA)
        this.alDibujar = null;

        // Bucle de animación (≈ 60 cuadros por segundo).
        // En realidad aumentada three.js le pasa también el "frame" de WebXR.
        this.renderizador.setAnimationLoop((tiempo, frame) => this.#cuadro(frame));
    }

    /**
     * Construye (o reconstruye) el modelo 3D del edificio.
     * @param {object} edificio  datos del formulario
     */
    construir(edificio) {
        this.#liberar();     // libera geometrías del modelo anterior

        const frente = edificio.frente;   // dirección x (la del sismo)
        const fondo = edificio.fondo;     // dirección z
        this.edificio = new THREE.Group();
        this.pisos = [];

        const materialLosa = new THREE.MeshStandardMaterial({ color: 0xb8c0c8, roughness: 0.8 });
        const materialColumna = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 });

        let yBase = 0;
        edificio.pisos.forEach((piso, i) => {
            const h = piso.h;
            const ancho = piso.hc || 0.4;   // lado en la dirección del sismo
            const espesor = piso.b || 0.4;  // lado perpendicular

            // --- Columnas: 16 divisiones en altura para poder curvarlas
            const columnas = this.#posicionesColumnas(piso.ncol || 4, frente, fondo).map(([x, z]) => {
                const geometria = new THREE.BoxGeometry(ancho, h, espesor, 1, 16, 1);
                // Guardamos las posiciones originales para deformar desde ellas
                geometria.userData.base = geometria.attributes.position.array.slice();
                const colores = new Float32Array(geometria.attributes.position.count * 3);
                geometria.setAttribute("color", new THREE.BufferAttribute(colores, 3));
                const columna = new THREE.Mesh(geometria, materialColumna);
                columna.position.set(x, yBase + h / 2, z);
                this.edificio.add(columna);
                return columna;
            });

            // --- Losa: un Group que se traslada con el desplazamiento del piso
            const grupo = new THREE.Group();
            grupo.position.y = yBase + h;
            const losa = new THREE.Mesh(new THREE.BoxGeometry(frente + 0.6, ESPESOR_LOSA, fondo + 0.6), materialLosa.clone());
            losa.position.y = ESPESOR_LOSA / 2;
            losa.userData.piso = i;           // para el Raycaster
            const bordes = new THREE.LineSegments(new THREE.EdgesGeometry(losa.geometry), new THREE.LineBasicMaterial({ color: 0x4a5560 }));
            losa.add(bordes);
            grupo.add(losa);
            this.edificio.add(grupo);

            this.pisos.push({ grupo, losa, columnas, h, yBase });
            yBase += h;
        });

        // Flecha que indica la dirección del sismo (eje x)
        const flecha = new THREE.ArrowHelper(new THREE.Vector3(1, 0, 0), new THREE.Vector3(-frente / 2 - 4, 0.05, fondo / 2 + 2), 4, 0xe4572e, 1, 0.6);
        this.edificio.add(flecha);

        this.escena.add(this.edificio);
        this.alturaTotal = yBase;
        this.#encuadrar(frente, fondo, yBase);
        this.#aplicarDeformacion(0);
    }

    /**
     * Define la forma que se anima.
     * @param {number[]} u   amplitud del desplazamiento de cada piso (m)
     * @param {number} periodo  duración de un ciclo en pantalla (s)
     * @param {number[]|null} derivas  deriva Δ de cada piso (m); si es null se calcula con u
     */
    mostrarDeformada(u, periodo, derivas = null) {
        this.desplazamientos = u;
        this.periodoAnimacion = periodo;
        this.derivas = derivas;
    }

    /** Amplificación visual (la deformación real es de milímetros). */
    fijarAmplificacion(factor) {
        this.amplificacion = factor;
    }

    pausar(valor) {
        this.pausado = valor;
    }

    // ================== Métodos privados =============================

    /** Reparte n columnas en una o dos filas sobre la planta. */
    #posicionesColumnas(n, frente, fondo) {
        const filas = n >= 4 ? 2 : 1;
        const porFila = Math.ceil(n / filas);
        const posiciones = [];
        for (let f = 0; f < filas; f++) {
            const enEstaFila = Math.min(porFila, n - f * porFila);
            const z = filas === 1 ? 0 : -fondo / 2 + f * fondo;
            for (let c = 0; c < enEstaFila; c++) {
                const x = enEstaFila === 1 ? 0 : -frente / 2 + (c * frente) / (enEstaFila - 1);
                posiciones.push([x, z]);
            }
        }
        return posiciones;
    }

    /** Un cuadro de la animación. */
    #cuadro(frame) {
        const dt = this.reloj.getDelta();
        if (!this.pausado) this.fase += (2 * Math.PI * dt) / this.periodoAnimacion;
        this.#aplicarDeformacion(Math.sin(this.fase));
        this.alDibujar?.(frame);
        if (!this.renderizador.xr.isPresenting) this.controles.update();
        this.renderizador.render(this.escena, this.camara);
    }

    /**
     * Mueve losas y curva columnas para el instante actual.
     * @param {number} factor  entre −1 y 1 (oscilación)
     */
    #aplicarDeformacion(factor) {
        if (!this.pisos.length) return;
        const escala = this.amplificacion * factor;
        const color = new THREE.Color();

        this.pisos.forEach((piso, i) => {
            const uArriba = (this.desplazamientos[i] ?? 0);
            const uAbajo = i === 0 ? 0 : (this.desplazamientos[i - 1] ?? 0);

            // La losa se traslada en x
            piso.grupo.position.x = uArriba * escala;

            // Deriva real del piso (sin amplificar) respecto al límite
            const deriva = this.derivas ? this.derivas[i] : uArriba - uAbajo;
            const relacion = Math.abs(deriva * factor) / piso.h / this.limiteDeriva;

            for (const columna of piso.columnas) {
                const posicion = columna.geometry.attributes.position;
                const colores = columna.geometry.attributes.color;
                const base = columna.geometry.userData.base;
                for (let v = 0; v < posicion.count; v++) {
                    const y = base[3 * v + 1];
                    const s = (y + piso.h / 2) / piso.h;          // 0 abajo, 1 arriba
                    // Curva de una columna doblemente empotrada: 3s² − 2s³
                    const forma = 3 * s * s - 2 * s * s * s;
                    const dx = (uAbajo + (uArriba - uAbajo) * forma) * escala;
                    posicion.array[3 * v] = base[3 * v] + dx;
                    // El momento es mayor en los extremos: |1 − 2s|
                    const intensidad = Math.min(1, Math.abs(1 - 2 * s) * relacion);
                    color.lerpColors(COLOR_FRIO, COLOR_CALIENTE, intensidad);
                    colores.setXYZ(v, color.r, color.g, color.b);
                }
                posicion.needsUpdate = true;
                colores.needsUpdate = true;
                columna.geometry.computeVertexNormals();
            }
        });
    }

    /** Raycaster: qué losa está bajo el puntero. */
    #detectarPiso(evento) {
        if (!this.alPasarSobrePiso) return;
        const r = this.renderizador.domElement.getBoundingClientRect();
        this.puntero.set(((evento.clientX - r.left) / r.width) * 2 - 1, -((evento.clientY - r.top) / r.height) * 2 + 1);
        this.raycaster.setFromCamera(this.puntero, this.camara);
        const losas = this.pisos.map(p => p.losa);
        const impacto = this.raycaster.intersectObjects(losas, false)[0];

        // Resalta la losa señalada
        losas.forEach(l => l.material.emissive.setHex(0x000000));
        if (impacto) impacto.object.material.emissive.setHex(0x333300);
        this.alPasarSobrePiso(impacto ? impacto.object.userData.piso : null, evento);
    }

    /** Ubica la cámara según el tamaño del edificio. */
    #encuadrar(frente, fondo, altura) {
        const d = Math.max(frente, fondo, altura) * 1.6 + 6;
        this.camara.position.set(d * 0.75, altura * 0.7 + 2, d);
        this.controles.target.set(0, altura / 2, 0);
        this.controles.update();
    }

    #ajustarTamano() {
        const ancho = this.contenedor.clientWidth;
        const alto = this.contenedor.clientHeight;
        if (!ancho || !alto) return;
        this.renderizador.setSize(ancho, alto, false);
        this.camara.aspect = ancho / alto;
        this.camara.updateProjectionMatrix();
    }

    /** Libera la memoria de la GPU del modelo anterior. */
    #liberar() {
        if (!this.edificio) return;
        this.edificio.traverse(objeto => {
            objeto.geometry?.dispose();
            if (objeto.material) [].concat(objeto.material).forEach(m => m.dispose());
        });
        this.escena.remove(this.edificio);
        this.edificio = null;
    }
}
