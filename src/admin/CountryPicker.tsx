import { useEffect, useId, useState } from 'react'
import { allCountries, countryByName, countryName, Flag } from '../ui'
import './country-picker.css'

type Props = {
  /** Vald landskod, t.ex. ”SE”, eller tom. */
  code: string
  label: string
  onPick: (code: string) => void
}

/**
 * Sökbar landslista för svarstypen Flagga (#101): skriv några bokstäver och
 * välj bland förslagen (svenska landsnamn). Koden sparas först när namnet
 * stämmer med ett land; flaggan bredvid visar vad som är valt.
 */
export function CountryPicker({ code, label, onPick }: Props) {
  const listId = useId()
  const [text, setText] = useState(() => countryName(code))

  // Ett nytt värde utifrån (t.ex. när frågan laddas): visa dess namn.
  useEffect(() => {
    if (countryByName(text) !== (code || null)) setText(countryName(code))
    // text ändras av admin och ska inte trigga detta.
  }, [code])

  const unknown = text.trim() !== '' && !countryByName(text)

  return (
    <span className="country-picker">
      <span className="country-picker__flag">{code ? <Flag code={code} /> : <span className="flag flag--empty" aria-hidden="true" />}</span>
      <input
        className="input"
        aria-label={label}
        aria-invalid={unknown || undefined}
        list={listId}
        placeholder="Sök land …"
        autoComplete="off"
        value={text}
        onChange={(e) => {
          const value = e.target.value
          setText(value)
          onPick(countryByName(value) ?? '')
        }}
      />
      <datalist id={listId}>
        {allCountries().map((c) => (
          <option key={c.code} value={c.name} />
        ))}
      </datalist>
    </span>
  )
}
