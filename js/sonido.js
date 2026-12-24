let ctx = null;
let activo = true;

function golpe(frecuencia, cuando = 0, largo = 0.16, tipo = 'sawtooth', volumen = 0.13) {
  const t = ctx.currentTime + cuando;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = tipo;
  o.frequency.setValueAtTime(frecuencia * 1.5, t);
  o.frequency.exponentialRampToValueAtTime(frecuencia, t + 0.03);
  g.gain.setValueAtTime(volumen, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + largo);
  const filtro = ctx.createBiquadFilter();
  filtro.type = 'lowpass';
  filtro.Q.value = 6;
  filtro.frequency.setValueAtTime(frecuencia * 7, t);
  filtro.frequency.exponentialRampToValueAtTime(frecuencia * 1.2, t + largo);
  o.connect(filtro).connect(g).connect(ctx.destination);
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
  ficha(jugador) { if (listo()) golpe([220, 165, 262][jugador], 0, 0.28); },
  linea() { if (listo()) [523, 659, 784].forEach((f, k) => golpe(f, 0.45 + k * 0.09, 0.3)); },
  gana() { if (listo()) [523, 659, 784, 1047].forEach((f, k) => golpe(f, 0.5 + k * 0.11, 0.45)); },
  pierde() { if (listo()) [392, 330, 262].forEach((f, k) => golpe(f, 0.5 + k * 0.15, 0.4)); },
};
