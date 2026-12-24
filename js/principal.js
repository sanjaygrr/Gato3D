import { crear, jugar, deshacer, lineasDe } from './motor.js';
import { crearEscena } from './escena.js';
import { sonido } from './sonido.js';

const $ = id => document.getElementById(id);
const FICHAS = ['Cruces', 'Aros', 'Triángulos'];
const NOMBRES_PISO = { 3: ['Abajo', 'Medio', 'Arriba'], 4: ['Piso 1', 'Piso 2', 'Piso 3', 'Piso 4'] };
const JUEGOS = {
  puntos: { n: 3, modo: 'puntos' },
  linea: { n: 3, modo: 'linea' },
  cuatro: { n: 4, modo: 'linea' },
};

let ajustes = leer('gato3d-ajustes', { rival: 'pc', nivel: 'normal', juego: 'puntos', amenazas: true, centro: false, sonido: true });
let partida = null;
let rondas = [];
let empieza = 0;
let botones = [];
let separado = false;
let enJuego = false;

function leer(clave, base) {
  try { return { ...base, ...JSON.parse(localStorage.getItem(clave)) }; } catch { return base; }
}
function guardar() {
  try { localStorage.setItem('gato3d-ajustes', JSON.stringify(ajustes)); } catch { /* modo privado */ }
}

// --- Rival en un worker, para que la pantalla no se pegue mientras piensa ---
const rival = new Worker(new URL('./rival.js', import.meta.url), { type: 'module' });
let consulta = 0;
const esperas = new Map();
rival.onmessage = ({ data }) => { esperas.get(data.id)?.(data.i); esperas.delete(data.id); };
const pensar = nivel => new Promise(listo => {
  esperas.set(++consulta, listo);
  rival.postMessage({ id: consulta, partida, nivel });
});

const escena = crearEscena($('lienzo'), {
  alTocar: i => { if (enJuego) tocar(i); },
  alApuntar: i => apuntar(i),
});

const contraPC = () => ajustes.rival === 'pc';
const esPC = j => contraPC() && j === 1;
const puedeJugar = () => enJuego && partida && !partida.fin && !esPC(partida.turno);
const nombre = j => (contraPC() ? ['Tú', 'Computador'][j] : FICHAS[j]);
const svg = (j, clase = '') => `<svg class="j${j} ${clase}" aria-hidden="true"><use href="#ficha-${j}"/></svg>`;
const plural = (k, uno, varios) => `${k} ${k === 1 ? uno : varios}`;

// Casillas donde un rival completaría una línea si nadie la tapa.
function amenazas() {
  if (!ajustes.amenazas || partida.fin || esPC(partida.turno)) return [];
  const vistas = new Map();
  for (const linea of lineasDe(partida.n, partida.centro)) {
    const vacias = linea.filter(i => partida.celdas[i] === null);
    if (vacias.length !== 1) continue;
    const duenos = new Set(linea.filter(i => i !== vacias[0]).map(i => partida.celdas[i]));
    const [j] = duenos;
    if (duenos.size === 1 && j >= 0 && j !== partida.turno) vistas.set(vacias[0], j);
  }
  return [...vistas].map(([i, jugador]) => ({ i, jugador }));
}

// --- Partida ---
function nuevaRonda() {
  const jugadores = contraPC() ? 2 : Number(ajustes.rival);
  partida = crear({ ...JUEGOS[ajustes.juego], jugadores, centro: ajustes.centro, empieza });
  $('final').hidden = true;
  escena.girarSolo(false);
  armarPisos();
  pintar();
  turnoPC();
}

function tocar(i) {
  if (!puedeJugar() || partida.celdas[i] !== null) return;
  mover(i);
}

function mover(i) {
  const antes = partida.lineas.length;
  const jugador = partida.turno;
  partida = jugar(partida, i);
  const lineasNuevas = partida.lineas.length - antes;
  sonido.ficha(jugador);
  navigator.vibrate?.(lineasNuevas ? [12, 60, 25] : 12);
  if (partida.fin) terminar();
  else if (lineasNuevas) sonido.linea();
  pintar();
  turnoPC();
}

async function turnoPC() {
  if (!enJuego || partida.fin || !esPC(partida.turno)) return;
  const esta = partida;
  const [i] = await Promise.all([pensar(ajustes.nivel), new Promise(r => setTimeout(r, 650))]);
  if (!enJuego || partida !== esta) return;
  mover(i);
  $('aviso').textContent = `El computador jugó en ${etiqueta(i, null).split(':')[0].toLowerCase()}`;
}

function terminar() {
  const { ganadores } = partida.fin;
  if (ganadores.length === 1) {
    rondas[ganadores[0]]++;
    if (esPC(ganadores[0])) sonido.pierde(); else sonido.gana();
  }
  empieza = (empieza + 1) % partida.jugadores;
}

