import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Job, isJobActive } from '../services/api'
import { useJobs } from '../context/JobsContext'
import { BackButton, Spinner } from './Spinner'

const STATUS_LABEL: Record<Job['status'], string> = {
  queued: 'En cola',
  running: 'Descargando',
  completed: 'Completada',
  failed: 'Fallida',
  cancelled: 'Cancelada',
}

const STATUS_COLOR: Record<Job['status'], string> = {
  queued: 'text-gray-400',
  running: 'text-blue-400',
  completed: 'text-green-400',
  failed: 'text-red-400',
  cancelled: 'text-yellow-400',
}

function folderName(job: Job): string {
  const parts = job.folder ? job.folder.split(/[\\/]/).filter(Boolean) : []
  return parts.length ? parts[parts.length - 1] : job.playlist_name
}

export function DownloadsView() {
  const navigate = useNavigate()
  const { jobs, refreshAll, cancelJob, dismissJob } = useJobs()
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [expanded, setExpanded] = useState<string | null>(null)

  useEffect(() => {
    refreshAll()
      .catch(() => setError('No se pudo obtener la lista de descargas del servidor'))
      .finally(() => setLoading(false))
  }, [refreshAll])

  return (
    <div className="w-full max-w-3xl mx-auto">
      <div className="flex items-center gap-4 mb-6">
        <BackButton onClick={() => navigate(-1)} />
        <h1 className="text-2xl font-bold text-white">Descargas en el servidor</h1>
      </div>

      {loading && jobs.length === 0 && <div className="flex justify-center py-12"><Spinner /></div>}
      {error && <div className="mb-4 p-3 rounded-lg bg-red-900/50 text-red-300 text-sm">{error}</div>}
      {!loading && jobs.length === 0 && !error && (
        <p className="text-center text-gray-500 py-12">No hay descargas recientes</p>
      )}

      <div className="space-y-3">
        {jobs.map((job) => {
          const pct = job.total ? Math.round((job.done / job.total) * 100) : 0
          const active = isJobActive(job)
          return (
            <div key={job.id} className="p-4 rounded-lg bg-gray-800">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-white font-medium truncate">
                    {job.type === 'sync' ? 'Sincronizar' : 'Descargar'}: {job.playlist_name}
                  </p>
                  <p className={`text-sm ${STATUS_COLOR[job.status]}`}>
                    {STATUS_LABEL[job.status]} · {job.done}/{job.total}
                    <span className="text-gray-500"> · {job.success} ok, {job.skipped} saltadas, {job.failed} fallidas</span>
                  </p>
                  {active && job.current && <p className="text-xs text-gray-500 truncate mt-1">{job.current}</p>}
                </div>
                <div className="flex gap-2 flex-shrink-0">
                  {active ? (
                    <button onClick={() => cancelJob(job.id)} className="px-3 py-1 text-sm bg-gray-700 hover:bg-gray-600 text-white rounded">
                      Cancelar
                    </button>
                  ) : (
                    <>
                      {job.status === 'completed' && (
                        <button onClick={() => navigate(`/local/${encodeURIComponent(folderName(job))}`)} className="px-3 py-1 text-sm bg-green-700 hover:bg-green-600 text-white rounded">
                          Abrir
                        </button>
                      )}
                      <button onClick={() => dismissJob(job.id)} className="px-3 py-1 text-sm text-gray-400 hover:text-white" title="Quitar de la lista" aria-label="Quitar de la lista">
                        ✕
                      </button>
                    </>
                  )}
                </div>
              </div>
              <div className="h-1.5 bg-gray-700 rounded mt-3 overflow-hidden">
                <div className={`h-full transition-all ${job.status === 'failed' ? 'bg-red-500' : 'bg-green-500'}`} style={{ width: `${pct}%` }} />
              </div>
              {job.errors.length > 0 && (
                <div className="mt-2">
                  <button onClick={() => setExpanded(expanded === job.id ? null : job.id)} className="text-xs text-red-400 underline">
                    {expanded === job.id ? 'Ocultar errores' : `Ver ${job.errors.length} errores`}
                  </button>
                  {expanded === job.id && (
                    <ul className="mt-2 space-y-1 text-xs text-gray-400 max-h-48 overflow-y-auto">
                      {job.errors.map((e, i) => (
                        <li key={i}><span className="text-gray-300">{e.track}</span>: {e.error}</li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}
