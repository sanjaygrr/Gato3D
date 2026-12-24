import * as T from '../vendor/three.js';

const COLORES = ['#1fdcff', '#ff7316', '#ff37b4'];
const NEUTRO = '#bfe9ff';
const NEGRO = 0x02060c;
const FOV = 30;
const VISTA = { giro: 0.62, alto: 0.44, altoSeparado: 0.42 };
const LADO = 0.96;
const PASO = 1.15;
// Distancia entre pisos para que ninguno tape las casillas del de abajo.
const SEPARADO = { 3: 3.15, 4: 4.3 };
const quieto = matchMedia('(prefers-reduced-motion: reduce)').matches;

const suave = t => 1 - (1 - t) ** 3;
const salto = t => 1 + 2.2 * (t - 1) ** 3 + 1.2 * (t - 1) ** 2;

function trazo(g, jugador) {
  g.beginPath();
  if (jugador === 0) {
    g.moveTo(172, 172); g.lineTo(340, 340);
    g.moveTo(340, 172); g.lineTo(172, 340);
  } else if (jugador === 1) g.arc(256, 256, 92, 0, Math.PI * 2);
  else { g.moveTo(256, 162); g.lineTo(350, 326); g.lineTo(162, 326); g.closePath(); }
  g.stroke();
}

