# Edificio sísmico 3D

**Ver en línea:** https://alixonolaya16.github.io/edificio-sismico-3d/

Aplicación web que calcula los **modos de vibración** y la **respuesta sísmica** de un edificio de cortante (losas rígidas, masa concentrada por piso) con el espectro de diseño de la **NSR-10**, y la muestra en **3D con three.js** y en **realidad aumentada**.

Proyecto final de **Programación 2**.
Integrantes: Allison Juliana Rincón Moya y Alixon Dayana Olaya Yate.

![Captura de la aplicación](assets/captura.png)

## Qué hace

1. **Datos**: de 1 a 8 pisos con altura, masa y rigidez. La rigidez se escribe directamente o se calcula con las columnas: `k = n·12·E·I / h³`, con `E = 4700·√f'c`.
2. **Análisis modal**: arma `[M]` y `[K]` y resuelve `[K]{φ} = ω²[M]{φ}` con el método de Jacobi. Obtiene ω, T, f, Γ, la masa efectiva y el % de participación.
3. **Espectro NSR-10 (A.2.6)**: Sa(T) con Aa, Av, Fa, Fv e I.
4. **Respuesta espectral**: desplazamientos, derivas y cortantes por modo, combinados con SRSS. Revisa el límite de deriva del 1 % de la altura del piso.
5. **3D**: anima cada modo o la envolvente SRSS. Las columnas se curvan y cambian de color (azul → rojo) según la deriva. Al pasar el puntero por una losa se ven los datos de ese piso.
6. **Historial** en `localStorage`, ejemplos leídos con `fetch` y descarga o carga de un archivo `.json`.
7. **Realidad aumentada** (`ar.html`) con WebXR: pone el edificio como maqueta sobre el piso.
8. **Pruebas** (`pruebas.html`): compara el cálculo con soluciones exactas.

## Estructura

```
edificio-sismico-3d/
├── index.html              Página principal
├── ar.html                 Realidad aumentada (WebXR)
├── pruebas.html            Pruebas del cálculo
├── README.md
├── css/
│   └── estilos.css         Diseño responsive y modo oscuro
├── js/
│   ├── app.js              Controlador: formulario, eventos, tablas
│   ├── dinamica.js         Cálculo: matrices, Jacobi, espectro, SRSS
│   ├── escena3d.js         Visor 3D con three.js
│   ├── graficas.js         Gráficas con <canvas>
│   ├── almacenamiento.js   localStorage
│   ├── formato.js          Formato de números
│   ├── pruebas.js          Pruebas automáticas
│   └── realidad-aumentada.js
├── data/
│   └── ejemplos.json       Edificios de ejemplo
└── assets/
    ├── icono.svg
    └── captura.png
```

## Cómo ejecutarlo

No necesita backend ni instalar nada. Como usa módulos de JavaScript (`import`), **no funciona con doble clic** (`file://`); hay que abrirlo con un servidor local:

- **VS Code**: instalar la extensión *Live Server*, clic derecho en `index.html` → *Open with Live Server*.
- **Python**: en la carpeta del proyecto, `python -m http.server 8000` y abrir `http://localhost:8000`.

Se necesita internet la primera vez para descargar three.js desde el CDN (jsDelivr).

## Publicarlo en GitHub Pages

1. Subir el proyecto a un repositorio público (con `index.html` en la raíz).
2. En el repositorio: **Settings → Pages**.
3. En *Build and deployment*: *Source* = **Deploy from a branch**, *Branch* = **main** y carpeta **/ (root)** → **Save**.
4. Esperar uno o dos minutos. La página queda en `https://USUARIO.github.io/NOMBRE-DEL-REPOSITORIO/`.

GitHub Pages usa HTTPS, que es lo que exige la cámara para la realidad aumentada.

## Realidad aumentada

Funciona en **Chrome para Android** con *Servicios de Google Play para RA* (ARCore). En iPhone, Safari todavía no soporta WebXR, así que la página solo muestra el modelo 3D. No se usa ninguna librería adicional: es la API WebXR del navegador con el mismo three.js.

## Unidades

Masa en toneladas (t, que equivale a kN·s²/m), rigidez en kN/m, alturas en m y g = 9.81 m/s² (editable). Con estas unidades, la fuerza sale en kN y el desplazamiento en m.
