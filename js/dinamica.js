/* =====================================================================
   dinamica.js — Núcleo de cálculo de Dinámica Estructural
   ---------------------------------------------------------------------
   Modelo: edificio de cortante ("shear building") de N pisos.
     - Cada piso es una masa concentrada m_i que solo se mueve en X.
     - Las losas son infinitamente rígidas; las columnas aportan la
       rigidez lateral k_i del entrepiso.

   Unidades (Sistema Internacional, consistentes entre sí):
     masa      -> t  (toneladas; 1 t = 1000 kg = 1 kN·s²/m)
     rigidez   -> kN/m
     longitud  -> m
     tiempo    -> s
     g         -> 9.81 m/s² por defecto (editable)
   Con t y kN/m: ω² = k/m sale en 1/s² y m·a sale en kN.

   Este archivo NO toca el DOM ni three.js: solo hace cálculos.
   Por eso se puede probar por separado (pruebas.html).
   ===================================================================== */

/* ---------------------------------------------------------------------
   1. Rigidez de un entrepiso a partir de sus columnas
   --------------------------------------------------------------------- */

/**
 * Módulo de elasticidad del concreto según NSR-10 (C.8.5.1):
 *   E = 4700 · √f'c   [MPa]
 * Se devuelve en kN/m² (1 MPa = 1000 kN/m²).
 */
export function moduloElasticidad(fc) {
    return 4700 * Math.sqrt(fc) * 1000;
}

/**
 * Rigidez lateral de un entrepiso con columnas empotradas en ambos
 * extremos (losas rígidas):  k = n · 12·E·I / h³
 *   n  -> número de columnas del entrepiso
 *   b  -> lado de la columna perpendicular al movimiento (m)
 *   hc -> lado de la columna en la dirección del movimiento (m)
 *   h  -> altura libre del entrepiso (m)
 *   fc -> resistencia del concreto f'c (MPa)
 */
export function rigidezPorColumnas(n, b, hc, h, fc) {
    const E = moduloElasticidad(fc);
    const I = b * Math.pow(hc, 3) / 12;      // inercia de UNA columna (m⁴)
    return n * 12 * E * I / Math.pow(h, 3);  // kN/m
}

/* ---------------------------------------------------------------------
   2. Matrices de masa [M] y de rigidez [K]
   --------------------------------------------------------------------- */

/** Matriz de masa diagonal: [M] = diag(m1, m2, ..., mN). */
export function matrizMasa(masas) {
    const n = masas.length;
    const M = ceros(n, n);
    for (let i = 0; i < n; i++) M[i][i] = masas[i];
    return M;
}

/**
 * Matriz de rigidez tridiagonal del edificio de cortante.
 * El índice 0 es el piso 1 (el más bajo).
 *   K[i][i]   = k_i + k_(i+1)
 *   K[i][i+1] = K[i+1][i] = -k_(i+1)
 * El último piso solo tiene la rigidez de su propio entrepiso.
 */
export function matrizRigidez(rigideces) {
    const n = rigideces.length;
    const K = ceros(n, n);
    for (let i = 0; i < n; i++) {
        K[i][i] = rigideces[i] + (i + 1 < n ? rigideces[i + 1] : 0);
        if (i + 1 < n) {
            K[i][i + 1] = -rigideces[i + 1];
            K[i + 1][i] = -rigideces[i + 1];
        }
    }
    return K;
}

/* ---------------------------------------------------------------------
   3. Valores y vectores propios: método de Jacobi
   --------------------------------------------------------------------- */

/**
 * Método de Jacobi para una matriz SIMÉTRICA A (n x n).
 * Aplica rotaciones planas que anulan, una por una, los términos fuera
 * de la diagonal hasta que la matriz queda diagonal.
 *   - La diagonal final son los valores propios.
 *   - El producto de las rotaciones son los vectores propios (columnas).
 * Para matrices pequeñas (edificios de pocos pisos) es exacto y estable.
 */