// Una cara del cubo: marco de luz y, si corresponde, el símbolo como tubo de neón.
function cara({ fondo = null, marco, grosor = 9, simbolo = null, borde = 40, color = marco, nucleo = '#fff', opaco = false }) {
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const g = c.getContext('2d');
  if (opaco) { g.fillStyle = '#000'; g.fillRect(0, 0, 512, 512); }
  if (fondo) { g.fillStyle = fondo; g.fillRect(0, 0, 512, 512); }
  g.lineCap = g.lineJoin = 'round';
  g.strokeStyle = marco;
  g.lineWidth = grosor;
  g.beginPath();
  g.roundRect(borde, borde, 512 - 2 * borde, 512 - 2 * borde, 34);
  g.stroke();
  if (simbolo !== null) {
    g.strokeStyle = color;
    g.lineWidth = 50;
    trazo(g, simbolo);
    g.strokeStyle = nucleo;
    g.lineWidth = 16;
    trazo(g, simbolo);
  }
  const t = new T.CanvasTexture(c);
  t.colorSpace = T.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

const alfa = (hex, a) => hex + Math.round(a * 255).toString(16).padStart(2, '0');

function neon(opciones, brillo = 1) {
  const m = new T.MeshBasicMaterial({ map: cara(opciones), transparent: true, depthWrite: false });
  m.color.setScalar(brillo);
  return m;
}

function solido(opciones, brillo) {
  const luz = cara({ ...opciones, opaco: true });
  return new T.MeshStandardMaterial({ color: 0x05080e, roughness: 0.22, metalness: 0.5, emissive: 0xffffff, emissiveMap: luz, emissiveIntensity: brillo });
}

// Piso: grilla que se pierde en lo oscuro, con una onda de luz en cada jugada.
function crearPiso() {
  return new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      luz: { value: new T.Color(COLORES[0]) },
      paso: { value: PASO },
      corrido: { value: 0 },
      onda: { value: new T.Vector3(0, 0, 99) },
      luzOnda: { value: new T.Color(COLORES[0]) },
      fondo: { value: new T.Color(NEGRO) },
    },
    vertexShader: `
      varying vec2 p;
      void main() { p = vec2(position.x, -position.y); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `
      varying vec2 p;
      uniform vec3 luz, luzOnda, fondo, onda;
      uniform float paso, corrido;
      void main() {
        vec2 q = p / paso + corrido;
        vec2 d = abs(fract(q - 0.5) - 0.5);
        vec2 w = fwidth(q);
        vec2 l = 1.0 - smoothstep(w * 0.6, w * 1.7, d);
        float linea = max(l.x, l.y);
        float lejos = length(p);
        float apaga = exp(-lejos * 0.115);
        float r = length(p - onda.xy);
        float anillo = exp(-pow((r - onda.z) * 1.3, 2.0)) * exp(-onda.z * 0.16);
        vec3 c = fondo + luz * linea * apaga * 0.2 + luz * exp(-lejos * 0.42) * 0.045;
        c += luzOnda * anillo * (linea * 1.8 + 0.07);
        gl_FragColor = vec4(c, 0.94 + 0.06 * smoothstep(5.0, 12.0, lejos));
      }`,
  });
}

export function crearEscena(lienzo, mesa, { alTocar, alApuntar }) {
  const pintor = new T.WebGLRenderer({ canvas: lienzo, powerPreference: 'high-performance' });
  const escena = new T.Scene();
  escena.background = new T.Color(NEGRO);
  escena.fog = new T.Fog(NEGRO, 1, 100);
  const pmrem = new T.PMREMGenerator(pintor);
  escena.environment = pmrem.fromScene(new T.RoomEnvironment(), 0.04).texture;
  escena.environmentIntensity = 0.35;
  const camara = new T.PerspectiveCamera(FOV, 1, 0.1, 200);

  const componer = new T.EffectComposer(pintor, new T.WebGLRenderTarget(4, 4, { type: T.HalfFloatType, samples: 4 }));
  componer.addPass(new T.RenderPass(escena, camara));
  componer.addPass(new T.UnrealBloomPass(new T.Vector2(4, 4), 0.42, 0.5, 0.34));
  componer.addPass(new T.OutputPass());

  const torre = new T.Group();
  escena.add(torre);
  const piso = new T.Mesh(new T.PlaneGeometry(120, 120), crearPiso());
  piso.rotation.x = -Math.PI / 2;
  piso.renderOrder = -1;
  const luzMeta = new T.Color(COLORES[0]);

  const geo = {
    cubo: new T.RoundedBoxGeometry(LADO, LADO, LADO, 5, 0.07),
    toque: new T.BoxGeometry(PASO, PASO, PASO),
    varilla: new T.CylinderGeometry(1, 1, 1, 16),
  };
  const mat = {
    jugado: COLORES.map((c, j) => solido({ fondo: alfa(c, 0.2), marco: c, grosor: 16, simbolo: j }, 1.2)),
    varilla: COLORES.map(c => { const m = new T.MeshBasicMaterial({ color: c }); m.color.multiplyScalar(1.8); return m; }),
    libre: neon({ fondo: '#06121c33', marco: '#8fdcfa', grosor: 11, borde: 20 }, 1.15),
    apuntado: COLORES.map((c, j) => neon({ fondo: alfa(c, 0.22), marco: c, grosor: 16, simbolo: j, color: alfa(c, 0.8), nucleo: c }, 1.4)),
    amenaza: COLORES.map(c => neon({ fondo: alfa(c, 0.14), marco: c, grosor: 16 }, 1.4)),
    cerrado: solido({ fondo: '#0a1118', marco: '#4b6274', grosor: 8 }, 0.8),
    ultima: new T.MeshBasicMaterial({ color: 0xffffff, side: T.BackSide }),
    sugerida: new T.MeshBasicMaterial({ color: 0xfff07a, side: T.BackSide }),
    toque: new T.MeshBasicMaterial({ visible: false }),
  };

  let n = 0;
  let casillas = [];
  let cubos = [];
  let reflejos = [];
  let celdas = [];
  let varillas = [];
  let avisos = new Map();
  let apuntada = null;
  let jugadorApunta = null;
  let encoge = 1;
  let cierre = 0;
  let olas = 0;
  let enLinea = new Set();
  const ultima = new T.Mesh(geo.cubo, mat.ultima);
  const sugerida = new T.Mesh(geo.cubo, mat.sugerida);
  let iUltima = null;
  let iSugerida = null;
  let pulso = 1.1;

  let separado = false;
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
    reflejos = [];
    celdas = Array(n ** 3).fill(null);
    apuntada = null;
    for (let i = 0; i < n ** 3; i++) {
      const cubo = new T.Mesh(geo.cubo, mat.libre);
      cubo.userData.escala = 1;
      const toque = new T.Mesh(geo.toque, mat.toque);
      toque.userData.i = i;
      const reflejo = new T.Mesh(geo.cubo, mat.libre);
      reflejo.renderOrder = -2;
      torre.add(cubo, toque, reflejo);
      cubos.push(cubo);
      reflejos.push(reflejo);
      casillas.push(toque);
    }
    piso.material.uniforms.corrido.value = n % 2 ? 0.5 : 0;
    torre.add(ultima, sugerida, piso);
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
    reflejos[i].material = c.material;
  }

  function acomodar() {
    const bajo = (-separacion * (n - 1)) / 2 - LADO / 2 - 0.22;
    piso.position.y = bajo;
    cubos.forEach((c, i) => {
      c.position.copy(lugar(i));
      casillas[i].position.copy(c.position);
      casillas[i].scale.y = separado ? LADO / PASO : 1;
      c.scale.setScalar(c.userData.escala * (enLinea.has(i) ? 1 : encoge));
      const r = reflejos[i];
      r.position.set(c.position.x, 2 * bajo - c.position.y, c.position.z);
      r.scale.set(c.scale.x, -c.scale.y, c.scale.z);
    });
    for (const [marca, i, escala] of [[ultima, iUltima, 1.045], [sugerida, iSugerida, pulso]]) {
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
      v.scale.set(0.06 * v.userData.t, largo, 0.06 * v.userData.t);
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
        if (i === iUltima) ondear(i, v);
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

  function ondear(i, jugador) {
    if (quieto) return;
    const { onda, luzOnda } = piso.material.uniforms;
    const p = lugar(i);
    luzOnda.value.set(COLORES[jugador]);
    const esta = ++olas;
    animar(1500, t => { if (esta === olas) onda.value.set(p.x, p.z, t < 1 ? t * 15 : 99); });
  }

  // Color de la grilla: el de quien juega o quien ganó.
  function iluminar(jugador) {
    luzMeta.set(COLORES[jugador] ?? NEUTRO);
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
    separado = si;
    separacionMeta = si ? SEPARADO[n] : PASO;
    if (quieto) separacion = separacionMeta;
    centrar();
  }

  function centrar() {
    const vuelta = Math.PI * 2;
    giro.metaY = VISTA.giro + Math.round((giro.y - VISTA.giro) / vuelta) * vuelta;
    giro.metaX = separado ? VISTA.altoSeparado : VISTA.alto;
    giro.metaZoom = 1;
    giro.vy = 0;
    despertar();
  }

  // --- Bucle: solo dibuja cuando algo se mueve ---
  let pedido = 0;
  let antes = 0;
  let seguido = false;
  function despertar() {
    if (!pedido) { antes = performance.now(); pedido = requestAnimationFrame(cuadro); }
  }

  // El lienzo ocupa toda la ventana; el cubo se centra en el hueco de la mesa.
  const hueco = { x: 0, y: 0, w: 1, h: 1, W: 1, H: 1 };
  function ubicarCamara() {
    const { x, y, w, h, W, H } = hueco;
    const mitad = Math.tan((FOV * Math.PI) / 360) / H;
    const r = n * PASO * 0.707;
    const alto = (separacion * (n - 1)) / 2 + 0.7;
    const vertical = alto * Math.cos(giro.x) + r * Math.sin(giro.x);
    const d = (Math.max(vertical / (mitad * h), r / (mitad * w)) * 1.03 + r * 0.75) / giro.zoom;
    camara.position.set(0, Math.sin(giro.x) * d, Math.cos(giro.x) * d);
    camara.lookAt(0, 0, 0);
    camara.setViewOffset(W, H, W / 2 - (x + w / 2), H / 2 - (y + h / 2), W, H);
    escena.fog.near = d - r * 0.6;
    escena.fog.far = d + r * 3.2;
    torre.rotation.y = giro.y;
  }

  // Si el equipo no da abasto, se baja la resolución de a poco hasta que ande fluido.
  let calidad = 1;
  let lentos = 0;
  function cuidarFluidez(ms) {
    if (ms > 200) return;
    lentos = ms > 30 ? lentos + 1 : Math.max(0, lentos - 1);
    if (lentos < 20 || calidad <= 0.4) return;
    lentos = 0;
    calidad *= 0.75;
    tam = '';
    medir();
  }

  function cuadro(ahora) {
    pedido = 0;
    if (seguido) cuidarFluidez(ahora - antes);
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

    const { luz } = piso.material.uniforms;
    const falta = Math.abs(luz.value.r - luzMeta.r) + Math.abs(luz.value.g - luzMeta.g) + Math.abs(luz.value.b - luzMeta.b);
    if (falta > 0.005) {
      luz.value.lerp(luzMeta, 1 - 0.9 ** dt);
      vivo = true;
    }

    acomodar();
    ubicarCamara();
    componer.render();
    seguido = vivo && !document.hidden;
    if (seguido && !pedido) pedido = requestAnimationFrame(cuadro);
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

  let tam = '';
  function medir() {
    const W = lienzo.clientWidth;
    const H = lienzo.clientHeight;
    const m = mesa.getBoundingClientRect();
    if (!W || !H || !m.width || !m.height) return;
    Object.assign(hueco, { x: m.left, y: m.top, w: m.width, h: m.height, W, H });
    if (tam !== `${W}x${H}`) {
      tam = `${W}x${H}`;
      // En ventanas grandes se baja un poco la resolución: el resplandor es caro.
      const px = Math.min(devicePixelRatio, W * H > 1.3e6 ? 1.5 : 2) * calidad;
      pintor.setPixelRatio(px);
      pintor.setSize(W, H, false);
      componer.setPixelRatio(px);
      componer.setSize(W, H);
      camara.aspect = W / H;
    }
    // Se dibuja al tiro para que no parpadee al cambiar de tamaño.
    if (n) { ubicarCamara(); componer.render(); despertar(); }
  }
  const mira = new ResizeObserver(medir);
  mira.observe(lienzo);
  mira.observe(mesa);
  addEventListener('scroll', medir, { passive: true });
  document.addEventListener('visibilitychange', despertar);

  // Para las pruebas: en qué punto de la pantalla queda la cara de arriba de una casilla.
  function enPantalla(i) {
    const c = lienzo.getBoundingClientRect();
    const p = casillas[i].localToWorld(new T.Vector3(0, PASO / 2, 0)).project(camara);
    return { x: c.left + ((p.x + 1) / 2) * c.width, y: c.top + ((1 - p.y) / 2) * c.height };
  }

  return {
    mostrar, apuntar, sugerir, iluminar, separar, centrar, enPantalla,
    girarSolo(si) { autogiro = si; despertar(); },
  };
}
