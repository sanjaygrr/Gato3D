let ctx = null;
let activo = true;

function golpe(frecuencia, cuando = 0, largo = 0.16, tipo = 'sine', volumen = 0.22) {
  const t = ctx.currentTime + cuando;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = tipo;
  o.frequency.setValueAtTime(frecuencia * 1.5, t);
  o.frequency.exponentialRampToValueAtTime(frecuencia, t + 0.03);
  g.gain.setValueAtTime(volumen, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + largo);
  o.connect(g).connect(ctx.destination);
  o.start(t);
  o.stop(t + largo);
}

function listo() {
  if (!activo) return false;
  ctx ??= new AudioContext();
  if (ctx.state === 'suspended') ctx.resume();
  return true;
}

export const sonido = {
  activar(si) { activo = si; },
  ficha(jugador) { if (listo()) golpe([330, 262, 392][jugador], 0.2, 0.14, 'triangle'); },
  linea() { if (listo()) [523, 659, 784].forEach((f, k) => golpe(f, 0.45 + k * 0.09, 0.3)); },
  gana() { if (listo()) [523, 659, 784, 1047].forEach((f, k) => golpe(f, 0.5 + k * 0.11, 0.45)); },
  pierde() { if (listo()) [392, 330, 262].forEach((f, k) => golpe(f, 0.5 + k * 0.15, 0.4)); },
};
