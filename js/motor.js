// Motor puro: los jugadores se numeran desde 0.

const cacheLineas = new Map();

export function lineasDe(n, centro = true) {
  if (!Number.isInteger(n) || n < 2) throw new Error('n debe ser un entero mayor o igual a 2');
  const habilitaCentro = n % 2 === 0 ? true : Boolean(centro);
  const clave = `${n}:${habilitaCentro}`;
  if (cacheLineas.has(clave)) return cacheLineas.get(clave);

  const dentro = (x, y, z) => x >= 0 && x < n && y >= 0 && y < n && z >= 0 && z < n;
  const indice = (x, y, z) => x + n * z + n * n * y;
  const direcciones = [];
  for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) {
    if (dx === 0 && dy === 0 && dz === 0) continue;
    // Una orientación por recta: el primer componente distinto de cero es positivo.
    const primero = dx !== 0 ? dx : dy !== 0 ? dy : dz;
    if (primero > 0) direcciones.push([dx, dy, dz]);
  }
  const centroIndice = indice((n - 1) / 2, (n - 1) / 2, (n - 1) / 2);
  const resultado = [];
  for (const [dx, dy, dz] of direcciones) for (let x = 0; x < n; x++) for (let y = 0; y < n; y++) for (let z = 0; z < n; z++) {
    const antes = dentro(x - dx, y - dy, z - dz);
    const fin = dentro(x + (n - 1) * dx, y + (n - 1) * dy, z + (n - 1) * dz);
    if (antes || !fin) continue;
    const linea = Array.from({ length: n }, (_, paso) => indice(x + paso * dx, y + paso * dy, z + paso * dz));
    if (habilitaCentro || !linea.includes(centroIndice)) resultado.push(Object.freeze(linea));
  }
  const congelado = Object.freeze(resultado);
  cacheLineas.set(clave, congelado);
  return congelado;
}

function validarOpciones({ n = 3, jugadores = 2, modo = 'linea', centro = false, empieza = 0 } = {}) {
  if (!Number.isInteger(n) || n < 3 || n > 4) throw new Error('n debe ser 3 o 4');
  if (!Number.isInteger(jugadores) || jugadores < 2 || jugadores > 3) throw new Error('jugadores debe ser 2 o 3');
  if (modo !== 'linea' && modo !== 'puntos') throw new Error('modo inválido');
  if (!Number.isInteger(empieza) || empieza < 0 || empieza >= jugadores) throw new Error('empieza inválido');
  return { n, jugadores, modo, empieza, centro: n % 2 === 0 ? true : Boolean(centro) };
}

export function crear(opciones = {}) {
  const { n, jugadores, modo, centro, empieza } = validarOpciones(opciones);
  const celdas = Array(n ** 3).fill(null);
  if (!centro) celdas[(n ** 3 - 1) / 2] = -1;
  return { n, jugadores, modo, centro, empieza, celdas, turno: empieza, historial: [], puntos: Array(jugadores).fill(0), lineas: [], fin: null };
}

function comprobarPartida(p) {
  if (!p || !Number.isInteger(p.n) || !Array.isArray(p.celdas) || p.celdas.length !== p.n ** 3) throw new Error('partida inválida');
  if (p.fin) throw new Error('la partida ya terminó');
}

function finalDe(partida, lineasNuevas) {
  if (partida.modo === 'linea' && lineasNuevas.length) return { ganadores: [lineasNuevas[0].jugador] };
  if (!partida.celdas.some(celda => celda === null)) {
    if (partida.modo === 'linea') return { ganadores: [] };
    const maximo = Math.max(...partida.puntos);
    return { ganadores: partida.puntos.flatMap((puntos, jugador) => puntos === maximo ? [jugador] : []) };
  }
  return null;
}

export function jugar(partida, i) {
  comprobarPartida(partida);
  if (!Number.isInteger(i) || i < 0 || i >= partida.celdas.length) throw new Error('índice inválido');
  if (partida.celdas[i] !== null) throw new Error('celda ocupada o cerrada');
  const celdas = partida.celdas.slice();
  celdas[i] = partida.turno;
  const completas = lineasDe(partida.n, partida.centro)
    .filter(linea => linea.includes(i) && linea.every(celda => celdas[celda] === partida.turno));
  const nuevas = completas.map(celdasLinea => ({ jugador: partida.turno, celdas: [...celdasLinea] }));
  const puntos = partida.puntos.slice();
  puntos[partida.turno] += nuevas.length;
  const siguiente = {
    ...partida, celdas, historial: [...partida.historial, i], puntos,
    lineas: [...partida.lineas, ...nuevas], turno: (partida.turno + 1) % partida.jugadores
  };
  siguiente.fin = finalDe(siguiente, nuevas);
  return siguiente;
}

