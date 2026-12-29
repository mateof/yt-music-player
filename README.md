# YT Music Player

Cliente web instalable (PWA) para YouTube Music con tu propio servidor: biblioteca, podcasts, descargas al
servidor, modo sin conexión y apps Subsonic. React + TypeScript, interfaz con temas y efectos, en
**español, inglés y gallego**.
Necesita el backend [yt-music-player-server](https://github.com/mateof/yt-music-player-server) **v1.2.0 o superior**;
las funciones marcadas con *(servidor 1.3)* solo aparecen si el servidor las anuncia en `/api/health`.

**Demo:** [https://mateof.github.io/yt-music-player/](https://mateof.github.io/yt-music-player/)

| Escritorio | Móvil |
|---|---|
| ![Inicio](public/screenshots/wide-home.png) | ![Ahora suena](public/screenshots/narrow-now-playing.png) |

## Idiomas

- **Español de España** (por defecto), **English** y **Galego**. Se elige según el idioma del navegador y se
  cambia en Ajustes → Apariencia → Idioma. Fechas, números, tamaños y duraciones se formatean con `Intl`
  según el idioma; `<html lang>` y el título de la pestaña se actualizan.
- Textos en `src/i18n/locales/<idioma>/<espacio>.json` (i18next + react-i18next, claves tipadas a partir del
  español). `npm run check:i18n` (también en `npm run lint` y en CI) comprueba que los tres idiomas tienen
  las mismas claves y variables.

## Diseño

- **Temas**: modo Sistema / Claro / Oscuro y paletas YT Rojo, Océano, Bosque, Atardecer, Violeta, Rosa,
  **AMOLED negro** y **Alto contraste**. Sin parpadeo al cargar (script mínimo en `index.html`).
- **Color dinámico**: tiñe la interfaz con el color dominante de la carátula que suena.
- Barra lateral en escritorio y barra de pestañas en móvil, cabecera con cristal que se compacta al hacer scroll
  (scroll-driven animations), reproductor flotante con *glassmorphism*.
- **Ahora suena** a pantalla completa con fondo animado desenfocado de la carátula, letra sincronizada, cola,
  ecualizador y **visualizador de audio**.
- **Aspectos del reproductor**: 18 skins para Ahora suena (tocadiscos, casete, CD portátil, mesas de DJ, vídeo en
  rojo, streaming en verde…) que cambian también los controles y la cola. Se eligen con el botón de la paleta o en
  Ajustes → Apariencia. En móviles en horizontal se usa siempre la carátula.
- Transiciones entre vistas con **View Transitions**, animaciones escalonadas, skeletons, diálogos y menús
  nativos (`<dialog>`, `popover`), toasts accesibles. Todo respeta `prefers-reduced-motion` y se puede
  desactivar en Ajustes → Apariencia → Efectos visuales.
- Tokens de diseño en CSS (`src/styles/tokens.css`, OKLCH + `light-dark()`), consumidos desde Tailwind.
  Tipografías variables autoalojadas (Inter, Plus Jakarta Sans).

## Funcionalidades

### Reproducción
- Un único reproductor para canciones de YouTube Music y pistas del servidor
- **Normalización de volumen** (datos de YouTube Music), **crossfade** de 0–12 s y **reproducción sin huecos**
- **Ecualizador de 10 bandas** con presets (Plano, Graves, Agudos, Voz, Rock, Pop, Electrónica, Acústico)
- **Saltar partes no musicales** (SponsorBlock)
- **Enviar a Chromecast / AirPlay** (Remote Playback API)
- Cola completa: reproducir a continuación, añadir, reordenar arrastrando o con botones/Alt+↑↓, quitar, vaciar
  y **guardar la cola como playlist**
- Radio, letras sincronizadas, Me gusta, temporizador de apagado, controles del sistema (Media Session)
- **Continuar en otro dispositivo**: cola, posición e historial se sincronizan con el servidor
- **Scrobbling** a ListenBrainz y Last.fm
- **Connect** *(servidor 1.3)*: controla la reproducción de tus otros dispositivos (otra pestaña, el móvil, la
  app de Android) desde "Reproduciendo en…", transfiere la reproducción entre ellos y modo mando a distancia.
  El nombre del dispositivo se cambia en Ajustes.
- **Mini reproductor flotante** (Document Picture-in-Picture, en Chrome/Edge de escritorio)
- **Velocidad de reproducción** 0,5–3× (recordada por podcast/episodio) y **saltar silencios**
- **Escuchar más tarde**: lista sincronizada entre dispositivos
- **Reproducción automática**: al acabar la cola (sin «repetir») sigue con canciones relacionadas con la
  última, como YouTube Music. Se activa o desactiva en la propia cola; no actúa en podcasts ni con la fiesta
- **Letras traducidas** en el propio navegador (Translator API y Language Detector, Chrome 138+) y
  **modo karaoke** a pantalla completa con resaltado progresivo y reducción de voz opcional
- **Despertador**: hora, días, playlist o mix y subida gradual del volumen. Funciona mientras la app esté
  abierta (puede mantener la pantalla encendida con Screen Wake Lock)

| Tecla | Acción |
|-------|--------|
| Espacio / K | Reproducir / pausar |
| ← / → | −/+ 10 s |
| Mayús + ← / → | Anterior / siguiente |
| ↑ / ↓ | Volumen |
| M | Silenciar |

### Descubrir
- **Búsqueda unificada** con sugerencias en vivo: mejor resultado, canciones, artistas, álbumes, playlists,
  vídeos, podcasts y episodios (con filtros)
- **Explorar**: novedades, tendencias, estados de ánimo y géneros, **listas de éxitos** por país
- Páginas de artista, álbum, playlist, podcast y canal
- **Tus mixes** *(servidor 1.3)*: En repetición, Redescubre, Descubre y "a esta hora", también en Inicio
- **Tu resumen anual** *(servidor 1.3)*: historias a pantalla completa con tus canciones, artistas, minutos y
  gráficos por meses y horas; se comparte como imagen
- **Reconocer canción** *(servidor 1.3)*: graba ~10 s con el micrófono y la busca en YouTube Music para
  reproducirla o añadirla a una playlist (nueva o existente). Requiere una clave de AcoustID: un administrador la
  pone en Ajustes → Servidor (servidor 1.3.2) o con `ACOUSTID_API_KEY`
- **Canciones relacionadas** al final de cada playlist, con «+» para añadirlas si la lista es tuya
- **Versiones de una canción** *(servidor 1.4.27)*: covers, remixes, directos, acústicas y karaoke, en la
  pestaña «Versiones» de «Ahora suena» y en el menú de cada canción
- **Modo fiesta** *(servidor 1.3)*: crea una fiesta, comparte el QR y los invitados proponen y votan
  canciones desde el móvil sin cuenta (`#/party/CÓDIGO?server=…`); la cola se reproduce sola por votos

### Biblioteca
- Playlists, Me gusta, **historial de YouTube Music** y "Escuchado recientemente" (en tu servidor)
- **Añadir a una playlist** desde el propio reproductor; se ve cuáles son tuyas y cuáles, de otros, admiten canciones
- Crear, **editar** (título, descripción, privacidad), **reordenar** y eliminar playlists; quitar canciones
- **Importar playlists** *(servidor 1.3)* de Spotify, Apple Music o texto/CSV (Exportify, TuneMyMusic):
  emparejado con progreso, revisión de coincidencias y creación en YouTube Music o descarga al servidor

### Servidor
- **Descargar al servidor** o **sincronizar** playlists (solo lo nuevo), con progreso
- **Programaciones**: descargas periódicas de playlists y de los últimos episodios de podcasts, con
  notificaciones por ntfy/Telegram
- Descargas locales con etiquetas ID3 y carátulas; ZIP; borrar
- **Apps Subsonic** (Symfonium, Feishin, DSub, Substreamer, Amperfy…): Ajustes → Apps de música. Con el
  servidor 1.3.2 también aparecen tus playlists de YouTube Music y «Me gusta», en streaming; con el 1.3.3, tus podcasts y
  canales (API de podcasts de Subsonic y carpeta «Podcasts y canales»)
- **Multiusuario**: cada usuario con su token, su sesión de YouTube Music, historial y scrobbling
- Aviso cuando caducan las cookies de YouTube Music; menú de cuenta con desconexión confirmada y "Deshacer"
- **M3U y RSS** *(servidor 1.3)*: descarga la playlist `.m3u8` (Jellyfin, Navidrome, Plex) o copia la URL del
  feed RSS de una carpeta para tu app de podcasts; la clave de los feeds se gestiona en Ajustes
- **Estado del servidor** *(servidor 1.3, administradores)*: versiones, disco, trabajos, errores recientes,
  actualizar yt-dlp y reiniciar, y **copias de seguridad** (crear, descargar, borrar y restaurar)
- **Passkeys** *(servidor 1.3)*: registra passkeys en Ajustes y entra con una en la pantalla de conexión, sin
  copiar el token

### Sin conexión
- Guarda canciones de YouTube o pistas del servidor en el dispositivo y reprodúcelas sin red
  (vista **Sin conexión** con espacio usado y borrado)
- También en la **app Android** (sin service worker: el reproductor lee la copia guardada directamente)
- **Podcasts y canales**: «Guardar los 3 últimos sin conexión» en la ficha, además de cada episodio desde su menú
- **Episodios con fecha, duración exacta y visualizaciones** (servidor 1.3.6) y descripción desplegable con «⌄»

## Conectar YouTube Music (cookies)

El servidor necesita las cookies de tu sesion de YouTube Music. Opciones, de mas a menos comoda:

1. **Extension [YT Music Player Connect](extension/README.md)** (Chrome, Edge, Firefox y Firefox para Android):
   inicia sesion en music.youtube.com y pulsa *Conectar con la extension* en el login. Se descarga desde la
   ultima Release.
2. **Movil sin extension propia**: Firefox para Android + complemento *Cookie-Editor* → Export JSON → pegar.
3. **Escritorio**: DevTools → Application → Cookies → copiar, o copiar los headers de una peticion.

Consejo: inicia sesion en una ventana privada, copia las cookies y cierra la ventana sin cerrar sesion; asi
duran mucho mas. Una web no puede iniciar sesion en Google y "devolver" las cookies por si sola (politica
de mismo origen y cookies `HttpOnly`), por eso hace falta la extension.

El icono de la persona abre el menu de cuenta; desconectar pide confirmacion y, con el backend 1.2 o
superior, se puede restaurar la sesion anterior.

## Instalar como app (PWA)

- Botón **Instalar app** en la cabecera y en Ajustes → App (Chrome/Edge en escritorio y Android).
- iPhone/iPad: Safari → Compartir → **Añadir a pantalla de inicio**. Safari en Mac: Archivo → Añadir al Dock.
- Firefox de escritorio no permite instalar webs.
- Accesos directos (Buscar, Biblioteca, Descargas, Explorar), capturas para la instalación enriquecida, ventana
  sin bordes (`window-controls-overlay`) y *share target*: en Android, **Cookie-Editor → Compartir →
  YT Music Player** abre el login con las cookies pegadas.
- `npm run check:pwa` valida el manifest, iconos, capturas y service worker del build (se ejecuta en CI).

## App Android (Capacitor)

App nativa (`io.github.mateof.ytmusicplayer`) que empaqueta este mismo frontend. El APK se adjunta a cada
GitHub Release (`yt-music-player-<versión>.apk`, o `-debug.apk` si el repo no tiene secretos de firma).

- **Iniciar sesión con Google**: en el login aparece como opción principal. Abre una pantalla nativa con la
  web de Google → music.youtube.com; al detectar la sesión (`SAPISID` / `__Secure-3PAPISID`) la app lee las
  cookies de `music.youtube.com` (incluidas las `HttpOnly`) y las envía a `POST /api/auth/login` igual que la
  extensión. Esa pantalla corre en un proceso aparte con su propio almacén de WebView y, al terminar, se
  borran sus cookies y datos sin cerrar sesión en Google (configurable con
  `plugins.YtLogin.clearCookiesAfterLogin` en `capacitor.config.ts`). Las cookies no se escriben nunca en logcat
  (`loggingBehavior: 'none'`).
  Google bloquea a veces el login en WebViews ("Este navegador o esta aplicación pueden no ser seguros"); la
  pantalla se presenta como Chrome para Android (user-agent sin `; wv`, Client Hints de Chrome y sin cabecera
  `X-Requested-With`), pero si Google la rechaza en tu cuenta usa la extensión o pega las cookies.
  Custom Tabs no sirve: no permite leer cookies. Las *passkeys* pueden no funcionar ahí; usa contraseña.
- **Segundo plano**: servicio en primer plano con MediaSession
  ([`@capgo/capacitor-media-session`](https://github.com/Cap-go/capacitor-media-session)): controles en la
  notificación, pantalla de bloqueo y auriculares. Si el fabricante mata apps en segundo plano, desactiva la
  optimización de batería para la app.
- **Actualizaciones**: al abrirse (y cada 6 h) la app consulta la última GitHub Release; si hay una versión
  nueva muestra un aviso, descarga el APK y abre el instalador de Android (la primera vez pide el permiso
  *Instalar apps desconocidas*). También en Ajustes → App → *Buscar actualizaciones*. Antes de instalar se
  comprueba que el APK es más nuevo y está firmado con la misma clave: **solo funciona con APKs de release
  firmados** (ver *Firma del APK de release*); los `-debug.apk` de la CI llevan una clave distinta en cada
  compilación y Android no deja instalarlos encima.
- **Auriculares**: al desconectar unos auriculares Bluetooth o de cable la música se pausa
  (`ACTION_AUDIO_BECOMING_NOISY`) en vez de seguir por el altavoz.
- **Servidor**: se configura en Ajustes como en la web. La app se sirve desde `http://localhost`, así que un
  backend `http://` en la LAN funciona (tráfico en claro permitido en `network_security_config.xml`, que no
  admite rangos de IP; fuera de casa usa HTTPS). Sin service worker ni modo sin conexión dentro de la app.

### Compilar

Requiere JDK 21 (o 17) y el Android SDK (`ANDROID_HOME` o `android/local.properties` con `sdk.dir=...`).

```bash
npm run build:android          # tsc + vite build --mode capacitor (base ./, sin SW) + cap sync android
cd android && ./gradlew assembleDebug   # → android/app/build/outputs/apk/debug/app-debug.apk
npm run android:open           # abrir en Android Studio
```

La versión (`versionName`/`versionCode`) sale de `package.json`. Iconos y splash se generan desde
`android/assets-src/` con `npx @capacitor/assets generate --android --assetPath android/assets-src
--iconBackgroundColor '#141012' --splashBackgroundColor '#141012' --splashBackgroundColorDark '#141012'`.
El workflow `Android` compila el APK en cada PR.

### Firma del APK de release

```bash
keytool -genkeypair -v -keystore yt-music-player.keystore -alias ytmusicplayer \
  -keyalg RSA -keysize 4096 -validity 10000
base64 -w0 yt-music-player.keystore > keystore.b64   # macOS: base64 -i yt-music-player.keystore
```

Secretos del repositorio (Settings → Secrets and variables → Actions):

| Secreto | Valor |
|---------|-------|
| `ANDROID_KEYSTORE_BASE64` | contenido de `keystore.b64` |
| `ANDROID_KEYSTORE_PASSWORD` | contraseña del keystore |
| `ANDROID_KEY_ALIAS` | `ytmusicplayer` (el alias usado) |
| `ANDROID_KEY_PASSWORD` | contraseña de la clave |

Guarda el keystore fuera del repo: sin él no se pueden publicar actualizaciones instalables encima de la
versión anterior. En local, exporta `ANDROID_KEYSTORE_FILE` y las tres variables anteriores y ejecuta
`./gradlew assembleRelease`.

## Configuración

Ajustes → Conexión:

- **URL del servidor**, p. ej. `https://musica.midominio.com`.
- **Token de acceso**: el `API_TOKEN` del servidor (administrador) o el token de tu usuario.

### HTTPS y contenido mixto

Desde GitHub Pages (`https://…`) el navegador bloquea un backend `http://…`. Publica el backend con HTTPS
(Caddy, Traefik, Nginx Proxy Manager, Cloudflare/Tailscale) o sirve `dist/` por HTTP en tu red.

## Desarrollo

```bash
npm install
npm run dev        # http://localhost:5174/yt-music-player/
npm run build      # tsc + vite build -> dist/
npm run lint       # ESLint + claves de traducción
npm run check:pwa  # tras el build
```

## Versiones y despliegue

- Cada PR ejecuta `CI` (lint, claves de traducción, type-check, build y comprobación PWA).
- Al mezclar en `main`, `Deploy to GitHub Pages` publica la web y, si la versión de `package.json` es nueva,
  crea el tag `v<versión>` y la GitHub Release.

## Tecnologías

React 18, TypeScript, Vite, Tailwind CSS (sobre tokens CSS), React Router (HashRouter), Axios,
i18next + react-i18next, vite-plugin-pwa (service worker propio con Workbox), lucide-react, qrcode.

## Licencia

MIT