export function jacobi(A, tolerancia = 1e-12, maxBarridos = 100) {
    const n = A.length;
    const a = A.map(fila => fila.slice());   // copia: no se modifica A
    const V = identidad(n);

    // Escala de la matriz, para que la tolerancia sea relativa
    let escala = 0;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) escala += a[i][j] * a[i][j];
    escala = Math.sqrt(escala) || 1;

    for (let barrido = 0; barrido < maxBarridos; barrido++) {
        // Suma de cuadrados fuera de la diagonal: cuando es ~0, terminamos
        let fuera = 0;
        for (let p = 0; p < n; p++) for (let q = p + 1; q < n; q++) fuera += a[p][q] * a[p][q];
        if (Math.sqrt(fuera) < tolerancia * escala) break;

        for (let p = 0; p < n - 1; p++) {
            for (let q = p + 1; q < n; q++) {
                if (Math.abs(a[p][q]) < 1e-300) continue;

                // Ángulo de la rotación que anula a[p][q]
                const theta = (a[q][q] - a[p][p]) / (2 * a[p][q]);
                const t = Math.sign(theta || 1) / (Math.abs(theta) + Math.sqrt(theta * theta + 1));
                const c = 1 / Math.sqrt(t * t + 1);
                const s = t * c;

                // A <- A·J   (columnas p y q)
                for (let k = 0; k < n; k++) {
                    const akp = a[k][p], akq = a[k][q];
                    a[k][p] = c * akp - s * akq;
                    a[k][q] = s * akp + c * akq;
                }
                // A <- Jᵀ·A  (filas p y q)
                for (let k = 0; k < n; k++) {
                    const apk = a[p][k], aqk = a[q][k];
                    a[p][k] = c * apk - s * aqk;
                    a[q][k] = s * apk + c * aqk;
                }
                a[p][q] = 0;
                a[q][p] = 0;
                // V <- V·J   (acumula los vectores propios)
                for (let k = 0; k < n; k++) {
                    const vkp = V[k][p], vkq = V[k][q];
                    V[k][p] = c * vkp - s * vkq;
                    V[k][q] = s * vkp + c * vkq;
                }
            }
        }
    }
    return { valores: a.map((fila, i) => fila[i]), vectores: V };
}

/* ---------------------------------------------------------------------
   4. Análisis modal: [K]{φ} = ω²[M]{φ}
   --------------------------------------------------------------------- */

/**
 * Resuelve el problema de valores propios generalizado.
 * Como [M] es diagonal, se transforma en uno estándar y simétrico:
 *   A = M^(-1/2) · K · M^(-1/2)      ->  A·ψ = ω²·ψ   (Jacobi)
 *   φ = M^(-1/2) · ψ
 * Cada forma modal se normaliza con el último piso (techo) = 1.
 *
 * Devuelve un objeto con M, K, la masa total y la lista de modos,
 * ordenados del más flexible (modo 1, mayor período) al más rígido.
 */
export function analisisModal(masas, rigideces) {
    const n = masas.length;
    const M = matrizMasa(masas);
    const K = matrizRigidez(rigideces);
    const raiz = masas.map(Math.sqrt);

    // Matriz simétrica equivalente
    const A = ceros(n, n);
    for (let i = 0; i < n; i++)
        for (let j = 0; j < n; j++)
            A[i][j] = K[i][j] / (raiz[i] * raiz[j]);

    const { valores, vectores } = jacobi(A);
    const masaTotal = masas.reduce((s, m) => s + m, 0);

    const modos = valores.map((omega2, j) => {
        // φ = M^(-1/2)·ψ
        let phi = raiz.map((r, i) => vectores[i][j] / r);
        // Normalizar: desplazamiento del techo = 1
        const techo = phi[n - 1];
        phi = phi.map(v => v / techo);

        // Masa generalizada, factor de participación y masa efectiva
        const Mn = phi.reduce((s, v, i) => s + masas[i] * v * v, 0);  // {φ}ᵀ[M]{φ}
        const Ln = phi.reduce((s, v, i) => s + masas[i] * v, 0);      // {φ}ᵀ[M]{1}
        const gamma = Ln / Mn;                                          // Γ = Ln / Mn
        const masaEfectiva = Ln * Ln / Mn;                              // M* = Ln² / Mn

        const omega = Math.sqrt(Math.max(omega2, 0));
        return {
            omega,                       // frecuencia angular (rad/s)
            periodo: 2 * Math.PI / omega, // T = 2π/ω (s)
            frecuencia: omega / (2 * Math.PI), // f = 1/T (Hz)
            phi,                         // forma modal (techo = 1)
            Mn, Ln, gamma, masaEfectiva,
            participacion: masaEfectiva / masaTotal, // fracción (0..1)
        };
    });

    // Orden: modo 1 = menor ω (mayor período)
    modos.sort((x, y) => x.omega - y.omega);
    let acumulada = 0;
    modos.forEach((modo, i) => {
        modo.numero = i + 1;
        acumulada += modo.participacion;
        modo.participacionAcumulada = acumulada;
    });

    return { M, K, masaTotal, modos };
}

