# YouTube Music Player

Cliente web (PWA) para reproducir musica de YouTube Music. Interfaz moderna con React y TypeScript.
Necesita el backend [yt-music-player-server](https://github.com/mateof/yt-music-player-server) **v1.1.0 o superior**.

## Demo

[https://mateof.github.io/yt-music-player/](https://mateof.github.io/yt-music-player/)

## Funcionalidades

### Reproductor
- Un unico reproductor para canciones de YouTube Music y archivos locales del servidor
- Modo pantalla completa con pestañas **Reproduciendo / Cola / Letra**
- Cola de reproduccion completa:
  - Al pulsar una cancion, la lista en la que esta (busqueda, playlist, album, podcast, canal...) pasa a ser la cola
  - **Reproducir a continuacion** y **Añadir a la cola** desde el menu de cada cancion
  - Panel de cola: saltar a una cancion, subir/bajar, quitar y vaciar
  - Aleatorio (conserva la cancion actual al activarlo y desactivarlo) y repetir: no / todo / una
- La cola, la posicion, el volumen y los modos se guardan en el navegador y se restauran al volver
- **Radio**: "Iniciar radio" crea una cola de canciones similares
- **Letras** con resaltado de la linea actual cuando la letra esta sincronizada (pulsa una linea para saltar)
- **Me gusta** desde el reproductor (requiere sesion de YouTube Music)
- **Temporizador de apagado**: 15/30/45/60 min o al acabar la cancion
- Los episodios de podcast (y cualquier audio de mas de 10 min) **recuerdan por donde ibas**
- La siguiente cancion de la cola se prepara en el servidor por adelantado para que arranque al instante
- Controles del sistema (Media Session): pantalla de bloqueo, auriculares, teclas multimedia, caratula
- **Atajos de teclado**:

  | Tecla | Accion |
  |-------|--------|
  | Espacio / K | Reproducir / pausar |
  | ← / → | Retroceder / avanzar 10 s |
  | Shift + ← / → | Anterior / siguiente |
  | ↑ / ↓ | Volumen |
  | M | Silenciar |

### Exploracion
- Busqueda de canciones, podcasts y episodios
- Paginas de **artista** (canciones populares, albumes, singles) y de **album**
- Nombres de artista y album clicables en cada cancion

### Biblioteca de usuario
- Playlists del usuario y canciones que me gustan (carga rapida de las primeras 100 y el resto en segundo plano)
- Crear playlists, añadir canciones y **quitar canciones** de una playlist
- **Descargar al servidor** una playlist entera o **Sincronizar** (descarga solo lo nuevo), en segundo plano
  con progreso, cancelacion y notificacion al terminar (icono de nube en la cabecera)

### Podcasts y canales
- Podcasts y canales suscritos, episodios con scroll infinito

### Archivos locales (en el servidor)
- Ver, reproducir, descargar (individual o ZIP) y eliminar
- **Guardar sin conexion**: guarda pistas o playlists enteras en el dispositivo para escucharlas sin red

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

La web se puede instalar en movil o escritorio ("Añadir a pantalla de inicio" / icono de instalar en la barra
de direcciones). Se actualiza sola al publicarse una nueva version. Las miniaturas se guardan en cache y las
pistas locales marcadas como "Guardar sin conexion" se pueden reproducir sin red.

## Configuracion

En Ajustes (icono de engranaje):

- **URL del backend**, p.ej. `http://192.168.1.100:8000`.
- **Token de acceso**: si el servidor tiene definida la variable `API_TOKEN`, introduce aqui el mismo valor.
  Se envia en la cabecera `X-API-Key` (y como `api_key` en las URL de audio y descarga).
- En "Acerca de" se muestran la version del frontend, la del backend y la de yt-dlp.

### HTTPS y contenido mixto

Si abres el frontend desde GitHub Pages (`https://...`) el navegador **bloquea** las peticiones a un backend
`http://...` (contenido mixto). Opciones:

1. Publicar el backend con HTTPS (proxy inverso con certificado, p.ej. Nginx Proxy Manager, Caddy, Traefik o
   un tunel de Cloudflare/Tailscale).
2. Servir el frontend tambien por HTTP en tu red (`npm run build` y servir `dist/`).

La app avisa en Ajustes y en la cabecera cuando detecta esta situacion.

## Requisitos

- Node.js 18+ (CI usa Node 20)
- Backend API v1.1.0+

## Desarrollo

```bash
npm install
npm run dev      # http://localhost:5174/yt-music-player/
npm run build    # tsc + vite build -> dist/
```

## Versiones y despliegue

- Cada pull request ejecuta el workflow `CI` (instalacion + type-check + build).
- Al mezclar en `main`, `Deploy to GitHub Pages` publica la web y, si la version de `package.json` es nueva,
  crea el tag `v<version>` y la GitHub Release con notas generadas. Si la version ya existia, solo despliega
  y deja un aviso: sube la version en `package.json` para publicar una release nueva.

## Tecnologias

- React 18, TypeScript, Vite, Tailwind CSS
- React Router (HashRouter, compatible con GitHub Pages)
- Axios
- vite-plugin-pwa (Workbox)

## Licencia

MIT
