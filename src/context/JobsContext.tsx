import { createContext, useCallback, useContext, useEffect, useRef, useState, ReactNode } from 'react'
import { Job, cancelJob as apiCancelJob, getJob, getJobs, isJobActive } from '../services/api'

const TRACKED_KEY = 'yt-music-tracked-jobs'
const POLL_MS = 2000

export interface JobsApi {
  jobs: Job[]
  activeCount: number
  trackJob: (jobId: string) => void
  cancelJob: (jobId: string) => Promise<void>
  refreshAll: () => Promise<void>
  dismissJob: (jobId: string) => void
}

const JobsContext = createContext<JobsApi | null>(null)

export function useJobs(): JobsApi {
  const ctx = useContext(JobsContext)
  if (!ctx) throw new Error('useJobs debe usarse dentro de <JobsProvider>')
  return ctx
}

function loadTracked(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(TRACKED_KEY) || '[]')
    return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : []
  } catch {
    return []
  }
}

/** Seguimiento de descargas en segundo plano del servidor (polling cada 2s de los jobs activos). */
export function JobsProvider({ children, onJobFinished }: { children: ReactNode; onJobFinished?: (job: Job) => void }) {
  const [jobs, setJobs] = useState<Record<string, Job>>({})
  const [tracked, setTracked] = useState<string[]>(loadTracked)
  const finishedCb = useRef(onJobFinished)
  finishedCb.current = onJobFinished

  useEffect(() => {
    localStorage.setItem(TRACKED_KEY, JSON.stringify(tracked))
  }, [tracked])

  const jobsRef = useRef(jobs)
  jobsRef.current = jobs

  const upsert = useCallback((job: Job) => {
    const before = jobsRef.current[job.id]
    if (before && isJobActive(before) && !isJobActive(job)) {
      finishedCb.current?.(job)
    }
    jobsRef.current = { ...jobsRef.current, [job.id]: job }
    setJobs((prev) => ({ ...prev, [job.id]: job }))
  }, [])

  const trackJob = useCallback((jobId: string) => {
    setTracked((t) => (t.includes(jobId) ? t : [jobId, ...t]))
    getJob(jobId).then(upsert).catch(() => undefined)
  }, [upsert])

  const dismissJob = useCallback((jobId: string) => {
    setTracked((t) => t.filter((id) => id !== jobId))
    setJobs((prev) => {
      const copy = { ...prev }
      delete copy[jobId]
      return copy
    })
  }, [])

  const refreshAll = useCallback(async () => {
    const list = await getJobs()
    setJobs((prev) => {
      const next = { ...prev }
      for (const j of list) next[j.id] = j
      return next
    })
    setTracked((t) => {
      const ids = new Set(t)
      for (const j of list) if (isJobActive(j)) ids.add(j.id)
      return Array.from(ids)
    })
  }, [])

  const cancelJob = useCallback(async (jobId: string) => {
    await apiCancelJob(jobId)
    const job = await getJob(jobId).catch(() => null)
    if (job) upsert(job)
  }, [upsert])

  // Polling de los jobs seguidos que siguen activos (o aún sin datos)
  useEffect(() => {
    const pending = tracked.filter((id) => !jobsRef.current[id] || isJobActive(jobsRef.current[id]))
    if (pending.length === 0) return
    let cancelled = false
    const tick = async () => {
      const ids = tracked.filter((id) => !jobsRef.current[id] || isJobActive(jobsRef.current[id]))
      await Promise.all(ids.map((id) =>
        getJob(id).then((j) => { if (!cancelled) upsert(j) }).catch((e: unknown) => {
          // Job desconocido (p.ej. el servidor se reinició): dejar de seguirlo
          const status = (e as { response?: { status?: number } })?.response?.status
          if (status === 404 && !cancelled) setTracked((t) => t.filter((x) => x !== id))
        })
      ))
    }
    tick()
    const handle = window.setInterval(tick, POLL_MS)
    return () => {
      cancelled = true
      window.clearInterval(handle)
    }
  }, [tracked, Object.values(jobs).filter(isJobActive).length, upsert]) // eslint-disable-line react-hooks/exhaustive-deps

  const list = Object.values(jobs).sort((a, b) => b.created_at.localeCompare(a.created_at))
  const value: JobsApi = {
    jobs: list,
    activeCount: list.filter(isJobActive).length,
    trackJob,
    cancelJob,
    refreshAll,
    dismissJob,
  }
  return <JobsContext.Provider value={value}>{children}</JobsContext.Provider>
}
