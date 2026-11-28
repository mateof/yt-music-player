import { useEffect, useId, useRef, useState } from 'react'
import { useLocation, useSearchParams } from 'react-router-dom'
import { Search, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { getSearchSuggestions } from '../../services/api'
import { useTransitionNavigate } from '../../ui/navigation'

/**
 * Combobox de búsqueda con sugerencias en vivo (patrón ARIA combobox + listbox):
 * ↑/↓ recorren sugerencias, Enter busca, Esc cierra.
 */
export function SearchBox({ autoFocus = false, className = '' }: { autoFocus?: boolean; className?: string }) {
  const { t } = useTranslation('shell')
  const [params] = useSearchParams()
  const location = useLocation()
  const go = useTransitionNavigate()
  const initial = location.pathname === '/search' ? params.get('q') || '' : ''
  const [q, setQ] = useState(initial)
  const [suggestions, setSuggestions] = useState<string[]>([])
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(-1)
  const listId = useId()
  const inputRef = useRef<HTMLInputElement>(null)
  const typed = useRef(false)

  useEffect(() => {
    if (location.pathname === '/search') setQ(params.get('q') || '')
  }, [location.pathname, params])

  useEffect(() => {
    if (!typed.current) return
    const term = q.trim()
    if (term.length < 2) {
      setSuggestions([])
      return
    }
    const ctrl = new AbortController()
    const id = window.setTimeout(() => {
      getSearchSuggestions(term, ctrl.signal).then((s) => {
        setSuggestions(s.slice(0, 8))
        setActive(-1)
      }).catch(() => undefined)
    }, 200)
    return () => {
      window.clearTimeout(id)
      ctrl.abort()
    }
  }, [q])

  const submit = (term: string) => {
    const text = term.trim()
    if (!text) return
    setOpen(false)
    typed.current = false
    const type = params.get('type')
    go(`/search?q=${encodeURIComponent(text)}${type && location.pathname === '/search' ? `&type=${type}` : ''}`)
    inputRef.current?.blur()
  }

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown' && suggestions.length) {
      e.preventDefault()
      setOpen(true)
      setActive((a) => (a + 1) % suggestions.length)
    } else if (e.key === 'ArrowUp' && suggestions.length) {
      e.preventDefault()
      setActive((a) => (a <= 0 ? suggestions.length - 1 : a - 1))
    } else if (e.key === 'Enter') {
      // No enviar mientras se compone texto con un IME
      if (e.nativeEvent.isComposing) return
      e.preventDefault()
      submit(active >= 0 && open ? suggestions[active] : q)
    } else if (e.key === 'Escape') {
      if (open) {
        e.preventDefault()
        setOpen(false)
      }
    }
  }

  const showList = open && suggestions.length > 0

  return (
    <form role="search" className={`relative ${className}`} onSubmit={(e) => { e.preventDefault(); submit(q) }}>
      <label htmlFor={`${listId}-input`} className="sr-only">{t('search.label')}</label>
      <Search className="absolute left-4 top-1/2 -translate-y-1/2 size-4 text-subtle pointer-events-none" aria-hidden />
      <input
        ref={inputRef}
        id={`${listId}-input`}
        type="search"
        role="combobox"
        aria-expanded={showList}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={showList && active >= 0 ? `${listId}-opt-${active}` : undefined}
        autoComplete="off"
        enterKeyHint="search"
        autoFocus={autoFocus}
        className="input rounded-full pl-11 pr-10 h-11 bg-surface2/80"
        placeholder={t('search.placeholder')}
        value={q}
        onChange={(e) => { typed.current = true; setQ(e.target.value); setOpen(true) }}
        onFocus={() => setOpen(true)}
        onBlur={() => window.setTimeout(() => setOpen(false), 120)}
        onKeyDown={onKeyDown}
      />
      {q && (
        <button type="button" className="absolute right-2 top-1/2 -translate-y-1/2 icon-btn icon-btn-sm" onClick={() => { setQ(''); setSuggestions([]); inputRef.current?.focus() }} aria-label={t('search.clear')}>
          <X className="size-4" aria-hidden />
        </button>
      )}
      <ul
        id={listId}
        role="listbox"
        aria-label={t('search.suggestions')}
        hidden={!showList}
        className="absolute z-50 mt-2 w-full rounded-2xl border border-line/60 bg-elevated p-1.5 shadow-lift"
      >
        {suggestions.map((s, i) => (
          <li
            key={s}
            id={`${listId}-opt-${i}`}
            role="option"
            aria-selected={i === active}
            className={`flex items-center gap-3 rounded-xl px-3 py-2 text-sm cursor-pointer ${i === active ? 'bg-surface2 text-fg' : 'text-muted hover:bg-surface2 hover:text-fg'}`}
            onMouseDown={(e) => { e.preventDefault(); submit(s) }}
            onMouseEnter={() => setActive(i)}
          >
            <Search className="size-4 shrink-0 text-subtle" aria-hidden /> <span className="truncate">{s}</span>
          </li>
        ))}
      </ul>
    </form>
  )
}