export function deshacer(partida, cuantas = 1) {
  if (!partida || !Array.isArray(partida.historial)) throw new Error('partida inválida');
  if (!Number.isInteger(cuantas) || cuantas < 1) throw new Error('cantidad inválida');
  const hasta = Math.max(0, partida.historial.length - cuantas);
  let nueva = crear(partida);
  for (const i of partida.historial.slice(0, hasta)) nueva = jugar(nueva, i);
  return nueva;
}

export function libres(partida) {
  if (!partida || !Array.isArray(partida.celdas)) throw new Error('partida inválida');
  return partida.celdas.flatMap((celda, i) => celda === null ? [i] : []);
}

// --- Rival ---
// La búsqueda juega y deshace sobre arreglos propios: copiar la partida en cada paso es muy lento.

const GANA = 1e6;
const PESOS = {
  linea: { 3: [0, 1, 7, 0], 4: [0, 1, 5, 22, 0] },
  puntos: { 3: [0, 2, 11, 100], 4: [0, 2, 8, 30, 100] },
};
const cachePorCelda = new Map();

function lineasPorCelda(n, centro) {
  const clave = `${n}:${centro}`;
  if (!cachePorCelda.has(clave)) {
    const mapa = Array.from({ length: n ** 3 }, () => []);
    lineasDe(n, centro).forEach((linea, k) => linea.forEach(i => mapa[i].push(k)));
    cachePorCelda.set(clave, mapa);
  }
  return cachePorCelda.get(clave);
}

class Mesa {
  constructor(p, yo) {
    this.n = p.n;
    this.jugadores = p.jugadores;
    this.porLinea = p.modo === 'linea';
    this.yo = yo;
    this.lineas = lineasDe(p.n, p.centro);
    this.porCelda = lineasPorCelda(p.n, p.centro);
    this.pesos = PESOS[p.modo][p.n];
    this.celdas = Array(p.celdas.length).fill(null);
    this.cuenta = this.lineas.map(() => [0, 0, 0]);
    this.valor = 0;
    this.libres = 0;
    p.celdas.forEach((v, i) => {
      if (v === null) this.libres++;
      else if (v === -1) this.celdas[i] = -1;
    });
    this.libres += p.historial.length;
    p.celdas.forEach((v, i) => { if (v >= 0 && v !== null) this.poner(i, v); });
  }

  // Lo que vale una línea: solo cuenta si es de un único jugador.
  valorLinea(k) {
    const [a, b, c] = this.cuenta[k];
    if ((a && b) || (a && c) || (b && c)) return 0;
    const peso = this.pesos[a + b + c];
    return this.cuenta[k][this.yo] ? peso : -peso;
  }

  cambiar(i, j, delta) {
    for (const k of this.porCelda[i]) {
      this.valor -= this.valorLinea(k);
      this.cuenta[k][j] += delta;
      this.valor += this.valorLinea(k);
    }
    this.libres -= delta;
  }
  poner(i, j) { this.celdas[i] = j; this.cambiar(i, j, 1); }
  sacar(i, j) { this.celdas[i] = null; this.cambiar(i, j, -1); }

  // Casillas donde j completa una línea al tiro.
  completa(j) {
    const salida = [];
    for (let k = 0; k < this.lineas.length; k++) {
      if (this.cuenta[k][j] !== this.n - 1) continue;
      const i = this.lineas[k].find(c => this.celdas[c] === null);
      if (i !== undefined && !salida.includes(i)) salida.push(i);
    }
    return salida;
  }

  hayLinea(i, j) { return this.porCelda[i].some(k => this.cuenta[k][j] === this.n); }

  vacias() {
    const salida = [];
    for (let i = 0; i < this.celdas.length; i++) if (this.celdas[i] === null) salida.push(i);
    return salida;
  }

  // Cuánto se juega en una casilla, para mirar primero lo importante.
  interes(i) {
    let total = 0;
    for (const k of this.porCelda[i]) {
      const c = this.cuenta[k];
      const m = Math.max(c[0], c[1], c[2]);
      if (c[0] + c[1] + c[2] === m) total += this.pesos[m + 1] || 60;
    }
    return total;
  }
}

class SinTiempo extends Error {}