/* ---------------------------------------------------------------------
   5. Espectro elástico de diseño NSR-10 (Título A, sección A.2.6)
   --------------------------------------------------------------------- */

/**
 * Períodos de control del espectro (A.2.6):
 *   T0 = 0.10·Av·Fv/(Aa·Fa)   Tc = 0.48·Av·Fv/(Aa·Fa)   TL = 2.4·Fv
 */
export function periodosEspectro({ Aa, Av, Fa, Fv }) {
    return {
        T0: 0.10 * Av * Fv / (Aa * Fa),
        Tc: 0.48 * Av * Fv / (Aa * Fa),
        TL: 2.4 * Fv,
    };
}

/**
 * Aceleración espectral Sa (fracción de g) para un período T.
 *   T < Tc        -> Sa = 2.5·Aa·Fa·I
 *   Tc ≤ T ≤ TL   -> Sa = 1.2·Av·Fv·I / T
 *   T > TL        -> Sa = 1.2·Av·Fv·TL·I / T²
 * Para modos distintos del fundamental con T < T0, la NSR-10 permite
 * la rampa Sa = 2.5·Aa·Fa·I·(0.4 + 0.6·T/T0)  (parámetro `rampa`).
 */
export function aceleracionEspectral(T, espectro, rampa = false) {
    const { Aa, Av, Fa, Fv, I } = espectro;
    const { T0, Tc, TL } = periodosEspectro(espectro);
    if (rampa && T < T0) return 2.5 * Aa * Fa * I * (0.4 + 0.6 * T / T0);
    if (T < Tc) return 2.5 * Aa * Fa * I;
    if (T <= TL) return 1.2 * Av * Fv * I / T;
    return 1.2 * Av * Fv * TL * I / (T * T);
}

/* ---------------------------------------------------------------------
   6. Análisis modal espectral con combinación SRSS
   --------------------------------------------------------------------- */

/**
 * Para cada modo n:
 *   Sa_n  del espectro                       (fracción de g)
 *   Sd_n = Sa_n·g / ω_n²                     (m)
 *   u_in = Γ_n·φ_in·Sd_n                     (desplazamiento del piso i, m)
 *   F_in = m_i·Γ_n·φ_in·Sa_n·g               (fuerza en el piso i, kN)
 *   V_in = Σ F_jn (pisos j ≥ i)              (cortante del entrepiso i, kN)
 * Combinación de los modos (raíz de la suma de cuadrados):
 *   R = √( Σ R_n² )
 * Deriva del entrepiso i: Δ_i = u_i − u_(i−1); límite NSR-10: 1 % de h.
 */
