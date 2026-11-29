// Skriver ut adresserna som en mobil på samma nät når appen på (npm run dev:lan),
// med en QR-kod till testkvällens gästsida.
import { networkInterfaces } from 'node:os'
import QRCode from 'qrcode'

const PORT = 5173
const BASE = '/julmingel/'

/** Datorns IPv4-adresser på det lokala nätet, vanligaste först (192.168, 10, 172.16–31). */
function lanAddresses() {
  const addresses = Object.values(networkInterfaces())
    .flat()
    .filter((a) => a && a.family === 'IPv4' && !a.internal)
    .map((a) => a.address)
  const rank = (ip) => (ip.startsWith('192.168.') ? 0 : ip.startsWith('10.') ? 1 : /^172\.(1[6-9]|2\d|3[01])\./.test(ip) ? 2 : 3)
  return [...new Set(addresses)].sort((a, b) => rank(a) - rank(b))
}

const ips = lanAddresses()
if (ips.length === 0) {
  console.log('Hittade ingen nätverksadress. Är datorn ansluten till wifi?')
  process.exit(0)
}
const host = ips[0]
const url = (hash) => `http://${host}:${PORT}${BASE}${hash}`
const testGuest = url('#/?e=testkvall&k=testglogg')

console.log('')
console.log('Mobiler på samma nät:')
console.log(`  Testkväll, gäst:  ${testGuest}`)
console.log(`  Demo, gäst:       ${url('#/?e=demo&k=glogg')}`)
console.log(`  Admin (på datorn, för Spotify): http://127.0.0.1:${PORT}${BASE}#/admin`)
if (ips.length > 1) console.log(`  Andra adresser: ${ips.slice(1).join(', ')}`)
console.log('')
console.log(await QRCode.toString(testGuest, { type: 'terminal', small: true }))
console.log('Windows frågar första gången om Node och Java får ta emot anslutningar: tillåt för privata nätverk.')
