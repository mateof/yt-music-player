import { useId } from 'react'
import { useTranslation } from 'react-i18next'
import { useTheme } from '../../../theme/theme'
import { PlayerSkin } from './PlayerSkin'
import { SKINS } from './skins'

export function SkinPicker({ cover = null }: { cover?: string | null }) {
  const { t } = useTranslation('skins')
  const { playerSkin, setPlayerSkin } = useTheme()
  const name = useId()
  return (
    <div
      role="radiogroup"
      aria-label={t('title')}
      className="grid grid-cols-3 sm:grid-cols-4 gap-2"
      onKeyDown={(e) => {
        if (e.key.startsWith('Arrow') || e.key === ' ') e.stopPropagation()
      }}
    >
      {SKINS.map((skin) => (
        <label
          key={skin}
          className="relative flex flex-col gap-2 rounded-2xl border border-line/60 p-2 cursor-pointer hover:bg-surface2 has-[:checked]:border-accent has-[:checked]:bg-accent/10 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-accent"
        >
          <input type="radio" name={name} value={skin} checked={playerSkin === skin} onChange={() => setPlayerSkin(skin)} className="sr-only" />
          <span data-skin={skin} className="relative block w-full aspect-square overflow-hidden pointer-events-none">
            <PlayerSkin skin={skin} still cover={cover} title="Aa" artist="" isPlaying={false} position={70} duration={200} />
          </span>
          <span className="text-xs text-center leading-tight">{t(`names.${skin}`)}</span>
        </label>
      ))}
    </div>
  )
}
