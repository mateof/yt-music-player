// Comprueba que es, en y gl tienen los mismos espacios de nombres y exactamente las mismas claves,
// que ningún valor está vacío y que las variables {{x}} coinciden entre idiomas.
// Uso: npm run check:i18n
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

const ROOT = 'src/i18n/locales'
const LANGS = ['es', 'en', 'gl']
const errors = []

function flatten(obj, prefix = '', out = {}) {
  for (const [k, v] of Object.entries(obj)) {
    const key = prefix ? `${prefix}.${k}` : k
    if (v && typeof v === 'object' && !Array.isArray(v)) flatten(v, key, out)
    else out[key] = v
  }
  return out
}

const vars = (s) => [...String(s).matchAll(/\{\{\s*([\w.]+)[^}]*\}\}/g)].map((m) => m[1]).sort().join(',')

const nsByLang = Object.fromEntries(LANGS.map((l) => [l, readdirSync(join(ROOT, l)).filter((f) => f.endsWith('.json')).sort()]))
const allNs = [...new Set(Object.values(nsByLang).flat())].sort()
let total = 0

for (const ns of allNs) {
  const data = {}
  for (const l of LANGS) {
    if (!nsByLang[l].includes(ns)) {
      errors.push(`${l}: falta el fichero ${ns}`)
      continue
    }
    try {
      data[l] = flatten(JSON.parse(readFileSync(join(ROOT, l, ns), 'utf-8')))
    } catch (e) {
      errors.push(`${l}/${ns}: JSON no válido (${e.message})`)
    }
  }
  const ref = data.es ?? {}
  total += Object.keys(ref).length
  for (const l of LANGS) {
    const d = data[l]
    if (!d) continue
    for (const k of Object.keys(ref)) if (!(k in d)) errors.push(`${l}/${ns}: falta "${k}"`)
    for (const k of Object.keys(d)) {
      if (!(k in ref)) errors.push(`${l}/${ns}: sobra "${k}" (no existe en es)`)
      if (typeof d[k] !== 'string' || d[k].trim() === '') errors.push(`${l}/${ns}: "${k}" está vacío o no es texto`)
      else if (k in ref && vars(d[k]) !== vars(ref[k])) errors.push(`${l}/${ns}: "${k}" usa variables distintas (${vars(d[k]) || '—'} frente a ${vars(ref[k]) || '—'})`)
    }
  }
}

if (errors.length) {
  console.error(`✗ Traducciones incompletas (${errors.length}):\n  - ` + errors.join('\n  - '))
  process.exit(1)
}
console.log(`✓ i18n: ${LANGS.join(', ')} con ${allNs.length} espacios de nombres y ${total} claves cada uno`)
