import { useEffect, useState } from 'react'
import axios from 'axios'
import { login } from '../services/api'
import { EXTENSION_RELEASES_URL, connectWithExtension, detectExtension } from '../services/connectExtension'

interface LoginModalProps {
  isOpen: boolean
  onClose: () => void
  onSuccess: () => void
}

export function LoginModal({ isOpen, onClose, onSuccess }: LoginModalProps) {
  const [headers, setHeaders] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [extension, setExtension] = useState<string | null>(null)
  const [extStatus, setExtStatus] = useState<string | null>(null)

  useEffect(() => {
    if (isOpen) detectExtension().then(setExtension)
  }, [isOpen])

  if (!isOpen) return null

  const handleExtension = async () => {
    setLoading(true)
    setError(null)
    setExtStatus('Esperando a la extensión…')
    const result = await connectWithExtension(() => setExtStatus('Confirma el envío en la pestaña que ha abierto la extensión'))
    setLoading(false)
    setExtStatus(null)
    if (result.ok) {
      onSuccess()
      onClose()
    } else {
      setError(result.message)
    }
  }

  const handleLogin = async () => {
    if (!headers.trim()) {
      setError('Por favor pega los headers del navegador')
      return
    }

    setLoading(true)
    setError(null)

    try {
      const result = await login(headers)
      if (result.success) {
        setHeaders('')
        onSuccess()
        onClose()
      } else {
        setError(result.message)
      }
    } catch (err: unknown) {
      let errorMessage = 'Error desconocido'
      if (axios.isAxiosError(err) && err.response?.data?.detail) {
        errorMessage = err.response.data.detail
      } else if (err instanceof Error) {
        errorMessage = err.message
      }
      setError(errorMessage)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="fixed inset-0 bg-black bg-opacity-70 flex items-center justify-center z-50 p-4">
      <div className="bg-gray-800 rounded-lg w-full max-w-lg p-6">
        <h2 className="text-xl font-bold text-white mb-4">Iniciar Sesion en YouTube Music</h2>

        <div className="mb-4 p-4 rounded-lg border border-red-500/40 bg-red-900/20 text-sm text-gray-200">
          {extension ? (
            <>
              <p className="mb-3">Extension <strong>YT Music Player Connect</strong> detectada. Inicia sesion en music.youtube.com en este navegador y pulsa:</p>
              <button
                onClick={handleExtension}
                disabled={loading}
                className="w-full px-4 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700 disabled:opacity-50 transition-colors"
              >
                {extStatus ?? 'Conectar con la extension'}
              </button>
            </>
          ) : (
            <p>
              <strong>Lo mas comodo:</strong> instala la extension{' '}
              <a href={EXTENSION_RELEASES_URL} target="_blank" rel="noopener noreferrer" className="text-red-400 hover:underline">YT Music Player Connect</a>{' '}
              (Chrome, Edge, Firefox y Firefox para Android). Conecta tu sesion de YouTube Music con un clic, sin copiar cookies.
            </p>
          )}
        </div>

        <div className="mb-4 p-4 bg-gray-700/50 rounded-lg text-sm text-gray-300 max-h-64 overflow-y-auto">
          <p className="font-semibold mb-2">Opcion 1: Copiar Cookies</p>
          <ol className="list-decimal list-inside space-y-1 text-gray-400 mb-4">
            <li>Abre <a href="https://music.youtube.com" target="_blank" rel="noopener noreferrer" className="text-red-400 hover:underline">music.youtube.com</a> e inicia sesion</li>
            <li>Abre DevTools (F12) → <strong>Application</strong> → <strong>Cookies</strong></li>
            <li>Selecciona <code className="bg-gray-600 px-1 rounded">https://music.youtube.com</code></li>
            <li>Clic derecho en la tabla → <strong>Copy all as JSON</strong> (Chrome)</li>
            <li>O usa la extension <strong>EditThisCookie</strong> → Exportar</li>
          </ol>

          <p className="font-semibold mb-2">Opcion 2: Copiar Headers (si lo anterior no funciona)</p>
          <ol className="list-decimal list-inside space-y-1 text-gray-400 mb-4">
            <li>En DevTools → <strong>Network</strong> → Recarga la pagina (F5)</li>
            <li>Filtra por <code className="bg-gray-600 px-1 rounded">browse</code></li>
            <li>Clic en una solicitud → <strong>Request Headers</strong> → Copiar todo</li>
          </ol>

          <details className="mb-3">
            <summary className="font-semibold cursor-pointer">Desde el movil (Android)</summary>
            <ol className="list-decimal list-inside space-y-1 text-gray-400 mt-2">
              <li>Instala <strong>Firefox</strong> y en Complementos añade <strong>Cookie-Editor</strong></li>
              <li>Abre music.youtube.com en Firefox e inicia sesion</li>
              <li>Menu → Complementos → Cookie-Editor → <strong>Export</strong> → JSON (se copia al portapapeles)</li>
              <li>Vuelve aqui y pegalo en el cuadro de abajo</li>
            </ol>
          </details>

          <p className="text-xs text-gray-400">
            Consejo: inicia sesion en una <strong>ventana privada/incognito</strong>, copia las cookies y cierra la
            ventana <strong>sin cerrar sesion</strong>. Asi el navegador no las renueva y duran mucho mas.
          </p>
        </div>

        <div className="mb-4">
          <label className="block text-sm text-gray-400 mb-2">
            Cookies o Headers
          </label>
          <textarea
            value={headers}
            onChange={(e) => {
              setHeaders(e.target.value)
              setError(null)
            }}
            placeholder={'Pega aqui las cookies (JSON o texto) o los headers...\n\nEjemplo JSON:\n[{"name":"SAPISID","value":"xxx"},...]'}
            rows={8}
            className="w-full px-4 py-3 bg-gray-700 border border-gray-600 rounded-lg text-white placeholder-gray-400 focus:outline-none focus:border-red-500 font-mono text-xs resize-none"
          />
        </div>

        {error && (
          <div className="mb-4 p-3 rounded-lg bg-red-900/50 text-red-300 border border-red-500 text-sm">
            {error}
          </div>
        )}

        <div className="flex gap-3">
          <button
            onClick={onClose}
            className="flex-1 px-4 py-2 bg-gray-700 text-white rounded-lg hover:bg-gray-600 transition-colors"
          >
            Cancelar
          </button>
          <button
            onClick={handleLogin}
            disabled={loading || !headers.trim()}
            className="flex-1 px-4 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700 disabled:opacity-50 transition-colors"
          >
            {loading ? 'Iniciando sesion...' : 'Iniciar Sesion'}
          </button>
        </div>
      </div>
    </div>
  )
}
