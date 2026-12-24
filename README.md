# Gato 3D

El gato de siempre, pero en un cubo. Se juega en el navegador: https://sanjaygrr.github.io/Gato3D/

## Formas de jugar

- **Más líneas**: se llena el cubo de 3x3x3 y gana quien haga más líneas.
- **Primera línea**: el primero que hace una línea de 3 gana.
- **Cuatro pisos**: cubo de 4x4x4, gana la primera línea de 4.

Contra el computador (tres niveles) o de 2 a 3 personas en la misma pantalla. En el cubo de 3 la casilla del centro parte cerrada; se puede abrir en el menú.

## Controles

- Arrastrar gira el cubo, la rueda o dos dedos lo acercan.
- Se juega tocando una casilla del cubo o de los pisos dibujados al lado.
- Con teclado: Tab hasta un piso, flechas para moverse, AvPág y RePág para cambiar de piso, Enter para jugar.

## Correrlo en tu equipo

Usa módulos de JavaScript, así que necesita un servidor (abrir el archivo directo no funciona):

```bash
python3 -m http.server 8000
```

Pruebas del motor, con Node 20 o superior:

```bash
node --test pruebas/*.mjs
```

## Archivos

- `js/motor.js`: reglas y rival. No toca la pantalla.
- `js/rival.js`: corre el rival en un worker.
- `js/escena.js`: los cubos en three.js.
- `js/principal.js`: menú, turnos y pisos.
- `vendor/`: three.js 0.188 reducido a lo que se usa (MIT) y la tipografía Gabarito (OFL).

Licencia MIT.
