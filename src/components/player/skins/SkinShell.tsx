import { useEffect, useState, type CSSProperties, type ReactNode } from 'react'
import { extractAccent } from '../../../theme/theme'
import type { SkinId } from './skins'
import './skin-themes.css'

export function SkinShell({ skin, cover, className, children }: { skin: SkinId; cover: string | null; className: string; children: ReactNode }) {
  const [hue, setHue] = useState<[number, number] | null>(null)
  useEffect(() => {
    if (skin !== 'stream') return
    let current = true
    setHue(null)
    if (cover) void extractAccent(cover).then((found) => { if (current) setHue(found) })
    return () => { current = false }
  }, [skin, cover])
  const style = hue ? ({ '--cover-h': hue[0], '--cover-c': hue[1] } as CSSProperties) : undefined
  return (
    <div data-skin={skin} className={`skin-shell ${className}`} style={style}>
      {children}
    </div>
  )
}
