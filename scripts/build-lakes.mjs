// Bygger src/assets/lakes-50m.json, sjöarna i kartfrågan, från Natural Earth
// (public domain): ne_50m_lakes.geojson i github.com/nvkelso/natural-earth-vector.
// Namn och andra fält tas bort och koordinaterna avrundas till tre decimaler
// (ungefär 100 m), så att filen blir liten.
//
//   node scripts/build-lakes.mjs <sökväg till ne_50m_lakes.geojson>
import { readFileSync, writeFileSync } from 'node:fs'

const source = process.argv[2]
if (!source) {
  console.error('Ange sökvägen till ne_50m_lakes.geojson.')
  process.exit(1)
}

const round = (n) => Math.round(n * 1000) / 1000
const ring = (r) => {
  const out = []
  for (const [lng, lat] of r) {
    const p = [round(lng), round(lat)]
    const last = out[out.length - 1]
    if (!last || last[0] !== p[0] || last[1] !== p[1]) out.push(p)
  }
  return out
}
const polygon = (rings) => rings.map(ring).filter((r) => r.length >= 4)

const input = JSON.parse(readFileSync(source, 'utf8'))
const features = []
for (const f of input.features) {
  const g = f.geometry
  if (!g) continue
  const coordinates = g.type === 'Polygon' ? polygon(g.coordinates) : g.coordinates.map(polygon).filter((p) => p.length > 0)
  if (coordinates.length === 0) continue
  features.push({ type: 'Feature', properties: {}, geometry: { type: g.type, coordinates } })
}

const out = new URL('../src/assets/lakes-50m.json', import.meta.url)
writeFileSync(out, JSON.stringify({ type: 'FeatureCollection', features }))
console.log(`${features.length} sjöar skrivna till src/assets/lakes-50m.json`)
