<p align="center">
  <img src="src/assets/deagle-logo.png" alt="" width="160" />
</p>

<h1 align="center">Deagle Launcher</h1>

<p align="center">
  Launcher para jugar <b>Counter-Strike 1.6</b> y <b>Half-Life</b> en tu Mac con Apple Silicon, usando
  <a href="https://github.com/FWGS/xash3d-fwgs">Xash3D FWGS</a> y
  <a href="https://github.com/Velaron/cs16-client">cs16-client</a>.
  <br />
  <a href="https://github.com/matigodoy/deagle-launcher/releases/latest"><b>⬇ Descargar la última versión</b></a>
</p>

Instalás, elegís el juego y jugás: el launcher prepara el motor por vos, usa tu copia de Steam, te muestra los servidores argentinos en vivo, te deja armar tu mira antes de entrar y retoma la campaña de Half-Life donde la dejaste.

<table>
  <tr>
    <td align="center"><img src="docs/screenshots/jugar.png" alt="Counter-Strike: pestaña Jugar" width="200" /><br /><sub>Counter-Strike</sub></td>
    <td align="center"><img src="docs/screenshots/half-life.png" alt="Half-Life: pestaña Jugar" width="200" /><br /><sub>Half-Life</sub></td>
    <td align="center"><img src="docs/screenshots/servidores.png" alt="Explorador de servidores" width="200" /><br /><sub>Servidores en vivo</sub></td>
    <td align="center"><img src="docs/screenshots/mira.png" alt="Editor de mira" width="200" /><br /><sub>Editor de mira</sub></td>
  </tr>
</table>

<sub>Capturas con datos de ejemplo: los nombres, IPs y jugadores de los servidores son ficticios.</sub>

