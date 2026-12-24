import test from 'node:test';
import assert from 'node:assert/strict';
import { crear, lineasDe, jugar, deshacer, libres, elegir, analizar } from '../js/motor.js';

const semilla = numero => () => ((numero = (numero * 1664525 + 1013904223) >>> 0) / 2 ** 32);
const jugarPartida = (a, b, opciones, seed) => {
  let p = crear(opciones), r = semilla(seed);
  while (!p.fin) p = jugar(p, elegir(p, p.turno === 0 ? a : b, r));
  return p.fin.ganadores;
};

test('conteo de líneas', () => {
  assert.equal(lineasDe(3, true).length, 49);
  assert.equal(lineasDe(3, false).length, 36);
  assert.equal(lineasDe(4, false).length, 76);
});

test('cuenta líneas múltiples e inmutabilidad', () => {
  let p = crear({ centro: true });
  // 0 completa las rectas x y z que se cruzan ahí.
  for (const i of [1, 9, 2, 10, 3, 12, 6, 14]) p = jugar(p, i);
  const antes = p.celdas.slice();
  const q = jugar(p, 0);
  assert.equal(q.lineas.filter(l => l.jugador === 0).length, 2);
  assert.deepEqual(p.celdas, antes);
  assert.notEqual(q.celdas, p.celdas);
});

test('deshacer recompone estado y la celda cerrada no se puede usar', () => {
  let p = crear();
  assert.throws(() => jugar(p, 13));
  p = jugar(jugar(p, 0), 1);
  const q = deshacer(p, 1);
  assert.deepEqual(q.historial, [0]);
  assert.equal(q.turno, 1);
  assert.deepEqual(libres(q).includes(1), true);
});

test('fin de línea y empate por puntos', () => {
  let p = crear({ centro: true });
  for (const i of [0, 3, 1, 4, 2]) p = jugar(p, i);
  assert.deepEqual(p.fin, { ganadores: [0] });
  // Al llenar el tablero en puntos siempre entrega el/los máximos.
  p = crear({ modo: 'puntos' });
  for (const i of libres(p).slice()) p = jugar(p, i);
  assert.ok(p.fin && p.fin.ganadores.length >= 1);
});

test('elegir siempre devuelve una celda legal y normal gana o bloquea inmediato', () => {
  for (const nivel of ['facil', 'normal', 'dificil']) {
    const p = jugar(crear({ centro: true }), 0);
    const i = elegir(p, nivel, semilla(3));
    assert.equal(p.celdas[i], null);
  }
  let p = crear({ centro: true });
  for (const i of [0, 3, 1, 4]) p = jugar(p, i);
  assert.equal(elegir(p, 'normal', semilla(1)), 2);
  p = crear({ centro: true });
  for (const i of [0, 3, 11, 4]) p = jugar(p, i);
  assert.equal(elegir(p, 'normal', semilla(1)), 5);
});

test('parte quien corresponde y deshacer lo respeta', () => {
  let p = crear({ empieza: 1 });
  p = jugar(jugar(p, 0), 1);
  assert.equal(p.celdas[0], 1);
  assert.equal(deshacer(p, 2).turno, 1);
});

test('difícil encuentra una victoria forzada con doble amenaza', () => {
  // Con el centro abierto, quien lo toma primero gana siempre.
  const p = jugar(jugar(crear({ centro: true }), 13), 0);
  assert.ok(analizar(p, 2000, semilla(1)).valor > 5e5);
});

test('todos los niveles terminan partidas legales en todos los modos', () => {
  for (const n of [3, 4]) for (const modo of ['linea', 'puntos']) for (const jugadores of [2, 3]) {
    for (const nivel of ['facil', 'normal']) {
      const r = semilla(n * 10 + jugadores);
      let p = crear({ n, modo, jugadores });
      while (!p.fin) p = jugar(p, elegir(p, nivel, r));
    }
    const i = elegir(crear({ n, modo, jugadores }), 'dificil', semilla(2));
    assert.ok(i >= 0);
  }
});

test('difícil respeta el tope de tiempo en el cubo de 4', () => {
  let p = crear({ n: 4 });
  const r = semilla(5);
  for (let k = 0; k < 8; k++) p = jugar(p, elegir(p, 'normal', r));
  const t = performance.now();
  elegir(p, 'dificil', r);
  assert.ok(performance.now() - t < 900);
});

test('normal le gana a fácil', () => {
  for (const opciones of [{}, { modo: 'puntos' }, { n: 4 }]) {
    let gana = 0;
    let pierde = 0;
    for (let i = 0; i < 40; i++) {
      const lado = i % 2;
      const g = jugarPartida(lado ? 'facil' : 'normal', lado ? 'normal' : 'facil', opciones, i);
      if (g.length === 1) g[0] === lado ? gana++ : pierde++;
    }
    assert.ok(gana > pierde * 2, `${JSON.stringify(opciones)}: ${gana} a ${pierde}`);
  }
});