// --- Pantalla ---
function textoEstado() {
  if (!partida.fin) {
    if (!contraPC()) return `Juegan ${FICHAS[partida.turno].toLowerCase()}`;
    return esPC(partida.turno) ? 'Pensando' : 'Te toca';
  }
  const g = partida.fin.ganadores;
  if (g.length !== 1) return 'Empate';
  if (contraPC()) return g[0] === 0 ? 'Ganaste' : 'Ganó el computador';
  return `Ganan ${FICHAS[g[0]].toLowerCase()}`;
}

function pintar() {
  const fin = partida.fin;
  const porPuntos = partida.modo === 'puntos';
  const avisar = amenazas();
  escena.mostrar(partida, { avisar });

  // Contra el computador la sala se queda en tu color: si no, parpadea en cada jugada.
  let fondo = contraPC() ? 0 : partida.turno;
  if (fin) fondo = fin.ganadores.length === 1 ? fin.ganadores[0] : 'menu';
  ponerFondo(fondo);

  $('estado').textContent = textoEstado();
  $('marcador').className = 'marcador' + (partida.jugadores === 3 ? ' tres' : '');
  $('marcador').innerHTML = rondas.map((r, j) => {
    const cuenta = porPuntos ? partida.puntos[j] : r;
    const que = porPuntos ? plural(cuenta, 'línea', 'líneas') : plural(cuenta, 'ronda ganada', 'rondas ganadas');
    const activo = fin ? fin.ganadores.includes(j) : partida.turno === j;
    return `<li class="${activo ? 'turno' : ''}" aria-label="${nombre(j)}: ${que}">${svg(j)}<span>${nombre(j)}</span><b>${cuenta}</b></li>`;
  }).join('');

  const ultima = partida.historial.at(-1);
  const enLinea = new Map(partida.lineas.flatMap(l => l.celdas.map(i => [i, l.jugador])));
  const aviso = new Map(avisar.map(a => [a.i, a.jugador]));
  botones.forEach((b, i) => {
    const v = partida.celdas[i];
    const clases = ['casilla'];
    if (v === -1) clases.push('cerrada');
    if (i === ultima) clases.push('ultima');
    if (enLinea.has(i)) clases.push('enlinea', `j${enLinea.get(i)}`);
    if (aviso.has(i)) clases.push('amenaza', `j${aviso.get(i)}`);
    b.className = clases.join(' ');
    b.innerHTML = v !== null && v >= 0 ? svg(v) : '';
    b.setAttribute('aria-disabled', v !== null || !puedeJugar());
    b.setAttribute('aria-label', etiqueta(i, v, aviso.get(i)));
  });

  $('deshacer').disabled = !!fin || !puedeJugar() || partida.historial.length < (contraPC() ? 2 : 1);
  $('pista').disabled = !puedeJugar();

  $('final').hidden = !fin;
  if (fin) {
    const partes = [];
    if (porPuntos) partes.push(`Líneas: ${partida.puntos.join('\u00a0a\u00a0')}.`);
    partes.push(`Rondas ganadas: ${rondas.join('\u00a0a\u00a0')}.`);
    $('final-detalle').textContent = partes.join(' ');
    escena.girarSolo(true);
  }
}

function etiqueta(i, v, amenaza) {
  const n = partida.n;
  const piso = NOMBRES_PISO[n][Math.floor(i / (n * n))];
  const donde = `${piso}, fila ${(Math.floor(i / n) % n) + 1}, columna ${(i % n) + 1}`;
  if (v === -1) return `${donde}: cerrada`;
  if (v !== null) return `${donde}: ${FICHAS[v].toLowerCase()}`;
  return `${donde}: libre${amenaza === undefined ? '' : `, ${FICHAS[amenaza].toLowerCase()} puede hacer línea aquí`}`;
}

function ponerFondo(cual) {
  document.body.dataset.fondo = cual;
  const color = getComputedStyle(document.body).getPropertyValue('--sala').trim();
  document.querySelector('meta[name="theme-color"]').content = color;
}

// Los pisos van de arriba hacia abajo, igual que se ven en el cubo.
function armarPisos() {
  const n = partida.n;
  const caja = $('pisos');
  caja.dataset.n = n;
  caja.style.setProperty('--n', n);
  caja.innerHTML = '';
  botones = [];
  for (let y = n - 1; y >= 0; y--) {
    const piso = document.createElement('div');
    piso.className = 'piso';
    piso.innerHTML = `<h2>${NOMBRES_PISO[n][y]}</h2><div class="rejilla"></div>`;
    for (let k = 0; k < n * n; k++) {
      const i = y * n * n + k;
      const b = document.createElement('button');
      b.type = 'button';
      b.dataset.i = i;
      b.tabIndex = k === 0 ? 0 : -1;
      piso.lastChild.append(b);
      botones[i] = b;
    }
    caja.append(piso);
  }
}

function apuntar(i) {
  const vale = i !== null && puedeJugar() && partida.celdas[i] === null;
  escena.apuntar(vale ? i : null, vale ? partida.turno : null);
  $('lienzo').classList.toggle('apunta', vale);
  botones.forEach((b, k) => b.classList.toggle('apuntada', vale && k === i));
}

