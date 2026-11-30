import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Check, KeyRound, Radar, Server, X } from 'lucide-react'
import { DEFAULT_SUBNET, FoundServer, localSubnets, parseSubnet, scanBlocked, scanLan, scanPorts } from './lanScan'
import { isNativeApp } from '../../native/platform'
import { Spinner } from '../../ui/primitives'

/** «Buscar en la red»: encuentra servidores en la red local y rellena la URL al elegir uno. */
export function LanSearch({ current, onPick }: { current: string; onPick: (url: string) => void }) {
  const { t } = useTranslation('settings')
  const [state, setState] = useState<'idle' | 'scanning' | 'done'>('idle')
  const [progress, setProgress] = useState(0)
  const [found, setFound] = useState<FoundServer[]>([])
  const [subnets, setSubnets] = useState<string[]>([])
  const ctl = useRef<AbortController | null>(null)
  // En el navegador no se sabe la red: se propone la de la URL guardada (o la habitual) y se puede cambiar
  const native = isNativeApp()
  const [network, setNetwork] = useState('')
  const typed = parseSubnet(network)

  useEffect(() => () => ctl.current?.abort(), [])
  useEffect(() => {
    if (!native) void localSubnets().then((r) => setNetwork(`${r.subnets[0] ?? DEFAULT_SUBNET}.x`))
  }, [native])

  const start = async () => {
    ctl.current?.abort()
    const c = new AbortController()
    ctl.current = c
    setFound([])
    setProgress(0)
    setState('scanning')
    const nets = native ? (await localSubnets()).subnets : typed ? [typed] : []
    setSubnets(nets)
    await scanLan({
      subnets: nets,
      ports: scanPorts(),
      signal: c.signal,
      onFound: (s) => setFound((prev) => [...prev, s].sort((a, b) => a.host.localeCompare(b.host, undefined, { numeric: true }))),
      onProgress: setProgress,
    })
    if (ctl.current === c) setState('done')
  }
  const stop = () => {
    ctl.current?.abort()
    setState('done')
  }

  if (scanBlocked()) {
    return <p className="hint">{t('connection.lan.blocked')}</p>
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        {!native && (
          <span className="flex items-center gap-2">
            <label htmlFor="lan-net" className="text-sm text-muted">{t('connection.lan.network')}</label>
            <input
              id="lan-net"
              className="input w-36 font-mono"
              inputMode="decimal"
              value={network}
              onChange={(e) => setNetwork(e.target.value)}
              aria-invalid={!!network && !typed}
              aria-describedby="lan-net-hint"
              disabled={state === 'scanning'}
            />
          </span>
        )}
        {state === 'scanning' ? (
          <button type="button" className="btn btn-secondary" onClick={stop}><X className="size-4" aria-hidden /> {t('connection.lan.stop')}</button>
        ) : (
          <button type="button" className="btn btn-secondary" disabled={!native && !typed} onClick={() => void start()}><Radar className="size-4" aria-hidden /> {t('connection.lan.search')}</button>
        )}
        {state === 'scanning' && (
          <span className="inline-flex items-center gap-2 text-sm text-muted" role="status">
            <Spinner className="size-4" /> {t('connection.lan.scanning', { percent: Math.round(progress * 100) })}
          </span>
        )}
      </div>
      {!native && <p id="lan-net-hint" className="hint">{t('connection.lan.networkHint')}</p>}
      {state === 'scanning' && (
        <div className="h-1 rounded-full bg-fg/10 overflow-hidden" aria-hidden>
          <div className="h-full bg-accent transition-[width] duration-300" style={{ width: `${progress * 100}%` }} />
        </div>
      )}
      {found.length > 0 && (
        <ul className="space-y-1.5" aria-label={t('connection.lan.found')}>
          {found.map((s) => {
            const selected = s.url === current
            return (
              <li key={s.url}>
                <button
                  type="button"
                  onClick={() => onPick(s.url)}
                  aria-pressed={selected}
                  className={`w-full flex items-center gap-3 rounded-xl border px-3 py-2 text-left transition-colors ${selected ? 'border-accent bg-accent/10' : 'border-line hover:bg-surface2'}`}
                >
                  <Server className="size-5 shrink-0 text-accent" aria-hidden />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-mono text-sm font-semibold">{s.host}</span>
                    <span className="block text-xs text-muted">
                      v{s.version}
                      {s.authRequired && <> · <KeyRound className="inline size-3" aria-hidden /> {t('connection.lan.needsToken')}</>}
                    </span>
                  </span>
                  {selected ? <Check className="size-5 text-accent" aria-hidden /> : <span className="text-sm font-semibold text-accent">{t('connection.lan.use')}</span>}
                </button>
              </li>
            )
          })}
        </ul>
      )}
      {state === 'done' && found.length === 0 && (
        <p className="hint" role="status">{t('connection.lan.none', { networks: subnets.map((n) => `${n}.x`).join(', ') })}</p>
      )}
    </div>
  )
}
