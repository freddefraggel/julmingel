import { cleanup, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { allCountries, countryByName, countryName, Flag, isCountry } from './Flag'

afterEach(cleanup)

describe('flaggor och länder', () => {
  it('svenska landsnamn från koden', () => {
    expect(countryName('SE')).toBe('Sverige')
    expect(countryName('gb')).toBe('Storbritannien')
    expect(countryName('')).toBe('')
  })

  it('landslistan har flagga och svenskt namn, sorterad på svenska', () => {
    const list = allCountries()
    expect(list.length).toBeGreaterThan(190)
    expect(list).toContainEqual({ code: 'SE', name: 'Sverige' })
    expect(list).toContainEqual({ code: 'NO', name: 'Norge' })
    const names = list.map((c) => c.name)
    expect(names.indexOf('Österrike')).toBeGreaterThan(names.indexOf('Zimbabwe'))
  })

  it('England, Skottland, Wales och Nordirland finns, med svenska namn', () => {
    const list = allCountries()
    expect(list).toContainEqual({ code: 'GB-ENG', name: 'England' })
    expect(list).toContainEqual({ code: 'GB-SCT', name: 'Skottland' })
    expect(list).toContainEqual({ code: 'GB-WLS', name: 'Wales' })
    expect(list).toContainEqual({ code: 'GB-NIR', name: 'Nordirland' })
    expect(countryByName('skottland')).toBe('GB-SCT')
    expect(isCountry('gb-wls')).toBe(true)
    expect(countryName('GB-ENG')).toBe('England')
  })

  it('kod från namn och kontroll av kod', () => {
    expect(countryByName('sverige')).toBe('SE')
    expect(countryByName(' Norge ')).toBe('NO')
    expect(countryByName('Narnia')).toBeNull()
    expect(isCountry('se')).toBe(true)
    expect(isCountry('XX')).toBe(false)
    expect(isCountry('')).toBe(false)
  })

  it('visar flaggan som bild när den har laddats', async () => {
    render(<Flag code="SE" label="Sverige" />)
    const img = await waitFor(() => screen.getByRole('img', { name: 'Sverige' }))
    // Små SVG:er bäddas in som data-adress av Vite, större blir egna filer.
    expect(img.getAttribute('src')).toMatch(/^data:image\/svg\+xml|SE\.svg/)
  })
})
