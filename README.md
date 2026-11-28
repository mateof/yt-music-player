# YT Music Player

Cliente web instalable (PWA) para YouTube Music con tu propio servidor: biblioteca, podcasts, descargas al
servidor, modo sin conexión y apps Subsonic. React + TypeScript, interfaz con temas y efectos.
Necesita el backend [yt-music-player-server](https://github.com/mateof/yt-music-player-server) **v1.2.0 o superior**.

**Demo:** [https://mateof.github.io/yt-music-player/](https://mateof.github.io/yt-music-player/)

| Escritorio | Móvil |
|---|---|
| ![Inicio](public/screenshots/wide-home.png) | ![Ahora suena](public/screenshots/narrow-now-playing.png) |

## Diseño

- **Temas**: modo Sistema / Claro / Oscuro y paletas YT Rojo, Océano, Bosque, Atardecer, Violeta, Rosa,
  **AMOLED negro** y **Alto contraste**. Sin parpadeo al cargar (script mínimo en `index.html`).
- **Color dinámico**: tiñe la interfaz con el color dominante de la carátula que suena.
- Barra lateral en escritorio y barra de pestañas en móvil, cabecera con cristal que se compacta al hacer scroll
  (scroll-driven animations), reproductor flotante con *glassmorphism*.
- **Ahora suena** a pantalla completa con fondo animado desenfocado de la carátula, letra sincronizada, cola,
  ecualizador y **visualizador de audio**.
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

### Biblioteca
- Playlists, Me gusta, **historial de YouTube Music** y "Escuchado recientemente" (en tu servidor)
- Crear, **editar** (título, descripción, privacidad), **reordenar** y eliminar playlists; quitar canciones

### Servidor
- **Descargar al servidor** o **sincronizar** playlists (solo lo nuevo), con progreso
- **Programaciones**: descargas periódicas de playlists y de los últimos episodios de podcasts, con
  notificaciones por ntfy/Telegram
- Descargas locales con etiquetas ID3 y carátulas; ZIP; borrar
- **Apps Subsonic** (Symfonium, Feishin, DSub, Substreamer, Amperfy…): Ajustes → Apps de música
- **Multiusuario**: cada usuario con su token, su sesión de YouTube Music, historial y scrobbling
- Aviso cuando caducan las cookies de YouTube Music; menú de cuenta con desconexión confirmada y "Deshacer"

### Sin conexión
- Guarda canciones de YouTube o pistas del servidor en el dispositivo y reprodúcelas sin red
  (vista **Sin conexión** con espacio usado y borrado)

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
npm run check:pwa  # tras el build
```

## Versiones y despliegue

- Cada PR ejecuta `CI` (type-check, build y comprobación PWA).
- Al mezclar en `main`, `Deploy to GitHub Pages` publica la web y, si la versión de `package.json` es nueva,
  crea el tag `v<versión>` y la GitHub Release.

## Tecnologías

React 18, TypeScript, Vite, Tailwind CSS (sobre tokens CSS), React Router (HashRouter), Axios,
vite-plugin-pwa (service worker propio con Workbox), lucide-react.

## Licencia

MIT