- [Para jugadores](#para-jugadores)
- [Para desarrolladores](#para-desarrolladores)
- [Aviso legal](#aviso-legal) · [Licencia](#licencia)

---

# Para jugadores

## Juegos

| | Counter-Strike 1.6 | Half-Life |
|---|---|---|
| **Necesitás** | Counter-Strike instalado en Steam | Half-Life instalado en Steam |
| **Solo** | Práctica con bots | La campaña, el Entrenamiento y tus partidas guardadas |
| **En línea** | Servidores en vivo: Argentina, Internet, historial y favoritos | Servidores en vivo: Internet, historial y favoritos |
| **Además** | Editor de mira y color del HUD | Dificultad de la campaña |
| **El launcher instala** | Xash3D FWGS y cs16-client | Xash3D FWGS (ya trae las librerías de Half-Life) |

Cada juego guarda su nombre de jugador, su historial y sus favoritos por separado. Las expansiones y los mods (Opposing Force, Blue Shift y demás) todavía no están.

## Qué necesitás

- Una Mac con **Apple Silicon** (M1 o posterior) y **macOS 11** o superior.
- **Counter-Strike** ([tienda](https://store.steampowered.com/app/10/CounterStrike/)) o **Half-Life** ([tienda](https://store.steampowered.com/app/70/HalfLife/)) **en Steam**, instalado. Con uno alcanza; con los dos, elegís cuál jugar. Deagle Launcher **no incluye ni descarga los juegos**: usa tu copia.

Nada más: el motor y cs16-client (el cliente de Counter-Strike) los instala el launcher.

## Descargar e instalar

1. Entrá a la [**última release**](https://github.com/matigodoy/deagle-launcher/releases/latest) y bajá el archivo `Deagle.Launcher_<versión>_aarch64.dmg` (sección *Assets*).
2. Abrí el `.dmg` y arrastrá **Deagle Launcher** a **Aplicaciones**.
3. **La primera vez macOS la va a bloquear**, porque la app no está firmada con una cuenta paga de Apple Developer. Para abrirla:
   - hacé **clic derecho sobre la app → Abrir → Abrir**, o
   - en **Ajustes del Sistema → Privacidad y seguridad**, tocá **Abrir igual**, o
   - desde la Terminal:
     ```bash
     xattr -dr com.apple.quarantine "/Applications/Deagle Launcher.app"
     ```

Si querés comprobar que el archivo es el original, cada release publica su **SHA-256**:

```bash
shasum -a 256 ~/Downloads/Deagle.Launcher_*_aarch64.dmg
```

## La primera vez

<img src="docs/screenshots/primera-vez.png" alt="Asistente de primera vez" width="280" align="right" />

El launcher te guía en dos pasos:

1. **Archivos del juego.** Busca tu Counter-Strike y tu Half-Life en Steam y los usa directamente, sin copiar nada.
   - Si tenés Steam pero ninguno instalado, los botones **Instalar Counter-Strike** / **Instalar Half-Life** abren la instalación; el launcher se da cuenta solo cuando termina.
   - Si tenés los archivos en otra carpeta (con `valve/` y, para Counter-Strike, `cstrike/`), elegila con *"Tengo los archivos en otra carpeta"*.
2. **Motor y cliente.** Tocá **Instalar automáticamente (≈21 MB)**. Baja Xash3D FWGS y cs16-client de sus páginas oficiales, verifica que los archivos no estén alterados y los instala. Con eso alcanza para los dos juegos: el motor ya trae lo que necesita Half-Life y cs16-client es el cliente de Counter-Strike.

Listo: **Ir al launcher**.

<br clear="right" />

## Cómo se usa

### Mis juegos
Arriba está la lista de juegos, como en el Steam de 2004. Elegí uno y todo lo de abajo cambia con él: cada juego tiene **su nombre de jugador, su historial de servidores y sus favoritos**. Doble clic lo abre directo en su menú. Si un juego dice *No disponible*, al seleccionarlo te explica qué le falta.

### Jugar: Counter-Strike
- **Tu nombre** y, si tenés más de una pantalla, el **monitor**.
- **Tus servidores:** tus favoritos y los últimos en los que jugaste, con mapa, jugadores y ping **en vivo**. Un clic elige uno, doble clic entra. Arranca elegido el último que usaste.
- **Jugar:** abre el juego en su menú de siempre.
- **Conectar:** entra directo al servidor elegido.
- **Práctica con bots:** una partida local con bots en un mapa al azar (🔀 cambia el mapa).

### Jugar: Half-Life
- **Partidas guardadas:** todas tus partidas con su captura, capítulo, fecha y tiempo de juego. Un clic elige una, doble clic la carga.
- **Continuar:** retoma la partida elegida (la más nueva, si no tocaste nada).
- **Nueva partida:** la campaña desde el principio, en **Fácil**, **Medio** o **Difícil**.
- **Multijugador:** vuelve al último servidor en el que jugaste (o a otro reciente, con el desplegable).
- **Entrenamiento:** el Hazard Course. **Abrir juego:** el menú de siempre.

Las partidas guardadas quedan en la carpeta del motor (`valve/save`), no en Steam: no se mezclan con las del Half-Life original.

Mientras jugás el launcher se minimiza y vuelve cuando cerrás el juego. La barra de abajo te dice en qué está.

### Servidores
- **Argentina** (Counter-Strike): más de 300 servidores argentinos con nombre, mapa, jugadores y ping **en vivo**.
- **Internet**, **Historial** (los que usaste en el juego) y **Favoritos**, propios de cada juego.
- **Buscador** por nombre, mapa o IP (por ejemplo `dust2` o `automix`), orden por jugadores, ping o nombre, y filtros para ocultar vacíos o llenos.
- Tocá un servidor para ver **quién está jugando**; doble clic o **Conectar** para entrar.
- ⭐ para guardarlo en favoritos. En **Favoritos** también podés pegar una IP (`203.0.113.10:27015` o `connect 203.0.113.10:27015`).
- **GameTracker** abre la ficha del servidor en el navegador.

### Mira (Counter-Strike)
Armá tu mira con **vista previa en vivo**: color, opacidad, largo, separación, grosor, borde, punto, forma de T y cuánto se abre al disparar (mantené **Disparar** para verlo). También podés editar la mira clásica de CS y el **color del HUD**. **Guardar en el juego** la aplica la próxima vez que abras el juego.

### Consola
Lo que el motor va escribiendo, **en vivo** y con sus colores: avisos en amarillo, errores en rojo. Al abrir el launcher muestra la última partida, útil si el juego se cerró de golpe. Tiene buscador, filtro **Solo avisos y errores**, **Copiar** y **Ver archivo**. Es de solo lectura: los comandos se escriben en la consola del juego (tecla ~).

### Ajustes (⚙)

<img src="docs/screenshots/ajustes.png" alt="Ajustes" width="280" align="right" />

Tema **Clásico** (estilo Steam 2004) o **Moderno**, modo de pantalla, resolución, **tamaño del HUD**, cantidad de bots, sonidos y volumen, minimizar al jugar, actualizaciones y **Créditos**.

<br clear="right" />

## Problemas comunes

| Me pasa que… | Qué hacer |
|---|---|
| macOS dice que la app "no se puede abrir" | Clic derecho → **Abrir** (ver [Descargar e instalar](#descargar-e-instalar)). |
| El HUD se ve muy chico | Ajustes → **Tamaño del HUD** → *Automático* o *Grande (2×)*. Pasa en pantallas Retina. |
| El juego abre en la pantalla de la Mac y no en mi monitor | Por ahora el motor siempre abre en la pantalla principal. Con el juego abierto, deslizá tres dedos en el trackpad (Mission Control) y arrastrá su ventana al otro monitor. |
| Counter-Strike se cierra solo a los pocos segundos | Revisá que **cs16-client** esté completo (Ajustes → **Cambiar instalación**) o reinstalá con *Instalar automáticamente*. Si sigue, copiá el error que muestra el launcher. |
| No suenan los botones | Ajustes → **Sonidos clásicos**. Los sonidos (y los íconos de la lista de juegos) salen de tu copia de Steam. |
| Half-Life dice *No disponible* | Faltan las librerías de Half-Life del motor: vienen con *Instalar automáticamente*. En una carpeta propia de Xash3D tienen que estar `valve/dlls` y `valve/cl_dlls`. |
| No aparece **Continuar** en Half-Life | Todavía no guardaste ninguna partida con este motor. Las de Steam no se comparten. |
| Quiero ver qué pasó en el juego | Pestaña **Consola**. El archivo está en `~/Library/Logs/com.mgodoy.deaglelauncher/game.log`. |

## Actualizar

- **El launcher:** cuando hay versión nueva te avisa (y aparece un punto en ⚙). Bajá el `.dmg` nuevo y reemplazá la app en Aplicaciones: **tus ajustes se conservan**.
- **El motor y cs16-client:** si usás la instalación automática, cuando salen versiones nuevas aparece un aviso con **Actualizar**, que las baja, las verifica y las instala conservando tu configuración. Si algo no anda, **Ajustes → Actualizaciones → Volver a la versión anterior** (y se puede deshacer).

## Desinstalar

1. Borrá **Deagle Launcher** de Aplicaciones.
2. Si querés borrar también sus datos (ajustes, motor instalado y registros):
   ```bash
   rm -rf ~/Library/Application\ Support/com.mgodoy.deaglelauncher ~/Library/Logs/com.mgodoy.deaglelauncher
   ```
   **Ojo:** con la instalación automática, ahí adentro están también tu configuración del juego y tus **partidas guardadas de Half-Life** (`installs/oficial/valve/save`). Copialas antes si las querés conservar.

Tus juegos de Steam no se tocan.

---

# Para desarrolladores

¿Querés sumar algo? Bienvenido. Esto es lo que necesitás para arrancar.

## Stack

- **[Tauri 2](https://tauri.app/)** (Rust) para la app nativa: procesos, archivos, red UDP, descargas.
- **React 19 + Vite + TypeScript** para la interfaz, con **Tailwind v4** y **[HeroUI v3](https://heroui.com/)**.

## Primeros pasos

Requisitos: [Rust](https://rustup.rs/) (stable), Node 20+ y las Xcode Command Line Tools.

```bash
git clone https://github.com/matigodoy/deagle-launcher.git
cd deagle-launcher
npm install
npm run tauri dev      # app nativa con recarga en caliente
```

Otros comandos:

```bash
npm run dev            # solo la interfaz en el navegador, con datos simulados
npx tsc --noEmit       # chequeo de tipos
cd src-tauri && cargo test
npm run tauri build    # .app y .dmg de release en src-tauri/target/release/bundle/
```

## Modo navegador (sin la app nativa)

Con `npm run dev` y `http://localhost:1420`, la interfaz usa una **simulación** de todo lo nativo ([`src/lib/platform.ts`](src/lib/platform.ts), `mockPlatform`): servidores falsos, instalación con progreso simulado, mira, Steam, etc. Sirve para trabajar la UI sin compilar Rust. Parámetros útiles en la URL:

| Parámetro | Simula |
|---|---|
| `?crash` | que el juego se cierra con error |
| `?steam=none` / `?steam=nocs` / `?steam=hl` | sin Steam / Steam sin ningún juego / Steam solo con Half-Life |
| `?nohl` / `?nocs` | una instalación donde Half-Life / Counter-Strike no se puede jugar |
| `?nosaves` / `?noservers` | Half-Life sin partidas guardadas / sin historial de servidores |
| `?onemonitor` | una sola pantalla (el selector de monitor se oculta) |
| `?installfail` | que falla la instalación automática |
| `?discord` | que hay una aplicación de Discord configurada (muestra su interruptor) |
| `?outdated` | que la instalación automática instala una versión vieja (para ver el aviso de actualización) |

Para empezar de cero en el navegador: `localStorage.clear()` en la consola. Los servidores de la simulación tienen nombres y jugadores inventados: no los muestres junto a nombres o IPs de servidores reales (por ejemplo en capturas).

## Estructura

```
docs/screenshots/            capturas del README (modo navegador, datos ficticios)
src/                         Interfaz (React)
  App.tsx                    fases: cargando → configuración → principal; detección de Steam e instalación
  components/
    SetupScreen.tsx          asistente de primera vez (archivos del juego + motor y cliente)
    MainScreen.tsx           juego seleccionado, pestañas Jugar / Servidores / Mira / Consola, lanzamiento y Discord
    GameList.tsx             lista "Mis juegos" (selector de juego)
    PlayActions.tsx          el home de cada juego: "Tus servidores" o partidas guardadas, y sus botones
    StatusBar.tsx            barra de estado inferior
    ServerBrowser.tsx        explorador de servidores, buscador, favoritos
    CrosshairEditor.tsx      editor de mira con vista previa
    ConsoleView.tsx          consola del motor en vivo (solo lectura)
    SettingsDrawer.tsx       ajustes, actualizaciones, créditos
    Credits.tsx · TitleBar.tsx · MonitorPicker.tsx
  lib/
    platform.ts              ÚNICO punto de contacto con Tauri (y su simulación)
    types.ts                 tipos compartidos con Rust y migración de ajustes
    games.ts                 juegos soportados y qué ofrece cada uno
    servers.ts               listas de servidores (Argentina, Internet) y utilidades
    crosshair.ts             modelo y geometría de la mira (réplica de cs16-client)
    updates.ts               chequeo de versiones contra GitHub
    console.ts               salida del motor (store, colores ANSI)
    sfx.ts · wav.ts          sonidos de la interfaz (decodificador WAV propio)
    presence.ts              texto de Discord Rich Presence
  themes/skins.css           tema clásico (estilo Steam 2004) sobre las clases de HeroUI

src-tauri/src/               App nativa (Rust)
  commands.rs                comandos que la interfaz llama con invoke()
  game.rs                    juegos, chequeo de la instalación, config.cfg (cvars), partidas guardadas, sonidos, versiones
  launch.rs                  argumentos del motor, lanzar xash3d, salida en vivo, evento al cerrar
  installer.rs               descarga + verificación SHA-256 + instalación del motor y cliente
  steam.rs                   detección de Steam, Counter-Strike (app 10) y Half-Life (app 70)
  a2s.rs                     consultas A2S a los servidores (info y jugadores)
  discord.rs                 Discord Rich Presence por IPC

servers/argentina.json       lista curada de servidores argentinos
```

## Cómo funciona

- **Interfaz ↔ Rust:** la UI nunca llama a Tauri directo, siempre a través de [`platform.ts`](src/lib/platform.ts). Si agregás un comando en Rust, sumalo en `commands.rs`, registralo en `lib.rs`, exponelo en la interfaz `Platform` y dale una versión simulada.
- **Juegos:** cada juego es una carpeta que el motor carga con `-game` (`cstrike`, `valve`). Están definidos en [`games.ts`](src/lib/games.ts) (qué ofrece cada uno en la interfaz) y en el enum `Game` de `game.rs` (su carpeta, su config, cuándo está listo). Counter-Strike necesita cs16-client; Half-Life, las librerías que trae el propio motor en `valve/dlls` y `valve/cl_dlls`.
- **Lanzar el juego:** `launch.rs` arma la línea de comandos de `xash3d` (`-game cstrike` o `-game valve`, modo de ventana, `-rodir` para los datos de Steam, `+connect`, `-dll @yapb +map … +yb_quota N` para bots; en Half-Life `+skill N … +newgame`, `+hazardcourse` o `+load <partida>`).
- **Partidas guardadas:** se leen de `valve/save/*.sav` en la carpeta de instalación (encabezado `JSAV`: mapa y tiempo de juego); el capítulo sale del mapa. El launcher nunca las modifica.
- **Sonidos e íconos:** se leen en el momento de la copia del juego del usuario (lista cerrada de rutas en `game.rs`); no se incluyen en la app ni en el repositorio. La salida va a un archivo de log, no a un pipe, para que el juego no muera si se cierra el launcher.
- **Datos del juego:** nunca se copian. Si vienen de Steam, el motor los lee en modo solo lectura con `-rodir` y escribe configs solo en la carpeta de instalación.
- **`config.cfg`:** el launcher solo escribe una lista cerrada de cvars (nombre, mira, HUD), con valores validados, con el juego cerrado y dejando antes una copia en `config.cfg.deagle.bak`.
- **Instalador:** baja las releases `continuous` oficiales y **no instala nada cuyo SHA-256 no coincida con el que publica GitHub**. Instala en `~/Library/Application Support/com.mgodoy.deaglelauncher/installs/oficial`, deja la versión anterior en `oficial.anterior` y lleva tus archivos (configs, historial, mapas descargados) a la nueva. "Volver a la versión anterior" intercambia las dos carpetas, así que siempre se puede deshacer. Cada instalación guarda su versión exacta en `deagle-install.json`, que es lo que usa el chequeo de actualizaciones.
- **Servidores:** los datos en vivo salen de **consultar cada servidor directamente** (protocolo A2S de Valve). No se leen datos de sitios de terceros.

## Tests

```bash
cd src-tauri && cargo test
```

Algunos tests tocan cosas reales y están marcados `#[ignore]`; se corren a mano:

```bash
cargo test live_query -- --ignored --nocapture          # A2S contra servidores reales (A2S_SERVERS="ip:puerto,…")
cargo test live_detect -- --ignored --nocapture         # detección de Steam en tu Mac
DEAGLE_GAME_DIR=<carpeta de Xash3D> cargo test real_saves -- --ignored --nocapture   # partidas guardadas reales
cargo test real_install -- --ignored --nocapture        # descarga e instalación reales desde GitHub
DEAGLE_PKG_DIR=<carpeta con los paquetes> cargo test extract_official -- --ignored
```

## Sumar servidores argentinos

La pestaña **Argentina** sale de [`servers/argentina.json`](servers/argentina.json). El launcher combina la copia incluida en la app con la de `main` en GitHub, así que **un PR mergeado llega a todos sin sacar versión nueva**.

```json
{ "address": "45.235.98.52:27038", "name": "PUBLICO III + RESPAWN · Nostalgia Gamers Argentina" }
```

Solo servidores **públicos** de Counter-Strike 1.6 que estén en Argentina.

## Publicar una release

1. Subí la versión en `package.json`, `package-lock.json`, `src-tauri/Cargo.toml` y `src-tauri/tauri.conf.json`.
2. `npx tsc --noEmit && (cd src-tauri && cargo test)`.
3. `npm run tauri build`. Si falla el paso del `.dmg` (`hdiutil`), puede quedar montada una imagen temporal `rw.*.dmg`: desmontá **solo esa** (`hdiutil info` para ver cuál) y volvé a compilar.
4. Commit, push y `gh release create vX.Y.Z "src-tauri/target/release/bundle/dmg/Deagle Launcher_X.Y.Z_aarch64.dmg"` con notas para jugadores y el SHA-256 del `.dmg`.

## Reglas del proyecto

Para que el proyecto pueda seguir público, hay límites que **no se cruzan**:

- **Nada de archivos de Valve** en el repo ni en la app (mapas, modelos, sonidos, texturas, íconos, `.res`). Se leen siempre desde la copia del usuario.
- **No descargar el juego** de sitios de terceros ni saltearse Steam.
- **No leer ni scrapear** sitios de terceros (por ejemplo GameTracker): solo enlazarlos.
- **Gratis**, sin funciones pagas (la licencia del Half-Life SDK que usa cs16-client lo exige).
- No usar "Counter-Strike" como nombre del producto ni logos de Valve o Steam.

## Ideas y pendientes

- Elegir monitor: depende de [FWGS PR #2848](https://github.com/FWGS/xash3d-fwgs/pull/2848) (cvar `vid_display` en `video.cfg`). El launcher ya lo detecta y escribe `vid_display` antes de abrir el juego.
- Más juegos del motor: expansiones y mods de Half-Life (Opposing Force, Blue Shift…). Cada juego se define en [`games.ts`](src/lib/games.ts) y en el enum `Game` de [`game.rs`](src-tauri/src/game.rs).
- Discord Rich Presence: el código está, falta el ID de la aplicación de Discord en [`discord.rs`](src-tauri/src/discord.rs).
- Firmar y notarizar la app con Apple Developer.

---

## Aviso legal

Deagle Launcher es un proyecto independiente y gratuito, **sin afiliación ni respaldo de Valve Corporation ni de Magnum Research**.

- Counter-Strike, Half-Life, Steam y sus logos son marcas registradas de Valve Corporation.
- Desert Eagle es una marca registrada de Magnum Research, Inc. "Deagle" se usa solo como apodo popular del arma dentro del juego.
- Este repositorio no contiene ni distribuye archivos del juego. El launcher solo lee los archivos de la copia de Steam de cada usuario, incluidos los sonidos de la interfaz y los íconos de la lista de juegos.
- Xash3D FWGS (GPL-3.0, con las librerías de Half-Life de hlsdk-portable bajo la licencia del Half-Life SDK), cs16-client (GPL-2.0+ con excepción para el motor de Half-Life, más la licencia del Half-Life SDK) y YaPB (MIT) son proyectos de terceros con sus propias licencias. El launcher no los incluye: los descarga de sus releases oficiales a pedido del usuario, o usa los que el usuario ya tiene.

## Licencia

Deagle Launcher es software libre bajo la [GNU General Public License v3.0](LICENSE) o posterior (`GPL-3.0-or-later`).
