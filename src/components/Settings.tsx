import { useState, useEffect } from 'react'
import {
  getBackendUrl,
  setBackendUrl,
  getApiToken,
  setApiToken,
  getHealth,
  HealthInfo,
  isMixedContent,
  testConnection,
  getCacheStats,
  saveCacheSettings,
  cleanupCache,
  clearCache,
  CacheStats,
} from '../services/api'

interface SettingsProps {
  isOpen: boolean
  onClose: () => void
  onSave: () => void
}

export function Settings({ isOpen, onClose, onSave }: SettingsProps) {
  const [url, setUrl] = useState(getBackendUrl())
  const [token, setToken] = useState(getApiToken())
  const [showToken, setShowToken] = useState(false)
  const [testing, setTesting] = useState(false)
  const [testResult, setTestResult] = useState<{ ok: boolean; message: string } | null>(null)
  const [health, setHealth] = useState<HealthInfo | null>(null)
  const mixedContent = isMixedContent(url)

  // Cache settings
  const [cacheStats, setCacheStats] = useState<CacheStats | null>(null)
  const [cacheEnabled, setCacheEnabled] = useState(true)
  const [retentionDays, setRetentionDays] = useState(10)
  const [maxSizeMb, setMaxSizeMb] = useState(2048)
  const [loadingCache, setLoadingCache] = useState(false)
  const [cacheSaving, setCacheSaving] = useState(false)
  const [cacheClearing, setCacheClearing] = useState(false)
  const [cacheMessage, setCacheMessage] = useState<string | null>(null)

  useEffect(() => {
    if (isOpen) {
      setUrl(getBackendUrl())
      setToken(getApiToken())
      setTestResult(null)
      loadCacheStats()
      getHealth().then(setHealth).catch(() => setHealth(null))
    }
  }, [isOpen])

  const loadCacheStats = async () => {
    setLoadingCache(true)
    try {
      const stats = await getCacheStats()
      setCacheStats(stats)
      setCacheEnabled(stats.settings.enabled)
      setRetentionDays(stats.settings.retention_days)
      if (typeof stats.settings.max_size_mb === 'number') setMaxSizeMb(stats.settings.max_size_mb)
    } catch {
      // Error loading cache stats
    } finally {
      setLoadingCache(false)
    }
  }

  if (!isOpen) return null

  const handleTest = async () => {
    setTesting(true)
    setTestResult(null)
    setTestResult(await testConnection(url, token.trim()))
    setTesting(false)
  }

  const handleSave = () => {
    setBackendUrl(url)
    setApiToken(token)
    onSave()
    onClose()
  }

  const handleSaveCacheSettings = async () => {
    setCacheSaving(true)
    setCacheMessage(null)
    try {
      await saveCacheSettings({
        enabled: cacheEnabled,
        retention_days: retentionDays,
        max_size_mb: maxSizeMb,
      })
      setCacheMessage('Configuracion guardada')
      loadCacheStats()
    } catch {
      setCacheMessage('Error al guardar')
    } finally {
      setCacheSaving(false)
    }
  }

  const handleCleanupCache = async () => {
    setCacheClearing(true)
    setCacheMessage(null)
    try {
      const result = await cleanupCache()
      setCacheMessage(`Limpieza completada: ${result.deleted} archivos (${result.freed_formatted})`)
      loadCacheStats()
    } catch {
      setCacheMessage('Error al limpiar')
    } finally {
      setCacheClearing(false)
    }
  }

  const handleClearCache = async () => {
    if (!confirm('Esto eliminara todos los archivos en cache. Continuar?')) return
    setCacheClearing(true)
    setCacheMessage(null)
    try {
      const result = await clearCache()
      setCacheMessage(`Cache vaciada: ${result.deleted} archivos (${result.freed_formatted})`)
      loadCacheStats()
    } catch {
      setCacheMessage('Error al vaciar cache')
    } finally {
      setCacheClearing(false)
    }
  }

  return (
    <div className="fixed inset-0 bg-black bg-opacity-70 flex items-center justify-center z-50 p-4">
      <div className="bg-gray-800 rounded-lg w-full max-w-md p-6 max-h-[90vh] overflow-y-auto">
        <h2 className="text-xl font-bold text-white mb-4">Configuracion</h2>

        {/* Servidor */}
        <div className="mb-6">
          <h3 className="text-sm font-semibold text-gray-300 mb-3 uppercase tracking-wider">
            Servidor
          </h3>
          <div className="mb-4">
            <label className="block text-sm text-gray-400 mb-2">
              URL del Backend
            </label>
            <input
              type="text"
              value={url}
              onChange={(e) => {
                setUrl(e.target.value)
                setTestResult(null)
              }}
              placeholder="http://localhost:8000"
              className="w-full px-4 py-3 bg-gray-700 border border-gray-600 rounded-lg text-white placeholder-gray-400 focus:outline-none focus:border-red-500"
            />
            <p className="text-xs text-gray-500 mt-1">
              Ejemplo: http://192.168.1.100:8000
            </p>
            {mixedContent && (
              <div className="mt-2 p-3 rounded-lg bg-yellow-900/40 border border-yellow-600 text-yellow-200 text-xs">
                Esta pagina se sirve por HTTPS y el backend es HTTP: el navegador bloqueara las peticiones
                (contenido mixto). Publica el backend con HTTPS (p.ej. detras de un proxy inverso con certificado)
                o abre el frontend por HTTP.
              </div>
            )}
          </div>

          <div className="mb-4">
            <label className="block text-sm text-gray-400 mb-2">
              Token de acceso (opcional)
            </label>
            <div className="flex gap-2">
              <input
                type={showToken ? 'text' : 'password'}
                value={token}
                onChange={(e) => {
                  setToken(e.target.value)
                  setTestResult(null)
                }}
                placeholder="API_TOKEN del servidor"
                autoComplete="off"
                className="flex-1 px-4 py-3 bg-gray-700 border border-gray-600 rounded-lg text-white placeholder-gray-400 focus:outline-none focus:border-red-500"
              />
              <button
                type="button"
                onClick={() => setShowToken((s) => !s)}
                className="px-3 text-sm text-gray-400 hover:text-white"
              >
                {showToken ? 'Ocultar' : 'Ver'}
              </button>
            </div>
            <p className="text-xs text-gray-500 mt-1">
              Necesario si el servidor tiene configurada la variable API_TOKEN.
            </p>
          </div>

          {testResult && (
            <div className={`mb-4 p-3 rounded-lg ${
              testResult.ok
                ? 'bg-green-900/50 text-green-300 border border-green-500'
                : 'bg-red-900/50 text-red-300 border border-red-500'
            }`}>
              {testResult.message}
            </div>
          )}

          <div className="flex gap-3">
            <button
              onClick={handleTest}
              disabled={testing || !url.trim()}
              className="flex-1 px-4 py-2 bg-gray-700 text-white rounded-lg hover:bg-gray-600 disabled:opacity-50 transition-colors"
            >
              {testing ? 'Probando...' : 'Probar'}
            </button>
            <button
              onClick={handleSave}
              disabled={!url.trim()}
              className="flex-1 px-4 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700 disabled:opacity-50 transition-colors"
            >
              Guardar
            </button>
          </div>
        </div>

        {/* Cache */}
        <div className="mb-6 border-t border-gray-700 pt-6">
          <h3 className="text-sm font-semibold text-gray-300 mb-3 uppercase tracking-wider">
            Cache de Audio
          </h3>

          {loadingCache ? (
            <div className="text-gray-400 text-sm">Cargando...</div>
          ) : (
            <>
              {/* Estadisticas */}
              {cacheStats && (
                <div className="bg-gray-700/50 rounded-lg p-3 mb-4">
                  <div className="flex justify-between text-sm">
                    <span className="text-gray-400">Archivos en cache:</span>
                    <span className="text-white">{cacheStats.file_count}</span>
                  </div>
                  <div className="flex justify-between text-sm mt-1">
                    <span className="text-gray-400">Tamano total:</span>
                    <span className="text-white">{cacheStats.total_size_formatted}</span>
                  </div>
                </div>
              )}

              {/* Habilitar cache */}
              <div className="flex items-center justify-between mb-4">
                <label className="text-sm text-gray-400">Habilitar cache</label>
                <button
                  onClick={() => setCacheEnabled(!cacheEnabled)}
                  className={`w-12 h-6 rounded-full transition-colors ${
                    cacheEnabled ? 'bg-green-500' : 'bg-gray-600'
                  }`}
                >
                  <div
                    className={`w-5 h-5 bg-white rounded-full shadow transform transition-transform ${
                      cacheEnabled ? 'translate-x-6' : 'translate-x-0.5'
                    }`}
                  />
                </button>
              </div>

              {/* Dias de retencion */}
              <div className="mb-4">
                <label className="block text-sm text-gray-400 mb-2">
                  Dias de retencion: {retentionDays}
                </label>
                <input
                  type="range"
                  min="1"
                  max="30"
                  value={retentionDays}
                  onChange={(e) => setRetentionDays(parseInt(e.target.value))}
                  className="w-full h-2 bg-gray-700 rounded-lg appearance-none cursor-pointer accent-red-500"
                />
                <div className="flex justify-between text-xs text-gray-500 mt-1">
                  <span>1 dia</span>
                  <span>30 dias</span>
                </div>
              </div>

              {/* Tamano maximo */}
              <div className="mb-4">
                <label className="block text-sm text-gray-400 mb-2">
                  Tamano maximo: {maxSizeMb === 0 ? 'sin limite' : maxSizeMb >= 1024 ? `${(maxSizeMb / 1024).toFixed(1)} GB` : `${maxSizeMb} MB`}
                </label>
                <select
                  value={maxSizeMb}
                  onChange={(e) => setMaxSizeMb(parseInt(e.target.value))}
                  className="w-full px-3 py-2 bg-gray-700 border border-gray-600 rounded-lg text-white"
                >
                  {[512, 1024, 2048, 5120, 10240, 0].map((v) => (
                    <option key={v} value={v}>{v === 0 ? 'Sin limite' : v >= 1024 ? `${v / 1024} GB` : `${v} MB`}</option>
                  ))}
                  {![512, 1024, 2048, 5120, 10240, 0].includes(maxSizeMb) && <option value={maxSizeMb}>{maxSizeMb} MB</option>}
                </select>
              </div>

              {/* Mensaje */}
              {cacheMessage && (
                <div className="mb-4 p-2 bg-gray-700/50 rounded text-sm text-gray-300">
                  {cacheMessage}
                </div>
              )}

              {/* Botones */}
              <div className="grid grid-cols-3 gap-2">
                <button
                  onClick={handleSaveCacheSettings}
                  disabled={cacheSaving}
                  className="px-3 py-2 bg-gray-700 text-white text-sm rounded-lg hover:bg-gray-600 disabled:opacity-50 transition-colors"
                >
                  {cacheSaving ? '...' : 'Guardar'}
                </button>
                <button
                  onClick={handleCleanupCache}
                  disabled={cacheClearing}
                  className="px-3 py-2 bg-gray-700 text-white text-sm rounded-lg hover:bg-gray-600 disabled:opacity-50 transition-colors"
                >
                  {cacheClearing ? '...' : 'Limpiar'}
                </button>
                <button
                  onClick={handleClearCache}
                  disabled={cacheClearing}
                  className="px-3 py-2 bg-red-900/50 text-red-300 text-sm rounded-lg hover:bg-red-900 disabled:opacity-50 transition-colors"
                >
                  Vaciar
                </button>
              </div>
            </>
          )}
        </div>

        {/* Acerca de */}
        <div className="mb-6 border-t border-gray-700 pt-6 text-xs text-gray-500 space-y-1">
          <h3 className="text-sm font-semibold text-gray-300 mb-2 uppercase tracking-wider">Acerca de</h3>
          <p>Frontend: v{__APP_VERSION__}</p>
          <p>
            Backend: {health ? `v${health.version}` : 'no disponible'}
            {health?.ytdlp_version && ` · yt-dlp ${health.ytdlp_version}`}
            {health?.auth_required && ' · requiere token'}
          </p>
          <p className="pt-2">
            Atajos: espacio (reproducir/pausa), ←/→ (±10 s), Shift+←/→ (anterior/siguiente), ↑/↓ (volumen), M (silenciar)
          </p>
        </div>

        <button
          onClick={onClose}
          className="w-full px-4 py-2 text-gray-400 hover:text-white transition-colors"
        >
          Cerrar
        </button>
      </div>
    </div>
  )
}