const casillaDe = e => { const b = e.target.closest('.casilla'); return b ? Number(b.dataset.i) : null; };
$('pisos').addEventListener('click', e => { const i = casillaDe(e); if (i !== null) tocar(i); });
$('pisos').addEventListener('pointerover', e => { if (e.pointerType === 'mouse') apuntar(casillaDe(e)); });
$('pisos').addEventListener('pointerleave', () => apuntar(null));
$('pisos').addEventListener('focusin', e => { if (e.target.matches(':focus-visible')) apuntar(casillaDe(e)); });
$('pisos').addEventListener('focusout', () => apuntar(null));
$('pisos').addEventListener('keydown', e => {
  const i = casillaDe(e);
  const n = partida.n;
  const [x, z, y] = [i % n, Math.floor(i / n) % n, Math.floor(i / (n * n))];
  const a = { ArrowLeft: [x - 1, z, y], ArrowRight: [x + 1, z, y], ArrowUp: [x, z - 1, y], ArrowDown: [x, z + 1, y], PageUp: [x, z, y + 1], PageDown: [x, z, y - 1] }[e.key];
  if (!a) return;
  e.preventDefault();
  if (a.some(v => v < 0 || v >= n)) return;
  const destino = botones[a[0] + n * a[1] + n * n * a[2]];
  botones[i].tabIndex = -1;
  destino.tabIndex = 0;
  destino.focus();
});

$('deshacer').onclick = () => {
  partida = deshacer(partida, contraPC() ? 2 : 1);
  pintar();
};
$('pista').onclick = async () => {
  const esta = partida;
  $('pista').disabled = true;
  const i = await pensar('dificil');
  if (partida !== esta || !enJuego) return;
  $('pista').disabled = false;
  escena.sugerir(i);
  botones.forEach((b, k) => b.classList.toggle('sugerida', k === i));
};
$('separar').onclick = () => {
  separado = !separado;
  escena.separar(separado);
  $('separar').lastElementChild.textContent = separado ? 'Juntar pisos' : 'Separar pisos';
};
$('centrar').onclick = () => escena.centrar();
$('otra').onclick = nuevaRonda;

$('sonido').onclick = () => { ajustes.sonido = !ajustes.sonido; guardar(); pintarSonido(); };
function pintarSonido() {
  sonido.activar(ajustes.sonido);
  $('sonido').setAttribute('aria-pressed', ajustes.sonido);
  $('sonido').querySelector('use').setAttribute('href', ajustes.sonido ? '#i-sonido' : '#i-mudo');
}

// --- Menú: el cubo muestra solo los tipos de línea que valen ---
const DEMOS = [
  { texto: 'Línea en un mismo piso', celdas: [18, 22, 26] },
  { texto: 'Línea de arriba a abajo', celdas: [6, 15, 24] },
  { texto: 'Diagonal que baja por los pisos', celdas: [8, 14, 20], jugador: 1 },
];
let relojDemo = 0;

function demo(k = 0, puestas = 0) {
  clearTimeout(relojDemo);
  const { texto, celdas, jugador = 0 } = DEMOS[k];
  const p = crear({});
  celdas.slice(0, puestas).forEach(i => { p.celdas[i] = jugador; });
  if (puestas === 3) p.lineas = [{ jugador, celdas }];
  $('estado').textContent = texto;
  escena.mostrar(p);
  const sigue = puestas < 3 ? [k, puestas + 1, 480] : [(k + 1) % DEMOS.length, 0, 2600];
  relojDemo = setTimeout(() => demo(sigue[0], sigue[1]), sigue[2]);
}

function abrirMenu() {
  enJuego = false;
  document.body.dataset.pantalla = 'menu';
  $('final').hidden = true;
  // El texto de ejemplo cambia solo: que el lector de pantalla no lo repita.
  $('estado').setAttribute('aria-live', 'off');
  ponerFondo('menu');
  escena.centrar();
  escena.girarSolo(true);
  demo();
}

function revisarMenu() {
  $('campo-nivel').hidden = $('menu').elements.rival.value !== 'pc';
  $('campo-centro').hidden = $('menu').elements.juego.value === 'cuatro';
}

$('menu').addEventListener('change', revisarMenu);
$('menu').addEventListener('submit', e => {
  e.preventDefault();
  const f = $('menu').elements;
  Object.assign(ajustes, { rival: f.rival.value, nivel: f.nivel.value, juego: f.juego.value, amenazas: f.amenazas.checked, centro: f.centro.checked });
  guardar();
  clearTimeout(relojDemo);
  enJuego = true;
  empieza = 0;
  rondas = Array(contraPC() ? 2 : Number(ajustes.rival)).fill(0);
  document.body.dataset.pantalla = 'juego';
  scrollTo(0, 0);
  $('estado').setAttribute('aria-live', 'polite');
  escena.centrar();
  nuevaRonda();
});
$('abrir-menu').onclick = abrirMenu;

for (const campo of ['rival', 'nivel', 'juego']) $('menu').elements[campo].value = ajustes[campo];
for (const campo of ['amenazas', 'centro']) $('menu').elements[campo].checked = ajustes[campo];
revisarMenu();
pintarSonido();
abrirMenu();

window.gato = { escena, get partida() { return partida; } };
