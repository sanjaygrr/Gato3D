import * as T from '../vendor/three.js';

const COLORES = ['#e23a24', '#2457ea', '#128f4c'];
const FOV = 28;
const VISTA = { giro: 0.62, alto: 0.5 };
const LADO = 0.96;
const PASO = 1.13;
const SEPARADO = 2.05;
const quieto = matchMedia('(prefers-reduced-motion: reduce)').matches;

const suave = t => 1 - (1 - t) ** 3;
const salto = t => 1 + 2.2 * (t - 1) ** 3 + 1.2 * (t - 1) ** 2;

// Cara del cubo jugado: color del jugador y su símbolo en blanco.
function caraDe(jugador, color) {
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const g = c.getContext('2d');
  g.fillStyle = color;
  g.fillRect(0, 0, 512, 512);
  g.strokeStyle = g.fillStyle = '#fff';
  g.lineWidth = 74;
  g.lineCap = g.lineJoin = 'round';
  g.beginPath();
  if (jugador === 0) {
    g.moveTo(166, 166); g.lineTo(346, 346);
    g.moveTo(346, 166); g.lineTo(166, 346);
  } else if (jugador === 1) g.arc(256, 256, 98, 0, Math.PI * 2);
  else { g.moveTo(256, 172); g.lineTo(348, 330); g.lineTo(164, 330); g.closePath(); g.fill(); }
  g.stroke();
  const t = new T.CanvasTexture(c);
  t.colorSpace = T.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

// Vidrio: casi invisible de frente y marcado en los bordes, para ver los cubos de atrás.
function vidrio(color, centro, borde) {
  const m = new T.MeshStandardMaterial({ color, roughness: 0.18, transparent: true, depthWrite: false });
  m.onBeforeCompile = sh => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <opaque_fragment>', `
      float canto = 1.0 - abs(dot(normalize(vNormal), normalize(vViewPosition)));
      diffuseColor.a = mix(${centro.toFixed(2)}, ${borde.toFixed(2)}, smoothstep(0.25, 0.95, canto));
      #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => `vidrio${centro}-${borde}`;
  return m;
}

export function crearEscena(lienzo, { alTocar, alApuntar }) {
  const pintor = new T.WebGLRenderer({ canvas: lienzo, antialias: true, alpha: true });
  pintor.setPixelRatio(Math.min(devicePixelRatio, 2));
  pintor.shadowMap.enabled = true;
  pintor.shadowMap.type = T.PCFShadowMap;

  const escena = new T.Scene();
  const pmrem = new T.PMREMGenerator(pintor);
  escena.environment = pmrem.fromScene(new T.RoomEnvironment(), 0.04).texture;
  escena.environmentIntensity = 0.75;
  const camara = new T.PerspectiveCamera(FOV, 1, 0.1, 200);

  const sol = new T.DirectionalLight(0xffffff, 1.7);
  sol.position.set(-1.6, 14, 2.2);
  sol.castShadow = true;
  sol.shadow.mapSize.set(2048, 2048);
  sol.shadow.radius = 5;
  sol.shadow.bias = -0.0006;
  sol.shadow.normalBias = 0.02;
  Object.assign(sol.shadow.camera, { left: -7, right: 7, top: 9, bottom: -9, near: 0.5, far: 34 });
  escena.add(sol);

  const torre = new T.Group();
  escena.add(torre);

  const suelo = new T.Mesh(new T.PlaneGeometry(40, 40), new T.ShadowMaterial({ opacity: 0.13 }));
  suelo.rotation.x = -Math.PI / 2;
  suelo.receiveShadow = true;
  escena.add(suelo);

  const geo = {
    cubo: new T.RoundedBoxGeometry(LADO, LADO, LADO, 6, 0.13),
    toque: new T.BoxGeometry(PASO, PASO, PASO),
    varilla: new T.CylinderGeometry(1, 1, 1, 20),
  };
  const mat = {
    jugado: COLORES.map((color, j) => new T.MeshStandardMaterial({ map: caraDe(j, color), roughness: 0.3 })),
    varilla: COLORES.map(color => new T.MeshStandardMaterial({ color, roughness: 0.3 })),
    libre: vidrio(0xffffff, 0.2, 0.85),
    apuntado: COLORES.map(color => vidrio(color, 0.62, 0.95)),
    amenaza: COLORES.map(color => vidrio(color, 0.2, 0.8)),
    cerrado: new T.MeshStandardMaterial({ color: 0x3a3458, roughness: 0.55 }),
    contorno: new T.MeshBasicMaterial({ color: 0x1b1730, side: T.BackSide }),
    toque: new T.MeshBasicMaterial({ visible: false }),
  };

  let n = 0;
  let casillas = [];
  let cubos = [];
  let celdas = [];
  let varillas = [];
  let avisos = new Map();
  let apuntada = null;
  let jugadorApunta = null;
  let encoge = 1;
  let cierre = 0;
  let enLinea = new Set();
  const ultima = new T.Mesh(geo.cubo, mat.contorno);
  const sugerida = new T.Mesh(geo.cubo, mat.contorno);
  let iUltima = null;
  let iSugerida = null;
  let pulso = 1.1;

  let separacion = PASO;
  let separacionMeta = PASO;
  let animaciones = [];
  let autogiro = false;
  const giro = { y: VISTA.giro, x: VISTA.alto, vy: 0, metaY: null, metaX: null, zoom: 1, metaZoom: 1 };

  function lugar(i) {
    const c = (n - 1) / 2;
    return new T.Vector3((i % n - c) * PASO, (Math.floor(i / (n * n)) - c) * separacion, (Math.floor(i / n) % n - c) * PASO);
  }

  function tablero(tam) {
    if (tam === n) return;
    torre.clear();
    n = tam;
    varillas = [];
    animaciones = [];
    casillas = [];
    cubos = [];
    celdas = Array(n ** 3).fill(null);
    apuntada = null;
    for (let i = 0; i < n ** 3; i++) {
      const cubo = new T.Mesh(geo.cubo, mat.libre);
      cubo.userData.escala = 1;
      const toque = new T.Mesh(geo.toque, mat.toque);
      toque.userData.i = i;
      torre.add(cubo, toque);
      cubos.push(cubo);
      casillas.push(toque);
    }
    torre.add(ultima, sugerida);
  }

  // Cada cubo toma su material según lo que hay en la casilla.
  function vestir(i) {
    const v = celdas[i];
    const c = cubos[i];
    if (v === -1) c.material = mat.cerrado;
    else if (v !== null) c.material = mat.jugado[v];
    else if (i === apuntada) c.material = mat.apuntado[jugadorApunta];
    else if (avisos.has(i)) c.material = mat.amenaza[avisos.get(i)];
    else c.material = mat.libre;
    c.castShadow = c.receiveShadow = v !== null;
  }

  function acomodar() {
    cubos.forEach((c, i) => {
      c.position.copy(lugar(i));
      casillas[i].position.copy(c.position);
      c.scale.setScalar(c.userData.escala * (enLinea.has(i) ? 1 : encoge));
    });
    suelo.position.y = (-separacion * (n - 1)) / 2 - LADO / 2 - 0.02;
    for (const [marca, i, escala] of [[ultima, iUltima, 1.07], [sugerida, iSugerida, pulso]]) {
      marca.visible = i !== null;
      if (i === null) continue;
      marca.position.copy(cubos[i].position);
      marca.scale.copy(cubos[i].scale).multiplyScalar(escala);
    }
    varillas.forEach(v => {
      const a = lugar(v.userData.de);
      const b = lugar(v.userData.a);
      const dir = b.clone().sub(a);
      const largo = dir.length();
      v.position.copy(a).add(b).multiplyScalar(0.5);
      v.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), dir.normalize());
      v.scale.set(0.15 * v.userData.t, largo, 0.15 * v.userData.t);
    });
  }

  function animar(dur, paso, espera = 0) {
    if (quieto) { paso(1); return; }
    animaciones.push({ t0: performance.now() + espera, dur, paso });
    despertar();
  }

  // Deja la escena igual a la partida y anima solo lo que cambió.
  function mostrar(partida, { avisar = [] } = {}) {
    tablero(partida.n);
    const antes = celdas;
    celdas = partida.celdas.slice();
    avisos = new Map(avisar.map(a => [a.i, a.jugador]));
    apuntada = null;
    iUltima = partida.historial.at(-1) ?? null;
    iSugerida = null;
    celdas.forEach((v, i) => {
      vestir(i);
      if (v !== null && v >= 0 && v !== antes[i]) {
        animar(420, t => { cubos[i].userData.escala = 0.55 + 0.45 * salto(t); });
      }
    });

    const clave = l => l.jugador + ':' + l.celdas.join();
    const vigentes = new Set(partida.lineas.map(clave));
    varillas = varillas.filter(v => vigentes.has(v.userData.clave) || (torre.remove(v), false));
    const ya = new Set(varillas.map(v => v.userData.clave));
    partida.lineas.filter(l => !ya.has(clave(l))).forEach((l, k) => {
      const v = new T.Mesh(geo.varilla, mat.varilla[l.jugador]);
      v.userData = { clave: clave(l), de: l.celdas[0], a: l.celdas.at(-1), t: 0.001 };
      torre.add(v);
      varillas.push(v);
      animar(350, t => { v.userData.t = Math.max(0.001, suave(t)); }, 380 + k * 160);
      l.celdas.forEach((i, j) => {
        animar(360, t => { cubos[i].userData.escala = 1 + 0.16 * Math.sin(t * Math.PI); }, 440 + k * 160 + j * 90);
      });
    });

    // Si la línea terminó la partida, el resto se achica y se ve solo ella.
    enLinea = new Set(partida.lineas.flatMap(l => l.celdas));
    const meta = partida.fin && partida.modo === 'linea' && enLinea.size ? 0.5 : 1;
    const este = ++cierre;
    if (meta === 1) encoge = 1;
    else animar(500, t => { if (este === cierre) encoge = 1 - (1 - meta) * suave(t); }, 700);
    acomodar();
    despertar();
  }

  function apuntar(i, jugador = null) {
    if (i === apuntada && jugador === jugadorApunta) return;
    const previa = apuntada;
    apuntada = i;
    jugadorApunta = jugador;
    if (previa !== null) vestir(previa);
    if (i !== null) vestir(i);
    despertar();
  }

  function sugerir(i) {
    iSugerida = i;
    animar(1200, t => { pulso = 1.1 + 0.12 * Math.abs(Math.sin(t * Math.PI * 3)) * (1 - t); });
    despertar();
  }

  function separar(si) {
    separacionMeta = si ? SEPARADO : PASO;
    if (quieto) separacion = separacionMeta;
    despertar();
  }

  function centrar() {
    const vuelta = Math.PI * 2;
    giro.metaY = VISTA.giro + Math.round((giro.y - VISTA.giro) / vuelta) * vuelta;
    giro.metaX = VISTA.alto;
    giro.metaZoom = 1;
    giro.vy = 0;
    despertar();
  }

  // --- Bucle: solo dibuja cuando algo se mueve ---
  let pedido = 0;
  let antes = 0;
  function despertar() {
    if (!pedido) { antes = performance.now(); pedido = requestAnimationFrame(cuadro); }
  }

  function ubicarCamara() {
    const mitad = Math.tan((FOV * Math.PI) / 360);
    const r = (n * PASO) * 0.707;
    const alto = (separacion * (n - 1)) / 2 + 0.6;
    const vertical = alto * Math.cos(giro.x) + r * Math.sin(giro.x);
    const d = (Math.max(vertical / mitad, r / (mitad * camara.aspect)) * 1.04 + r * 0.75) / giro.zoom;
    camara.position.set(0, Math.sin(giro.x) * d, Math.cos(giro.x) * d);
    camara.lookAt(0, 0, 0);
    torre.rotation.y = giro.y;
  }

  function cuadro(ahora) {
    pedido = 0;
    const dt = Math.min(50, Math.max(0, ahora - antes)) / 16.7;
    antes = ahora;
    let vivo = false;

    animaciones = animaciones.filter(a => {
      const t = Math.min(1, (ahora - a.t0) / a.dur);
      if (t >= 0) a.paso(t);
      return t < 1;
    });
    if (animaciones.length) vivo = true;

    if (Math.abs(separacionMeta - separacion) > 0.002) {
      separacion += (separacionMeta - separacion) * (1 - 0.86 ** dt);
      vivo = true;
    } else separacion = separacionMeta;

    if (giro.metaY !== null) {
      const k = 1 - 0.84 ** dt;
      giro.y += (giro.metaY - giro.y) * k;
      giro.x += (giro.metaX - giro.x) * k;
      if (Math.abs(giro.metaY - giro.y) + Math.abs(giro.metaX - giro.x) < 0.002) giro.metaY = null;
      vivo = true;
    } else if (!dedos.size) {
      if (Math.abs(giro.vy) > 0.0004) {
        giro.y += giro.vy * dt;
        giro.vy *= 0.91 ** dt;
        vivo = true;
      } else if (autogiro && !quieto) {
        giro.y += 0.0035 * dt;
        vivo = true;
      }
    }
    if (Math.abs(giro.metaZoom - giro.zoom) > 0.002) {
      giro.zoom += (giro.metaZoom - giro.zoom) * (1 - 0.8 ** dt);
      vivo = true;
    }

    acomodar();
    ubicarCamara();
    pintor.render(escena, camara);
    if (vivo && !document.hidden) despertar();
  }

  // --- Dedos y mouse: arrastrar gira, tocar juega ---
  const rayo = new T.Raycaster();
  const punto = new T.Vector2();
  const dedos = new Map();
  let movido = false;
  let pellizco = 0;
  let ultimoGiro = 0;

  function casillaEn(e) {
    const c = lienzo.getBoundingClientRect();
    punto.set(((e.clientX - c.left) / c.width) * 2 - 1, 1 - ((e.clientY - c.top) / c.height) * 2);
    rayo.setFromCamera(punto, camara);
    return rayo.intersectObjects(casillas)[0]?.object.userData.i ?? null;
  }
  const distancia = () => {
    const [a, b] = [...dedos.values()];
    return Math.hypot(a.x - b.x, a.y - b.y);
  };

  lienzo.addEventListener('pointerdown', e => {
    if (e.button) return;
    lienzo.setPointerCapture(e.pointerId);
    dedos.set(e.pointerId, { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY });
    if (dedos.size === 1) movido = false;
    if (dedos.size === 2) { movido = true; pellizco = distancia(); }
    giro.vy = 0;
    giro.metaY = null;
  });
  lienzo.addEventListener('pointermove', e => {
    const d = dedos.get(e.pointerId);
    if (!d) {
      if (e.pointerType === 'mouse') alApuntar(casillaEn(e));
      return;
    }
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    if (!movido && Math.hypot(e.clientX - d.x0, e.clientY - d.y0) < (e.pointerType === 'mouse' ? 5 : 10)) return;
    if (!movido) { movido = true; alApuntar(null); lienzo.classList.add('arrastra'); }
    d.x = e.clientX;
    d.y = e.clientY;
    if (dedos.size === 2) {
      const ahora = distancia();
      giro.metaZoom = Math.min(2, Math.max(0.7, (giro.metaZoom * ahora) / pellizco));
      pellizco = ahora;
    } else {
      giro.y += dx * 0.008;
      giro.vy = Math.max(-0.07, Math.min(0.07, dx * 0.008));
      ultimoGiro = e.timeStamp;
      giro.x = Math.min(1.35, Math.max(0.12, giro.x + dy * 0.006));
    }
    despertar();
  });
  function soltar(e) {
    if (!dedos.delete(e.pointerId)) return;
    lienzo.classList.remove('arrastra');
    // Si el dedo se detuvo antes de soltar, el cubo se queda donde está.
    if (e.timeStamp - ultimoGiro > 60) giro.vy = 0;
    if (!movido && e.type === 'pointerup') {
      const i = casillaEn(e);
      if (i !== null) alTocar(i);
    }
    despertar();
  }
  lienzo.addEventListener('pointerup', soltar);
  lienzo.addEventListener('pointercancel', soltar);
  lienzo.addEventListener('pointerleave', () => { if (!dedos.size) alApuntar(null); });
  lienzo.addEventListener('wheel', e => {
    e.preventDefault();
    giro.metaZoom = Math.min(2, Math.max(0.7, giro.metaZoom * Math.exp(-e.deltaY * 0.0015)));
    despertar();
  }, { passive: false });

  new ResizeObserver(() => {
    const { clientWidth: w, clientHeight: h } = lienzo;
    if (!w || !h) return;
    pintor.setSize(w, h, false);
    camara.aspect = w / h;
    camara.updateProjectionMatrix();
    // Se dibuja al tiro para que no parpadee al cambiar de tamaño.
    if (n) { ubicarCamara(); pintor.render(escena, camara); despertar(); }
  }).observe(lienzo);
  document.addEventListener('visibilitychange', despertar);

  // Para las pruebas: en qué punto de la pantalla queda una casilla.
  function enPantalla(i) {
    const c = lienzo.getBoundingClientRect();
    const p = casillas[i].getWorldPosition(new T.Vector3()).project(camara);
    return { x: c.left + ((p.x + 1) / 2) * c.width, y: c.top + ((1 - p.y) / 2) * c.height };
  }

  return {
    mostrar, apuntar, sugerir, separar, centrar, enPantalla,
    girarSolo(si) { autogiro = si; despertar(); },
  };
}
