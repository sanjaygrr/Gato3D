import * as T from '../vendor/three.js';

const COLORES = [0xe23a24, 0x2457ea, 0x128f4c];
const FOV = 28;
const VISTA = { giro: 0.5, alto: 0.62 };
const quieto = matchMedia('(prefers-reduced-motion: reduce)').matches;

const suave = t => 1 - (1 - t) ** 3;
const rebote = t => {
  if (t < 0.6) return 1 - (t / 0.6) ** 2;
  const u = (t - 0.6) / 0.4;
  return 0.16 * 4 * u * (1 - u);
};

function geometriaTriangulo() {
  const f = new T.Shape();
  for (let k = 0; k < 3; k++) {
    const a = Math.PI / 2 + (k * 2 * Math.PI) / 3;
    f[k ? 'lineTo' : 'moveTo'](Math.cos(a) * 0.27, Math.sin(a) * 0.27);
  }
  f.closePath();
  const g = new T.ExtrudeGeometry(f, { depth: 0.08, bevelEnabled: true, bevelSize: 0.07, bevelThickness: 0.06, bevelSegments: 6, curveSegments: 4 });
  g.translate(0, -0.05, -0.04);
  g.rotateX(-Math.PI / 2);
  return g;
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
    barra: new T.RoundedBoxGeometry(0.68, 0.17, 0.17, 5, 0.08),
    aro: new T.TorusGeometry(0.22, 0.09, 20, 48).rotateX(Math.PI / 2),
    triangulo: geometriaTriangulo(),
    hueco: new T.CylinderGeometry(0.4, 0.4, 0.012, 40),
    tapa: new T.CylinderGeometry(0.33, 0.38, 0.14, 40),
    anillo: new T.TorusGeometry(0.42, 0.025, 10, 48).rotateX(Math.PI / 2),
    aviso: new T.TorusGeometry(0.15, 0.032, 10, 32).rotateX(Math.PI / 2),
    toque: new T.BoxGeometry(0.96, 0.3, 0.96),
    varilla: new T.CylinderGeometry(1, 1, 1, 16),
  };
  const mat = {
    fichas: COLORES.map(color => new T.MeshStandardMaterial({ color, roughness: 0.28 })),
    fantasmas: COLORES.map(color => new T.MeshStandardMaterial({ color, roughness: 0.5, transparent: true, opacity: 0.42 })),
    placa: new T.MeshStandardMaterial({ color: 0xffffff, roughness: 0.35, transparent: true, opacity: 0.46, depthWrite: false }),
    hueco: new T.MeshBasicMaterial({ color: 0x1b1730, transparent: true, opacity: 0.09, depthWrite: false }),
    huecoActivo: new T.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.95, depthWrite: false }),
    poste: new T.MeshStandardMaterial({ color: 0xffffff, roughness: 0.4 }),
    tapa: new T.MeshStandardMaterial({ color: 0x5a5573, roughness: 0.6 }),
    tinta: new T.MeshBasicMaterial({ color: 0x1b1730 }),
    toque: new T.MeshBasicMaterial({ visible: false }),
  };

  function ficha(jugador, material) {
    const g = new T.Group();
    if (jugador === 0) {
      for (const lado of [1, -1]) {
        const b = new T.Mesh(geo.barra, material);
        b.rotation.y = (lado * Math.PI) / 4;
        g.add(b);
      }
    } else g.add(new T.Mesh(jugador === 1 ? geo.aro : geo.triangulo, material));
    g.traverse(o => { o.castShadow = !material.transparent; o.receiveShadow = !material.transparent; });
    return g;
  }

  let n = 0;
  let casillas = [];
  let pisos = [];
  let postes = [];
  let tapa = null;
  const puestas = new Map();
  let varillas = [];
  let avisos = [];
  let fantasma = null;
  let apuntada = null;
  let jugadorApunta = null;
  const ultima = new T.Mesh(geo.anillo, mat.tinta);
  const sugerida = new T.Mesh(geo.anillo, mat.tinta);
  let iUltima = null;
  let iSugerida = null;

  let separacion = 0;
  let separacionMeta = 0;
  let separado = true;
  let animaciones = [];
  let autogiro = false;
  const giro = { y: VISTA.giro, x: VISTA.alto, vy: 0, metaY: null, metaX: null, zoom: 1, metaZoom: 1 };

  const xyz = i => [i % n, Math.floor(i / (n * n)), Math.floor(i / n) % n];
  const alturaPiso = y => (y - (n - 1) / 2) * separacion;
  function lugar(i, sobre = 0.17) {
    const [x, y, z] = xyz(i);
    const c = (n - 1) / 2;
    return new T.Vector3(x - c, alturaPiso(y) + sobre, z - c);
  }

  function tablero(tam) {
    if (tam !== n) {
      torre.clear();
      puestas.clear();
      varillas = [];
      avisos = [];
      fantasma = null;
      tapa = null;
      animaciones = [];
      n = tam;
      casillas = [];
      pisos = [];
      postes = [];
      const placaGeo = new T.RoundedBoxGeometry(n + 0.3, 0.12, n + 0.3, 5, 0.06);
      for (let y = 0; y < n; y++) {
        const piso = new T.Group();
        const placa = new T.Mesh(placaGeo, mat.placa);
        placa.receiveShadow = true;
        piso.add(placa);
        torre.add(piso);
        pisos.push(piso);
      }
      for (let i = 0; i < n ** 3; i++) {
        const [x, y, z] = xyz(i);
        const c = (n - 1) / 2;
        const hueco = new T.Mesh(geo.hueco, mat.hueco);
        hueco.position.set(x - c, 0.07, z - c);
        hueco.renderOrder = 1;
        const toque = new T.Mesh(geo.toque, mat.toque);
        toque.position.set(x - c, 0.12, z - c);
        toque.userData = { i, hueco };
        pisos[y].add(hueco, toque);
        casillas.push(toque);
      }
      const borde = n / 2 + 0.02;
      for (const [x, z] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
        const p = new T.Mesh(geo.varilla, mat.poste);
        p.position.set(x * borde, 0, z * borde);
        p.castShadow = true;
        torre.add(p);
        postes.push(p);
      }
      torre.add(ultima, sugerida);
      separacionMeta = separado ? n * 0.75 : 1.02;
      separacion = separacionMeta;
    }
    acomodar();
    despertar();
  }

  function acomodar() {
    pisos.forEach((p, y) => { p.position.y = alturaPiso(y); });
    const alto = separacion * (n - 1);
    postes.forEach(p => p.scale.set(0.036, alto + 0.3, 0.036));
    suelo.position.y = -alto / 2 - 0.16;
    for (const [i, f] of puestas) f.position.copy(lugar(i)).y += f.userData.salto || 0;
    if (tapa) tapa.position.copy(lugar(tapa.userData.i, 0.13));
    if (fantasma) fantasma.position.copy(lugar(apuntada));
    avisos.forEach(a => a.position.copy(lugar(a.userData.i, 0.11)));
    ultima.visible = iUltima !== null;
    if (iUltima !== null) ultima.position.copy(lugar(iUltima, 0.09));
    sugerida.visible = iSugerida !== null;
    if (iSugerida !== null) sugerida.position.copy(lugar(iSugerida, 0.09));
    varillas.forEach(v => {
      const a = lugar(v.userData.de);
      const b = lugar(v.userData.a);
      const dir = b.clone().sub(a);
      const largo = dir.length();
      v.position.copy(a).add(b).multiplyScalar(0.5);
      v.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), dir.normalize());
      v.scale.set(0.045, (largo + 0.5) * v.userData.t, 0.045);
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
    partida.celdas.forEach((v, i) => {
      const actual = puestas.get(i);
      if (actual && actual.userData.jugador !== v) {
        torre.remove(actual);
        puestas.delete(i);
      }
      if (v !== null && v >= 0 && !puestas.has(i)) {
        const f = ficha(v, mat.fichas[v]);
        f.userData = { jugador: v, salto: 0 };
        puestas.set(i, f);
        torre.add(f);
        animar(420, t => { f.userData.salto = rebote(t) * 0.95; });
      }
    });
    const cerrada = partida.celdas.indexOf(-1);
    if (tapa && tapa.userData.i !== cerrada) { torre.remove(tapa); tapa = null; }
    if (cerrada >= 0 && !tapa) {
      tapa = new T.Mesh(geo.tapa, mat.tapa);
      tapa.userData.i = cerrada;
      tapa.castShadow = true;
      torre.add(tapa);
    }

    const clave = l => l.jugador + ':' + l.celdas.join();
    const vigentes = new Set(partida.lineas.map(clave));
    varillas = varillas.filter(v => vigentes.has(v.userData.clave) || (torre.remove(v), false));
    const ya = new Set(varillas.map(v => v.userData.clave));
    partida.lineas.filter(l => !ya.has(clave(l))).forEach((l, k) => {
      const v = new T.Mesh(geo.varilla, mat.fichas[l.jugador]);
      v.castShadow = true;
      v.userData = { clave: clave(l), de: l.celdas[0], a: l.celdas.at(-1), t: 0.001 };
      torre.add(v);
      varillas.push(v);
      animar(450, t => { v.userData.t = Math.max(0.001, suave(t)); }, 330 + k * 160);
      l.celdas.forEach((i, j) => {
        const f = puestas.get(i);
        animar(380, t => { f.userData.salto = Math.sin(t * Math.PI) * 0.3; }, 480 + k * 160 + j * 90);
      });
    });

    avisos.forEach(a => torre.remove(a));
    avisos = avisar.map(({ i, jugador }) => {
      const a = new T.Mesh(geo.aviso, mat.fichas[jugador]);
      a.userData.i = i;
      torre.add(a);
      return a;
    });
    iUltima = partida.historial.at(-1) ?? null;
    iSugerida = null;
    apuntar(null);
    acomodar();
    despertar();
  }

  function apuntar(i, jugador = null) {
    if (i === apuntada && jugador === jugadorApunta) return;
    if (apuntada !== null && casillas[apuntada]) casillas[apuntada].userData.hueco.material = mat.hueco;
    if (fantasma) { torre.remove(fantasma); fantasma = null; }
    apuntada = i;
    jugadorApunta = jugador;
    if (i !== null) {
      casillas[i].userData.hueco.material = mat.huecoActivo;
      fantasma = ficha(jugador, mat.fantasmas[jugador]);
      fantasma.position.copy(lugar(i));
      torre.add(fantasma);
    }
    despertar();
  }

  function sugerir(i) {
    iSugerida = i;
    animar(1200, t => sugerida.scale.setScalar(1 + 0.18 * Math.abs(Math.sin(t * Math.PI * 3)) * (1 - t)));
    acomodar();
    despertar();
  }

  function separar(si) {
    separado = si;
    separacionMeta = si ? n * 0.75 : 1.02;
    if (quieto) { separacion = separacionMeta; acomodar(); }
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
    const r = (n + 0.3) * 0.707;
    const alto = (separacion * (n - 1)) / 2 + 0.35;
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
