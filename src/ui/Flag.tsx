import { countries } from 'country-flag-icons'
import { useEffect, useState } from 'react'

/**
 * Flaggor för svarstypen Flagga (#101). Varje flagga är en egen SVG-fil från
 * paketet country-flag-icons (MIT), som laddas först när den behövs. Inga
 * nätverksanrop till andra sajter och inga emoji-flaggor, som inte syns på alla
 * enheter. Landsnamnen kommer på svenska från webbläsarens Intl.DisplayNames.
 */

const flagFiles = import.meta.glob<string>('/node_modules/country-flag-icons/3x2/*.svg', { query: '?url', import: 'default' })

function flagLoader(code: string): (() => Promise<string>) | undefined {
  return flagFiles[`/node_modules/country-flag-icons/3x2/${code.toUpperCase()}.svg`]
}

let names: Intl.DisplayNames | null | undefined
function displayNames(): Intl.DisplayNames | null {
  if (names === undefined) {
    try {
      names = new Intl.DisplayNames(['sv'], { type: 'region' })
    } catch {
      names = null
    }
  }
  return names
}

/**
 * Flaggor för delar av länder, som webbläsaren inte har namn på (#133).
 * Koderna följer ISO 3166-2, som i country-flag-icons.
 */
const SUBDIVISIONS: Record<string, string> = {
  'GB-ENG': 'England',
  'GB-SCT': 'Skottland',
  'GB-WLS': 'Wales',
  'GB-NIR': 'Nordirland',
  'ES-CT': 'Katalonien',
}

/** ”SE” → ”Sverige”, ”GB-SCT” → ”Skottland”. Okänd kod ger koden själv. */
export function countryName(code: string): string {
  const upper = code.trim().toUpperCase()
  if (!upper) return ''
  if (SUBDIVISIONS[upper]) return SUBDIVISIONS[upper]
  try {
    return displayNames()?.of(upper) ?? upper
  } catch {
    return upper
  }
}

export type Country = { code: string; name: string }

let list: Country[] | null = null
/** Alla länder med flagga och svenskt namn, sorterade på namnet. */
export function allCountries(): Country[] {
  if (!list) {
    const byName = new Intl.Collator('sv').compare
    list = countries
      .filter((code) => (/^[A-Z]{2}$/.test(code) || code in SUBDIVISIONS) && flagLoader(code))
      .map((code) => ({ code, name: countryName(code) }))
      .filter((c) => c.name && c.name !== c.code)
      .sort((a, b) => byName(a.name, b.name))
  }
  return list
}

/** Sant om koden är ett land i listan, t.ex. ”SE”. */
export function isCountry(code: string): boolean {
  const upper = code.trim().toUpperCase()
  return allCountries().some((c) => c.code === upper)
}

/** Landskoden för ett svenskt namn, oavsett stora och små bokstäver. Null om inget land heter så. */
export function countryByName(name: string): string | null {
  const wanted = name.trim().toLocaleLowerCase('sv')
  if (!wanted) return null
  return allCountries().find((c) => c.name.toLocaleLowerCase('sv') === wanted)?.code ?? null
}

/** Adressen till flaggans SVG, eller undefined medan den laddas eller om koden är okänd. */
export function useFlagUrl(code: string | undefined): string | undefined {
  const [url, setUrl] = useState<{ code: string; url: string } | null>(null)
  useEffect(() => {
    const load = code ? flagLoader(code) : undefined
    if (!code || !load) return
    let active = true
    void load().then((u) => {
      if (active) setUrl({ code, url: u })
    })
    return () => {
      active = false
    }
  }, [code])
  return url && url.code === code ? url.url : undefined
}

type Props = {
  code: string
  className?: string
  /** Alt-text. Utan den är flaggan dekor (namnet står bredvid). */
  label?: string
}

/** En flagga i formatet 3:2. */
export function Flag({ code, className, label }: Props) {
  const url = useFlagUrl(code)
  const classes = `flag${className ? ` ${className}` : ''}`
  if (!url) return <span className={`${classes} flag--empty`} aria-hidden={label ? undefined : true} />
  return <img className={classes} src={url} alt={label ?? ''} />
}
