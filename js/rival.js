import { elegir } from './motor.js';

onmessage = ({ data }) => postMessage({ id: data.id, i: elegir(data.partida, data.nivel) });
