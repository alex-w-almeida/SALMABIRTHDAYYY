# For Salma 🦋

Regalo de cumpleaños (29 de noviembre). HTML + CSS + JS puros, listo para GitHub Pages, igual que el de Fatma.

## Cómo funciona

1. **Juego retro**: la mariposa morada se mueve arrastrando el dedo (con mouse sigue el cursor; también flechas del teclado).
   Escapa de 20 redes que vienen de izquierda a derecha; la red 21 es gigante y siempre la atrapa.
   Una sola vida: si la atrapan antes, vuelve a empezar desde 0.
2. Pantalla se cierra con píxeles negros → se abre el **pastel** (tema conejito). Velas de dos en dos, la 21 es la grande. Luego soplar.
3. Aparece el **gatito pixel** con la carta en la boca → al tocarlo se abre la **carta en darija (árabe de Marruecos)**.
4. Al doblar la carta sale el **mensaje final** y el botón **PLAY AGAIN**.

## Qué editar y dónde

| Qué | Archivo | Busca |
|---|---|---|
| **La carta (darija)** | `index.html` | `CARTA EN DARIJA` |
| Mensaje final | `index.html` | `mensaje final` |
| Textos del pastel | `script.js` | `setHint(` |
| Dificultad (velocidad / frecuencia de redes) | `script.js` | `function spawnNet` y `spawnT =` |
| Colores | `style.css` | `:root` |

## Probar en tu PC

```
python -m http.server 8000
```
Luego entra a `http://localhost:8000`.

Atajos de prueba (no los vas a necesitar normalmente): `#dev-game` (mariposa invencible),
`#dev-cake`, `#dev-cake-full`, `#dev-letter`, `#dev-final`.

## Publicar en GitHub Pages

1. Crea un repositorio público y sube estos archivos.
2. Settings → Pages → Branch: `main` / root → Save.

## Música
- **Durante el juego:** canción arcade hecha con código (WebAudio), suave y en bucle. Se edita en `Music` dentro de `script.js` (la melodía es la lista `MEL`).
- **Pastel → carta:** `salmasong1.mp3` empieza al abrirse el pastel y se apaga con un desvanecido al tocar al gatito. Debe quedarse en la misma carpeta que `index.html` al subirlo a GitHub.

## Dificultad
- **1ª partida:** modo imposible — siempre la atrapan (a partir de la red 14 sale una red cazadora que no falla).
- **2ª partida en adelante:** se puede ganar, con dificultad media. En la pantalla de CAUGHT aparece su récord (BEST).
- Se ajusta en `spawnNet` y en el bloque `spawnT = hard ? … : …` de `script.js`.