function mirar(m, turno, hondo, alfa, beta, paso, limite) {
  if (performance.now() > limite) throw new SinTiempo();
  if (!m.libres) return m.valor;
  const mio = turno === m.yo;
  const sigue = (turno + 1) % m.jugadores;
  let jugadas;

  if (m.porLinea) {
    if (m.completa(turno).length) return mio ? GANA - paso : paso - GANA;
    for (let d = 1; d < m.jugadores && !jugadas; d++) {
      const tapar = m.completa((turno + d) % m.jugadores);
      if (tapar.length) jugadas = tapar;
    }
    // Una respuesta obligada no gasta profundidad: así se ven las cadenas de amenazas.
    if (jugadas) hondo++;
  }
  if (hondo <= 0 || paso > 40) {
    if (!m.porLinea || paso > 40) return m.valor;
    // Al final solo se siguen las jugadas que amenazan.
    if (mio) alfa = Math.max(alfa, m.valor); else beta = Math.min(beta, m.valor);
    if (alfa >= beta) return m.valor;
    jugadas = m.vacias().filter(i => m.porCelda[i].some(k => {
      const c = m.cuenta[k];
      return c[turno] === m.n - 2 && c[0] + c[1] + c[2] === m.n - 2;
    }));
    if (!jugadas.length) return m.valor;
  }
  const quieta = hondo <= 0;
  jugadas ??= m.vacias();
  if (jugadas.length > 1) {
    jugadas = jugadas.map(i => [m.interes(i), i]).sort((a, b) => b[0] - a[0]).map(x => x[1]);
  }

  let mejor = quieta ? m.valor : mio ? -Infinity : Infinity;
  for (const i of jugadas) {
    m.poner(i, turno);
    let v;
    try { v = mirar(m, sigue, hondo - 1, alfa, beta, paso + 1, limite); } finally { m.sacar(i, turno); }
    if (mio) { mejor = Math.max(mejor, v); alfa = Math.max(alfa, v); }
    else { mejor = Math.min(mejor, v); beta = Math.min(beta, v); }
    if (alfa >= beta) break;
  }
  return mejor;
}

// Devuelve la mejor jugada y su valor; un valor cercano a GANA es una victoria forzada.
export function analizar(partida, ms = 650, azar = Math.random, tope = Infinity) {
  comprobarPartida(partida);
  const yo = partida.turno;
  const m = new Mesa(partida, yo);
  const limite = performance.now() + ms;
  let jugadas = m.vacias();
  if (m.porLinea) {
    const gano = m.completa(yo);
    if (gano.length) return { i: gano[0], valor: GANA, hondo: 1 };
    for (let d = 1; d < m.jugadores; d++) {
      const tapar = m.completa((yo + d) % m.jugadores);
      if (tapar.length) { jugadas = tapar; break; }
    }
  }
  let orden = jugadas.map(i => ({ i, valor: m.interes(i) + azar() })).sort((a, b) => b.valor - a.valor);
  let mejor = { ...orden[0], hondo: 0 };
  if (orden.length === 1) return mejor;
  try {
    for (let hondo = 1; hondo <= Math.min(m.libres, tope); hondo++) {
      let alfa = -Infinity;
      const vuelta = [];
      for (const { i } of orden) {
        m.poner(i, yo);
        let valor;
        try { valor = mirar(m, (yo + 1) % m.jugadores, hondo - 1, alfa, Infinity, 1, limite); } finally { m.sacar(i, yo); }
        // Con poda, un valor igual a alfa solo dice "no es mejor".
        vuelta.push({ i, valor: valor <= alfa ? -Infinity : valor });
        if (valor > alfa) alfa = valor;
      }
      // El orden es estable: las que no mejoran quedan como venían.
      orden = vuelta.sort((a, b) => (a.valor === b.valor ? 0 : b.valor - a.valor));
      mejor = { ...orden[0], hondo };
      if (Math.abs(mejor.valor) > GANA / 2) break;
    }
  } catch (e) {
    if (!(e instanceof SinTiempo)) throw e;
  }
  return mejor;
}

export function elegir(partida, nivel = 'normal', azar = Math.random) {
  comprobarPartida(partida);
  if (nivel === 'dificil') return analizar(partida, 650, azar).i;
  if (nivel !== 'normal' && nivel !== 'facil') throw new Error('nivel inválido');

  const facil = nivel === 'facil';
  if (!facil && partida.modo === 'puntos') return analizar(partida, 300, azar, 2).i;
  const yo = partida.turno;
  const m = new Mesa(partida, yo);
  const alguna = lista => lista[Math.floor(azar() * lista.length)];

  // Fácil a veces no ve la línea que tiene al frente.
  const mias = m.completa(yo);
  if (mias.length && (!facil || azar() < 0.8)) return alguna(mias);
  const ajenas = [];
  for (let d = 1; d < m.jugadores; d++) ajenas.push(...m.completa((yo + d) % m.jugadores));
  if (ajenas.length && (!facil || azar() < 0.45)) return alguna(ajenas);

  // El resto se decide mirando solo la jugada propia, con más o menos ruido.
  const ruido = facil ? 40 : 6;
  let mejor = null;
  for (const i of m.vacias()) {
    m.poner(i, yo);
    const valor = m.valor + azar() * ruido;
    m.sacar(i, yo);
    if (!mejor || valor > mejor.valor) mejor = { i, valor };
  }
  return mejor.i;
}
