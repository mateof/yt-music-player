import { ReactNode } from 'react'
import type { LucideIcon } from 'lucide-react'

/** Tarjeta de sección de Ajustes (mismo aspecto que las de SettingsView) para las secciones de funciones. */
export function SettingsCard({ id, title, description, icon: Icon, children }: { id: string; title: string; description?: ReactNode; icon: LucideIcon; children: ReactNode }) {
  return (
    <section id={`settings-${id}`} aria-labelledby={`h-${id}`} className="card p-5 sm:p-6 scroll-mt-24">
      <div className="flex items-start gap-3 mb-4">
        <span className="grid place-items-center size-10 rounded-xl bg-accent/12 text-accent shrink-0" aria-hidden><Icon className="size-5" /></span>
        <div>
          <h2 id={`h-${id}`} className="text-lg font-bold">{title}</h2>
          {description && <p className="text-sm text-muted mt-0.5">{description}</p>}
        </div>
      </div>
      {children}
    </section>
  )
}