export function respuestaEspectral(masas, alturas, modal, espectro, g = 9.81, limiteDeriva = 0.01) {
    const n = masas.length;

    const porModo = modal.modos.map((modo, j) => {
        const Sa = aceleracionEspectral(modo.periodo, espectro, j > 0);
        const Sd = Sa * g / (modo.omega * modo.omega);
        const u = modo.phi.map(f => modo.gamma * f * Sd);
        const deriva = u.map((ui, i) => ui - (i > 0 ? u[i - 1] : 0));
        const F = modo.phi.map((f, i) => masas[i] * modo.gamma * f * Sa * g);
        const V = F.map((_, i) => F.slice(i).reduce((s, x) => s + x, 0));
        return { Sa, Sd, u, deriva, F, V, cortanteBasal: V[0] };
    });

    // SRSS piso por piso
    const srss = (clave) => Array.from({ length: n }, (_, i) =>
        Math.sqrt(porModo.reduce((s, r) => s + r[clave][i] ** 2, 0)));

    const u = srss("u");
    const deriva = srss("deriva");
    const V = srss("V");
    const derivaRelativa = deriva.map((d, i) => d / alturas[i]);
    const derivaMaxima = Math.max(...derivaRelativa);

    return {
        porModo,
        u, deriva, V, derivaRelativa,
        cortanteBasal: V[0],
        derivaMaxima,
        limiteDeriva,
        cumple: derivaMaxima <= limiteDeriva,
    };
}

/* ---------------------------------------------------------------------
   7. Función principal: del formulario a todos los resultados
   --------------------------------------------------------------------- */

/**
 * Recibe el objeto "edificio" que arma la interfaz y devuelve todo
 * lo que la app muestra (rigideces, modos y respuesta espectral).
 */
export function analizarEdificio(edificio) {
    const masas = edificio.pisos.map(p => p.m);
    const alturas = edificio.pisos.map(p => p.h);
    const rigideces = edificio.pisos.map(p =>
        edificio.modoRigidez === "columnas"
            ? rigidezPorColumnas(p.ncol, p.b, p.hc, p.h, edificio.fc)
            : p.k);

    const modal = analisisModal(masas, rigideces);
    const espectral = respuestaEspectral(masas, alturas, modal, edificio.espectro, edificio.g);
    return { masas, alturas, rigideces, modal, espectral };
}

/**
 * Valida el objeto "edificio". Devuelve una lista de errores, cada uno
 * con la ruta del campo (para marcarlo en rojo) y un mensaje.
 */
export function validarEdificio(edificio) {
    const errores = [];
    const positivo = (valor, ruta, nombre) => {
        if (!Number.isFinite(valor) || valor <= 0) errores.push({ ruta, mensaje: `${nombre} debe ser un número mayor que cero.` });
    };
    if (!edificio.pisos.length) errores.push({ ruta: "pisos", mensaje: "El edificio debe tener al menos un piso." });
    positivo(edificio.g, "g", "La gravedad g");
    edificio.pisos.forEach((p, i) => {
        positivo(p.h, `pisos.${i}.h`, `La altura del piso ${i + 1}`);
        positivo(p.m, `pisos.${i}.m`, `La masa del piso ${i + 1}`);
        if (edificio.modoRigidez === "columnas") {
            if (!Number.isInteger(p.ncol) || p.ncol < 1) errores.push({ ruta: `pisos.${i}.ncol`, mensaje: `El número de columnas del piso ${i + 1} debe ser un entero ≥ 1.` });
            positivo(p.b, `pisos.${i}.b`, `El lado b de la columna del piso ${i + 1}`);
            positivo(p.hc, `pisos.${i}.hc`, `El lado h de la columna del piso ${i + 1}`);
        } else {
            positivo(p.k, `pisos.${i}.k`, `La rigidez del piso ${i + 1}`);
        }
    });
    for (const clave of ["Aa", "Av", "Fa", "Fv", "I"]) positivo(edificio.espectro[clave], `espectro.${clave}`, `El coeficiente ${clave}`);
    return errores;
}

/* ---------------------------------------------------------------------
   Utilidades de matrices
   --------------------------------------------------------------------- */
function ceros(filas, columnas) {
    return Array.from({ length: filas }, () => new Array(columnas).fill(0));
}
function identidad(n) {
    const I = ceros(n, n);
    for (let i = 0; i < n; i++) I[i][i] = 1;
    return I;
}
