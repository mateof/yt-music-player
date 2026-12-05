import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { PremiumStatus, ServerSettings, StreamFormat, getPremiumStatus } from '../../services/api'
import { Switch } from '../../ui/primitives'

/**
 * Ajustes del servidor (admin) para lo que suena: formato del audio (AAC/Opus) y, solo si la cuenta de
 * YouTube Music conectada tiene Premium, el audio en alta calidad (~256 kbps).
 */
export function StreamFormatSettings({ server, save }: { server: ServerSettings; save: (c: Partial<ServerSettings>) => Promise<void> }) {
  const { t } = useTranslation('settings')
  const [premium, setPremium] = useState<PremiumStatus | null>(null)

  useEffect(() => {
    // Servidores anteriores (sin el endpoint) o sin cuenta: no se ofrece
    getPremiumStatus().then(setPremium).catch(() => setPremium(null))
  }, [])

  const fmt = server.stream_format ?? 'm4a'
  const showPremium = !!premium && (premium.available || premium.enabled)
  return (
    <div className="py-3 space-y-3">
      <div>
        <label htmlFor="srv-stream" className="label">{t('server.streamFormat')}</label>
        <select id="srv-stream" className="input" value={fmt} onChange={(e) => save({ stream_format: e.target.value as StreamFormat })}>
          {(['m4a', 'opus'] as StreamFormat[]).map((f) => <option key={f} value={f}>{t(`server.streamFormats.${f}`)}</option>)}
        </select>
        <p className="hint">{t(`server.streamFormatHints.${fmt}`)}</p>
      </div>
      {showPremium && (
        <Switch
          checked={!!server.stream_premium}
          onChange={async (v) => {
            await save({ stream_premium: v })
            getPremiumStatus().then(setPremium).catch(() => undefined)
          }}
          label={t('server.premium')}
          description={
            <>
              {t('server.premiumHint', { kbps: 256 })}
              {premium?.enabled && !premium.mine && <span className="block mt-1">{t('server.premiumOther')}</span>}
            </>
          }
        />
      )}
      {/* 1.4.22: además (o en vez) de compartir el suyo, que cada uno use su propio Premium */}
      {server.premium_own !== undefined && (
        <Switch
          checked={!!server.premium_own}
          onChange={(v) => save({ premium_own: v })}
          label={t('server.premiumOwn')}
          description={t('server.premiumOwnHint')}
        />
      )}
      <p className="hint">{t('server.streamCacheHint')}</p>
    </div>
  )
}
