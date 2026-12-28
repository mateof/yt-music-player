// Tipos de las claves de traducción (generado a partir de src/i18n/locales/es; actualízalo al añadir un espacio de nombres)
import 'i18next'

import type admin from './locales/es/admin.json'
import type alarm from './locales/es/alarm.json'
import type browse from './locales/es/browse.json'
import type common from './locales/es/common.json'
import type connect from './locales/es/connect.json'
import type dialogs from './locales/es/dialogs.json'
import type explore from './locales/es/explore.json'
import type feeds from './locales/es/feeds.json'
import type home from './locales/es/home.json'
import type importer from './locales/es/importer.json'
import type local from './locales/es/local.json'
import type lyrics from './locales/es/lyrics.json'
import type miniplayer from './locales/es/miniplayer.json'
import type mixes from './locales/es/mixes.json'
import type music from './locales/es/music.json'
import type party from './locales/es/party.json'
import type passkeys from './locales/es/passkeys.json'
import type playback from './locales/es/playback.json'
import type player from './locales/es/player.json'
import type playlist from './locales/es/playlist.json'
import type podcasts from './locales/es/podcasts.json'
import type recognize from './locales/es/recognize.json'
import type search from './locales/es/search.json'
import type settings from './locales/es/settings.json'
import type shell from './locales/es/shell.json'
import type skins from './locales/es/skins.json'
import type status from './locales/es/status.json'
import type update from './locales/es/update.json'
import type versions from './locales/es/versions.json'
import type wrapped from './locales/es/wrapped.json'

declare module 'i18next' {
  interface CustomTypeOptions {
    defaultNS: 'common'
    resources: {
      admin: typeof admin
      alarm: typeof alarm
      browse: typeof browse
      common: typeof common
      connect: typeof connect
      dialogs: typeof dialogs
      explore: typeof explore
      feeds: typeof feeds
      home: typeof home
      importer: typeof importer
      local: typeof local
      lyrics: typeof lyrics
      miniplayer: typeof miniplayer
      mixes: typeof mixes
      music: typeof music
      party: typeof party
      passkeys: typeof passkeys
      playback: typeof playback
      player: typeof player
      playlist: typeof playlist
      podcasts: typeof podcasts
      recognize: typeof recognize
      search: typeof search
      settings: typeof settings
      shell: typeof shell
      skins: typeof skins
      status: typeof status
      update: typeof update
      versions: typeof versions
      wrapped: typeof wrapped
    }
  }
}
