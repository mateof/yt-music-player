import React from 'react'
import ReactDOM from 'react-dom/client'
import { HashRouter } from 'react-router-dom'
import App from './App'
import { PlayerProvider } from './player/PlayerContext'
import { ThemeProvider } from './theme/theme'
import { initInstallCapture } from './pwa/install'
import './index.css'

// Capturar beforeinstallprompt antes de montar React para no perderlo
initInstallCapture()

// Polyfill del atributo popover solo donde falta (Safari iOS < 18.3, navegadores antiguos)
if (!Object.prototype.hasOwnProperty.call(HTMLElement.prototype, 'popover')) {
  import('@oddbird/popover-polyfill')
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <HashRouter>
      <ThemeProvider>
        <PlayerProvider>
          <App />
        </PlayerProvider>
      </ThemeProvider>
    </HashRouter>
  </React.StrictMode>,
)
