# Glöggmingel – teknisk systemspecifikation

> **Avvikelse från originalet:** repot heter `julmingel`, så sajten ligger på `https://freddefraggel.github.io/julmingel/`. Överallt där specen nedan säger `/glogg/` gäller `/julmingel/` (Vite `base`, QR-länk, Spotify redirect-URI).

**Status:** Spikad 2026-11-24, uppdaterad 2026-11-25 efter testvarvet , 2026-11-27, 2026-11-28, 2026-12-01 och 2026-12-25 · Fredrik Hedberg
**Levande version:** https://claude.ai/artifact/MKN29w97mrS49UYqoebuZp
**Underlag:** [Kravspec](https://claude.ai/artifact/F2woPSBydp32gg4UvoTQor) · [Designcanvas](https://claude.ai/artifact/9RMonfT3HJ84ksjJFVr3PB) · [Design: Röd tråd](https://claude.ai/artifact/8hd7osZPHbE9bM4ZDLtV9C) · sammanfattning av designen i [design.md](design.md)

## Ändrat 2026-12-25

- **Kartfråga.** En ny svarstyp, `answerType: "map"`, där gästen trycker ut en plats på en världskarta. Frågan har `options: { region }`, kartbiten som visas från början (`world`, `europe`, `nordic` eller `sweden`). Rätt plats ligger som `{ lat, lng, region }` i `secret/correct/{qId}` och kopieras till `reveal/correct`. Svaret `answers/{qId}/{uid}.choice` är då `{ lat, lng }` (fyra decimaler). Se Kartfrågor.
- **Poäng.** En kartfråga ger 3, 2 eller 1 poäng beroende på avståndet till rätt plats (storcirkelavstånd). Gränserna beror på kartbiten: världen 500 / 1 500 / 3 000 km, Europa 150 / 400 / 800 km, Norden 75 / 200 / 400 km, Sverige 25 / 75 / 150 km. Stjärnor ges som för årtal: för alla svar som ger poäng.
- **Kartan** är Leaflet med land och gränser från `world-atlas` och de större sjöarna från Natural Earth (`ne_50m_lakes`, byggd till `src/assets/lakes-50m.json` med `scripts/build-lakes.mjs`), allt public domain, utan namn och utan karttjänst. Allt följer med bygget och laddas först när en kartfråga visas.
- **Databasreglerna** godkänner `{ lat, lng }` med lat −90…90 och lng −180…180 på en kartfråga, och inga andra fält. En bokstav eller ett årtal på en kartfråga och en punkt på en vanlig fråga nekas.

## Ändrat 2026-12-01

- **Röd tråd.** En ny frågetyp: 4–6 av kvällens låtar har något gemensamt, och gästerna ska i fritext säga vad. Högst en tråd per quiz. Se avsnittet Röd tråd.
- **Låsning och poäng.** Gästen kan skriva och **låsa** sin gissning när som helst under kvällen. Rätt ger 4 p och delvis rätt 2 p. Den som har låst får +1 p per trådlåt som inte hade spelats, max +3, men bara vid rätt svar. Tråden ger inga stjärnor.
- **Under kvällen.** Trådlåtarna märks med ”Röd tråd 2/5” när de spelas. Efter sista frågan visas tråd-frågan medan ett trådmedley spelas. Admin rättar svaren grupperade så fort frågan stängs, så att poängen är klara innan rättningen börjar.
- **Avslöjandet.** Tråden avslöjas i rättningen som ett eget steg, `thread`, mellan gissningssteget och topplistan.
- **Bakåtkompatibelt.** Allt nytt ligger i nya noder: `config/thread`, `secret/thread`, `secret/threadGrades`, `live/thread`, `threadAnswers`, `reveal/thread` och `results/thread`. Ett event utan `config/thread` fungerar exakt som förut, och ingen befintlig data skrivs om. Databasreglerna får en ny gren, `threadAnswers`. Se Kompatibilitet under Röd tråd.

## Ändrat 2026-11-28

- **Årtalsfråga.** En ny svarstyp, `answerType: "year"`, där gästen väljer år på en tidslinje. Frågan har `options: { min, max }` i stället för A–D, och rätt år ligger som heltal i `secret/correct/{qId}` (och kopieras till `reveal/correct`). Svaret `answers/{qId}/{uid}.choice` är då ett heltal. Design: [Julquiz – Vilket år kom låten?](https://claude.ai/artifact/1vcCe8NbHo1x3Lbfk8uFVy).
- **Poäng.** Vanliga frågor (text och bild) ger 2 poäng för rätt svar i stället för 1. En årtalsfråga ger `max(0, 3 − |choice − correct|)`: 3 poäng för exakt år, 2 för ett år fel, 1 för två år fel, annars 0.
- **Stjärnor** ges för alla svar som ger poäng, alltså också för årtal som är 1–2 år fel. Tidsgränserna är som förut.
- **Vikt.** Båda frågetyperna ger drygt 1 poäng per gäst i snitt, så det går bra med många årtalsfrågor. *Förbered kvällen* visar kvällens maxpoäng.
- **Databasreglerna** validerar `answers` efter frågetyp: A–D för text och bild, ett heltal mellan `options/min` och `options/max` för årtal. Nya regeltester: årtal utanför tidslinjen, årtal med decimaler, bokstav på en årtalsfråga och årtal på en vanlig fråga ska nekas.

## Ändrat 2026-11-27

- Varje glöggbedömning får en egen anteckning i fritext. Den sparas i `notes/{uid}/{number}` (max 500 tecken) och skrivs med fördröjning medan gästen skriver. Bara gästen själv och admin kan läsa den. Anteckningen påverkar inte poäng eller Kvällens glögg.
- Gissningen flyttas in i provningen: när gästen betygsätter en glögg kan hen direkt gissa vilken glögg det är. Gissningen sparas i samma `guesses/{uid}/map` som förut och kan ändras fram till gissningssteget i rättningen, där gästen ser alla sina gissningar, justerar och låser.
- Ljud på gästens telefon när något kräver uppmärksamhet: ett bjällerpling när en ny glögg serveras i gästens klass och ett kort, dämpat ljud (plus vibration på Android) när en quizfråga visas. Ljudet låses upp när gästen trycker *Gå med*, och kan stängas av i menyn. Se avsnittet Ljud.

## Ändrat 2026-11-25 (efter testvarvet)

- **Ingen gemensam fas.** `live/phase` ersätts av tre oberoende lägen: `live/stage` (innan start, pågår, rättning och avslöjande), `live/tasting/{class}` och `live/quiz`. Glöggprovningen och musikquizet kan vara igång samtidigt och varvas fritt.
- **Quizet i två steg.** *Spela låt* (`quiz.state = "playing"`: låten startar, ingen timer, inga svar) och *Visa fråga* (`quiz.state = "open"`: tiden startar).
- **Frågan som lager.** En öppen fråga läggs över gästens startsida och tas bort när tiden är ute. Inga automatiska sidbyten när något stängs.
- **Databasreglerna** jämför med respektive läge i stället för fasen.
- **Spotify:** *Uppdatera enheter* och flytt av uppspelning till vald enhet, för enheter som inte syns (t.ex. en iPad som sover).
- **QR:** välkomstskärm för surfplatta och A4-affisch för utskrift.

## Sammanfattning och hostingbeslut

**Beslut: GitHub Pages för webbappen + Firebase (Realtime Database och Authentication, gratisplanen Spark) för realtid och data.** Ingen egen serverkod behövs, och allt ryms gratis för en kväll med ~30 gäster. Azure blir plan B.

GitHub Pages räcker inte ensamt. Pages serverar bara statiska filer, men kravspecen kräver tre saker som behöver en backend:

- **Delat tillstånd** – alla mobiler ska se samma läge, fråga och glögg.
- **Realtid** – admin trycker, mobilerna följer direkt.
- **Tid på servern** – svarstid och stjärnor får inte gå att fuska med genom att ändra mobilens klocka eller ladda om.

Firebase Realtime Database löser alla tre utan serverkod: klienterna prenumererar på data, `ServerValue.TIMESTAMP` sätts av Firebase, och säkerhetsreglerna kan jämföra mot serverns klocka (`now`). Det gör att anti-fusk-reglerna kan ligga i databasreglerna i stället för i en API-tjänst.

| Alternativ | Serverkod | Realtid | Servertid | Kostnad | Byggtid |
| --- | --- | --- | --- | --- | --- |
| **A. GitHub Pages + Firebase** (valt) | Ingen | Inbyggd | `ServerValue.TIMESTAMP` + regler med `now` | 0 kr | Kortast |
| B. Azure Static Web Apps + Functions + Web PubSub, i Alla Lirar-prenumerationen | API i Functions | Web PubSub (gratisnivå 20 anslutningar) eller SignalR | Functions sätter tiden | Några kronor (Web PubSub Standard behövs för fler än 20 gäster) | +1–2 kvällar |
| C. GitHub Pages + Supabase | Ingen | Realtime-kanaler | `now()` i Postgres, RLS-policyer | 0 kr | Som A, mer SQL |

**När väljer vi Azure i stället?** Om vi inte vill ha ytterligare en molntjänst, eller vill återanvända Alla Lirar-infrastrukturen. Frontenden är densamma i båda fallen; bara datalagret (`src/data/`) byts. Se Azure-varianten under Risker.

## Arkitektur och teknikval

En enda statisk webbapp med två vyer – gäst och admin – som pratar direkt med Firebase. Ingen egen server finns.

```
                    GitHub Pages (statisk React-app)
                     │ laddar appen          │
                     ▼                       ▼
  Gästernas mobiler ◄──realtid──► Firebase ◄──realtid──► Admin-enhet
  läser live/, config/          RTDB (regler +           skriver live/, results/
  skriver egna svar, betyg      servertid) + Auth        ensam om att läsa secret/
                                                               │ styr uppspelning
                                                               ▼
                                                        Spotify Web API (PKCE)
                                                               │ Spotify Connect
                                                               ▼
                                                        Spotify-appen / högtalare
```

Mobiler och admin-enhet läser och skriver mot samma databas; bara admin-enheten pratar med Spotify.

| Del | Val | Varför |
| --- | --- | --- |
| Ramverk | Vite + React + TypeScript | Snabb utvecklingsloop, liten statisk build |
| Styling | Vanlig CSS med variabler från designcanvasen (#2B1015, #E8B04B, #D98A7E); Fraunces och Nunito via `@fontsource` | Inga externa fontanrop, matchar designen |
| Data och realtid | Firebase JS SDK (modulär): `firebase/database`, `firebase/auth` | Realtid, servertid och behörighet utan server |
| Routing | `HashRouter`: `#/` gäst, `#/admin` kontrollpanel, `#/admin/forbered` konfiguration, `#/admin/qr` välkomstskärm, `#/admin/qr/print` A4-affisch | Fungerar på GitHub Pages utan omskrivningar |
| QR-kod | `qrcode` (npm), ritas på välkomstskärmen och A4-affischen | Liten, inga nätverksanrop |
| Ljud | Web Audio API, två korta ljudfiler (~20 kB var) i appen; `navigator.vibrate` där det finns | Inga beroenden, laddas i förväg |
| Test | Vitest för poängräkning, `@firebase/rules-unit-testing` för regler | De två ställen där fel syns först på kvällen |

**Kodstruktur.** `src/guest/` och `src/admin/` för vyerna, `src/data/` som enda ställe som pratar med Firebase (gör Azure-bytet möjligt), `src/scoring.ts` för alla beräkningar, `src/spotify.ts` för uppspelning och `src/sound.ts` för gästens ljud. Delade typer i `src/types.ts`.

## Datamodell i Realtime Database

Allt för en kväll ligger under `/events/{eventId}` och är uppdelat efter vem som får läsa och skriva. Det som avslöjar svaren – rätt svar och vilken glögg som har vilket nummer – ligger i `secret/` och kopieras till `reveal/` först när admin avslöjar det. Annars kan en gäst läsa facit i nätverkstrafiken.

```
/admins/{uid}: true                      ← sätts manuellt i Firebase-konsolen
/events/{eventId}/
  config/                                ← admin skriver, gäster läser
    name, joinOpen
    criteria/{cId}: { name, order, lowIsGood }
    gloggs/{gId}: { class: "vanlig"|"alkfri", name, description, imageId }
    songs/{sId}: { order, spotifyUri, startMs, secondsPerQuestion }
    questions/{qId}: { songId, order, text, answerType: "text"|"image"|"year"|"map",
                       options: { A, B, C, D } }   ← text eller imageId; för "year": { min, max }; för "map": { region }
    thread: { songIds: { sId: true },             ← Röd tråd, valfritt; saknas = ingen tråd
              durationMs, medleyMs }              ← tid för tråd-frågan, ms per låt i medleyt
  assets/{imageId}: "data:image/webp;base64,…"   ← se Bilder
  secret/                                ← bara admin
    joinCode                             ← kvällens lösenord, ligger i QR-koden
    correct/{qId}: "A"|"B"|"C"|"D"|år|{ lat, lng, region }   ← år som heltal för årtalsfrågor, plats för kartfrågor
    numbers/{class}/{number}: gId       ← serveringsordningen
    quizTimes/{qId}: { openedAt, durationMs }   ← skrivs med live/quiz, för stjärnorna
    leaderboard                          ← hela topplistan före avslöjandet
    thread: { answer, accepted: { k: "färg i titeln" },   ← Röd tråd: facit och godkända formuleringar
              titles: { sId: "Blue Christmas – Elvis Presley" } }
    threadGrades/{key}: "right"|"partial"|"wrong"        ← rättning per svarsgrupp (normaliserad text)
  live/                                  ← admin skriver, alla läser
    stage: "lobby"|"evening"|"wrapup"|"done"   ← kvällens tre lägen + klar
    tasting/{class}: { open, serving, next }   ← oberoende av quizet
    quiz: { state: "idle"|"playing"|"open"|"closed",
            songId, qId, openedAt, durationMs } ← openedAt = ServerValue.TIMESTAMP
    thread: { played,                            ← Röd tråd: antal trådlåtar som spelats
              state: "open"|"closed"|"graded",   ← saknas = tråd-frågan inte visad än
              openedAt, durationMs }
    wrapup: { step: "review"|"guess"|"thread"|"reveal", qId, revealStep: 0–4 }   ← "thread" bara med config/thread
    answered: { qId, count, total }      ← ”Har svarat x av y”; gäster får inte läsa andras svar
  reveal/                                ← admin kopierar hit vid avslöjande
    correct/{qId}, numbers/{class}/{number}
    thread: { answer, titles, stats: { right, lockedRight } }   ← skrivs i steget "thread"
  guests/{uid}: { name, class, joinCode, joinedAt }
  ratings/{uid}/{number}/{cId}: 1–5     ← numret inom gästens klass, sparas vid varje tryck
  answers/{qId}/{uid}: { choice, at }    ← choice: "A"–"D", heltal för årtal eller { lat, lng } för karta; at = ServerValue.TIMESTAMP
  notes/{uid}/{number}: "fritext"       ← egen anteckning per glögg, max 500 tecken
  guesses/{uid}: { map: { number: gId }, locked }   ← fylls i under provningen, låses i gissningssteget
  threadAnswers/{uid}: { text, at, locked, playedAtLock }   ← gästens trådsvar, max 80 tecken
  results/                               ← admin beräknar och skriver
    leaderboard/{uid}: { points, stars, rank, name }   ← name: gäster får inte läsa guests/
    gloggOfEvening/{class}: { gId, avg }
    thread/{uid}: { grade, bonus, points }        ← skrivs i steget "thread"; points ingår i leaderboard
```

**Glöggerna utan nummer.** `config/gloggs` saknar nummer, så *Kvällens glögger* kan visa bild och namn i blandad ordning (sorteras på gId, som är slumpmässigt). Ranking och gissning görs på nummer, och kopplingen nummer → glögg finns bara i `secret/` tills avslöjandet.

**Anteckningar.** Under betygen för varje glögg finns ett textfält, ”Egen anteckning”. Texten sparas i `notes/{uid}/{number}` med 600 ms fördröjning efter senaste tangenttryck och när fältet tappar fokus, så inget går förlorat om gästen laddar om. Anteckningen är gästens egen: bara gästen själv och admin kan läsa den, och den visas igen vid gissningen och avslöjandet som stöd (”Du skrev: kanel, för söt”). Den ingår inte i någon beräkning. Ligger kvar under gamla numret vid klassbyte och tas bort tillsammans med betygen.

**Gissning under provningen.** Sist i bedömningen av en glögg finns ”Vilken glögg tror du det är?” med bild och namn för glöggerna i gästens klass, från `config/gloggs`. Ett tryck skriver `guesses/{uid}/map/{number} = gId`; ett nytt tryck byter gissning och ”Vet inte” tar bort den. Gissningen är frivillig och påverkar inte betygen. En glögg som redan är gissad på ett annat nummer visas som ”gissad på nr 3”; väljs den ändå flyttas den hit och nr 3 blir tomt, så varje glögg bara kan vara gissad på ett nummer. Vid gissningssteget i rättningen visas alla gästens gissningar ifyllda; gästen fyller i de tomma, justerar och låser.

**Årtalsfrågor.** Med `answerType: "year"` svarar gästen med ett år i stället för A–D. `options` är då `{ min, max }`, tidslinjens första och sista år, och rätt år ligger som heltal i `secret/correct/{qId}`. Gästen drar på tidslinjen eller finjusterar med − och +; varje byte skrivs som `answers/{qId}/{uid}.choice` (heltal), precis som för vanliga frågor. Admin skapar frågan på *Förbered kvällen* med svarstypen *Årtal*, tidslinjens start och slut och rätt år. Gästerna ser bara tidslinjen, inte var rätt år ligger.

**Kartfrågor.** Med `answerType: "map"` svarar gästen med en plats. `options` är `{ region }`, kartbiten som kartan börjar på; gästen kan zooma (två fingrar) och flytta fritt. Varje tryck flyttar nålen och skrivs som `answers/{qId}/{uid}.choice = { lat, lng }`, avrundat till fyra decimaler. Rätt plats ligger som `{ lat, lng, region }` i `secret/correct/{qId}`, så att poängen kan räknas från facit ensamt. Admin skapar frågan på *Förbered kvällen* med svarstypen *Karta*, väljer kartbit och klickar där rätt plats ligger (eller skriver in latitud och longitud). Under kvällen ser admin allas nålar, och med *Visa rätt svar* också rätt plats och poängringarna. I rättningen ser gästen sin nål, rätt plats, ringarna och avståndet; admin ser allas nålar med namn och de fem närmaste.

**Gäst-id.** Varje gäst loggas in med Firebase Anonymous Auth. `uid` sparas av SDK:n i mobilens IndexedDB, så en omladdning ger samma gäst – det är sessionen kravspecen ber om. Byter gästen webbläsare blir det en ny användare; admin kan då ta bort dubbletten.

**Klassbyte.** Admin skriver `guests/{uid}/class`. Eventuella betyg, anteckningar och gissningar ligger kvar under gamla numren och räknas inte i den nya klassen (tas bort vid bytet).

## Realtid, tid och poängräkning

Admin-enheten är den enda som skriver till `live/`; alla mobiler prenumererar på den med `onValue` och renderar läget som står där – kvällens läge, provningen och quizet var för sig. Ingen mobil styr sitt eget flöde, så en omladdad mobil hamnar alltid rätt.

**Tre oberoende lägen.** Provningen (`live/tasting`) och quizet (`live/quiz`) har var sitt läge och kan vara aktiva samtidigt; `live/stage` säger bara om kvällen är *innan start*, *pågår* eller i *rättning och avslöjande* (`live/wrapup` styr stegen där). Varje knapp hos admin är en enda skrivning, t.ex. `live/tasting/vanlig/serving = 4` eller `live/quiz/state = "playing"`. Firebase skickar ändringen till alla anslutna klienter på under en sekund. Gästens startsida visar provningen; en öppen fråga (`quiz.state == "open"`) läggs som ett lager ovanpå och tas bort när tiden är ute, så gästen hamnar där hen var. Inga automatiska sidbyten när något stängs – gästen ser bara ett lugnt besked, t.ex. ”Provningen är stängd – tack för dina betyg”.

**Spela låt, sedan visa fråga.** *Spela låt* skriver `live/quiz = { state: "playing", songId, qId }` och startar Spotify; mobilerna visar ”Lyssna noga … Frågan kommer strax.” utan timer, och reglerna tar inte emot svar. *Visa fråga* skriver `{ state: "open", qId, openedAt: ServerValue.TIMESTAMP, durationMs }` och samma tider till `secret/quizTimes/{qId}`. Starttiden sätts alltså av Firebase, inte av admin-enhetens klocka. `live/quiz` skrivs över av nästa fråga, så det är `secret/quizTimes` som stjärnorna räknas från. Reglerna nekar `live/quiz` om tiderna inte stämmer med `secret/quizTimes`. När tiden gått ut sätter admin `state: "closed"`; fler frågor på samma låt går direkt från `closed` till `open`, och en ny låt börjar med *Spela låt* igen.

**Nedräkning på mobilen.** Mobilen läser `.info/serverTimeOffset` och räknar ned mot `openedAt + durationMs` i serverns tid. Glöggkoppen och sekunderna är bara visning; att ladda om sidan ändrar inte sluttiden.

**Svar.** Mobilen skriver `answers/{qId}/{uid} = { choice, at: ServerValue.TIMESTAMP }` vid varje byte. Databasreglerna godkänner bara skrivningen om frågan är den öppna och `now` är före sluttiden (se Säkerhet). Efter sluttiden avvisas alla skrivningar, så senast sparade svar och dess tidpunkt gäller – precis som kravspecens regel om att stjärnorna räknas från senaste bytet.

**Stjärnor.** Räknas från serverns tidsstämplar, för alla svar som ger poäng – rätt svar på vanliga frågor och årtal som är högst två år fel:

kvar = (openedAt + durationMs − at) / durationMs

| kvar | Stjärnor |
| --- | --- |
| > 0,75 | 3 |
| > 0,50 och ≤ 0,75 | 2 |
| > 0,25 och ≤ 0,50 | 1 |
| ≤ 0,25 | 0 |

**Poäng och topplista.** Vanliga frågor (text och bild) ger 2 poäng för rätt svar. En årtalsfråga ger

poäng = max(0, 3 − |choice − correct|)

alltså 3 poäng för exakt år, 2 för ett år fel, 1 för två år fel och annars 0. Båda frågetyperna ger drygt 1 poäng per gäst i snitt, så vikten blir ungefär lika och kvällen tål många årtalsfrågor. *Förbered kvällen* visar kvällens maxpoäng (2 per vanlig fråga, 3 per årtalsfråga). Admin-enheten räknar när rättningen börjar, eftersom den är den enda som kan läsa `secret/correct`, och skriver `results/leaderboard`. Sortering: poäng, sedan stjärnor, sedan namn. Lika poäng och lika stjärnor ger delad placering. Beräkningen är en ren funktion (`score(answers, correct, quizConfig, guests)`, där `quizConfig` är `secret/quizTimes`) som enhetstestas.

**Avslöjandet.** `live/wrapup/revealStep` går 0 → 4. Vid steg 0 skriver admin bara plats 5 och nedåt till `results/leaderboard`; vid steg 1–4 läggs 4:an, 3:an, 2:an och vinnaren till, en rad per steg. Topp 4 finns alltså inte i databasen innan de avslöjas – inte ens i nätverkstrafiken – vilket uppfyller ”ingen hint i förväg”. Hela listan hålls i admin-enhetens minne och i `secret/leaderboard`.

**Kvällens glögg.** Per klass: snittet av alla betyg på alla kriterier, där kriterier med `lowIsGood` räknas som 6 − värdet. Högst snitt vinner. Admin räknar och skriver `results/gloggOfEvening`. Anteckningar och gissningar räknas inte.

**Gissa glöggen.** Gissningarna görs löpande under provningen (se Datamodell) och låses i gissningssteget. När admin kopierat `secret/numbers` till `reveal/numbers` räknar varje mobil själv ”Du gissade 4 av 6 rätt”. Inget sparas centralt, eftersom gissningen inte är en tävling.

**Pokaler.** Pokalen på startsidan läses från `results/leaderboard/{uid}/rank` och ligger kvar så länge eventet finns i databasen.

## Röd tråd

4–6 av kvällens låtar har något gemensamt, och gästerna svarar i fritext vad det är. Tråden är valfri, och det finns högst en per quiz. Allt ligger i nya noder, så ett event utan tråd fungerar som förut. Design: [Julquiz – Röd tråd](https://claude.ai/artifact/8hd7osZPHbE9bM4ZDLtV9C), sammanfattad i [design.md](design.md).

**Förbered kvällen.** Ett eget kort, *Röd tråd*, under frågorna.
- I `secret/thread` skriver admin facit (”En färg i titeln”), godkända formuleringar och en titel per trådlåt.
- I `config/thread` väljer admin låtar, tid för tråd-frågan (standard 120 s) och sekunder per låt i medleyt (standard 10 s).
- Formuläret varnar om tråden har färre än 4 eller fler än 6 låtar, om quizets första eller sista låt ingår och om två trådlåtar ligger i rad.
- *Ta bort tråden* tar bort `config/thread` och `secret/thread`.
- Kvällens maxpoäng ökar med 7.

**Markering.** Gästen läser `config/thread/songIds`. När en trådlåt spelas eller dess frågor visas står ”Röd tråd n/N”. Där är n låtens plats bland trådlåtarna i `order` och N antalet trådlåtar. Låttitlarna ligger bara i `secret/` tills avslöjandet.

**Spelade trådlåtar.** *Spela låt* på en trådlåt skriver också `live/thread/played`, i samma `update()`. Värdet är antalet trådlåtar med `order` till och med den spelade låten, men aldrig lägre än nuvarande värde. Att spela om en låt ändrar alltså inget. Saknas `played` räknas det som 0.

**Gissning och låsning.**
- Kortet *Röd tråd* på gästens startsida skriver `threadAnswers/{uid} = { text, at }`, max 80 tecken. Som för anteckningarna skrivs det med 600 ms fördröjning.
- *Lås* skriver samma post med `locked: true` och `playedAtLock` = nuvarande `live/thread/played`. Reglerna kräver att värdet stämmer, så ingen kan låsa med ett påhittat tal.
- Efter låsning nekas alla skrivningar till posten.
- Gästen kan skriva utkast och låsa fram till att tråd-frågan stängs.

**Tråd-frågan.**
- När sista frågan är stängd visar kontrollpanelen *Visa Röd tråd-frågan*. Den skriver `live/thread = { state: "open", openedAt: ServerValue.TIMESTAMP, durationMs, played }` och startar medleyt.
- Gästen får frågan som ett lager över startsidan, med samma dämpade ljud som en quizfråga. Fältet är förifyllt med utkastet. Den som har låst ser sitt låsta svar.
- Nedräkningen räknas mot serverns tid, som för vanliga frågor. *+30 s* ökar `durationMs`.

**Trådmedley.** `src/medley.ts` på admin-enheten skickar ett vanligt `live/player/request` (`play`, `songId`, `startMs`) per trådlåt, med `medleyMs` mellan, och `stop` efter sista låten. Bryggan och Spotify-läget behöver ingen ändring. *Pausa*, *Nästa låt* och *Spela medleyt igen* finns i kontrollpanelen och i rättningsläget.

**Rättning när frågan stängs.**
- När tiden är slut, eller när admin trycker *Stäng och rätta tråden*, skrivs `live/thread/state = "closed"` och rättningsvyn öppnas.
- Svaren normaliseras: gemener, NFKC, skiljetecken bort och blanksteg ihopslagna. Lika svar blir en grupp.
- Grupper som matchar en normaliserad godkänd formulering blir *Rätt* automatiskt.
- Admin trycker *Rätt*, *Delvis* eller *Fel* för varje övrig grupp. Grupper som inte rättas räknas som *Fel*.
- *Klar – räkna poäng* skriver `secret/threadGrades/{key}` och `live/thread/state = "graded"`. Nyckeln är den normaliserade texten, och tom text blir `_tom`.
- Rättningsläget kan inte startas förrän tråden är rättad.
- Admin kan öppna rättningen igen och ändra den så länge steget `thread` inte har visats.

**Poäng.** Med N trådlåtar, och gästens grupp rättad som:

| Rättning | Poäng |
| --- | --- |
| Rätt, inte låst | 4 |
| Rätt, låst | 4 + min(3, N − playedAtLock) |
| Delvis | 2 |
| Fel eller inget svar | 0 |

Tråden ger inga stjärnor. `score()` får ett valfritt femte argument, `thread`, med `config/thread`, `threadAnswers` och `threadGrades`. Utan det blir resultatet exakt som i dag. Trådpoängen läggs till `points` i topplistan.

**Avslöjandet.**
- Rättningen får steget `thread` mellan `guess` och `reveal`, men bara när `config/thread` finns.
- Admin kopierar då facit och titlar till `reveal/thread`, räknar `stats` och skriver `results/thread/{uid}` för alla gäster.
- Gästen ser tråden, trådlåtarna med titel, sitt svar och sin poäng.
- *Spela medleyt igen* finns här.

**Regler.** Nytt i `database.rules.json`. Befintliga grenar ändras inte:

```json
"threadAnswers": {
  "$uid": {
    ".read": "auth.uid === $uid",
    ".write": "auth.uid === $uid && newData.exists() && data.child('locked').val() !== true && root.child('events/' + $e + '/config/thread').exists() && root.child('events/' + $e + '/live/stage').val() === 'evening' && (!root.child('events/' + $e + '/live/thread/state').exists() || (root.child('events/' + $e + '/live/thread/state').val() === 'open' && now <= root.child('events/' + $e + '/live/thread/openedAt').val() + root.child('events/' + $e + '/live/thread/durationMs').val()))",
    ".validate": "newData.child('text').isString() && newData.child('text').val().length <= 80 && newData.child('at').val() === now && (!newData.child('locked').exists() || (newData.child('locked').val() === true && newData.child('text').val().length > 0 && newData.child('playedAtLock').val() === (root.child('events/' + $e + '/live/thread/played').exists() ? root.child('events/' + $e + '/live/thread/played').val() : 0)))"
  }
}
```

De befintliga läsreglerna för gäster omfattar `config/thread`, `live/thread`, `reveal/thread` och `results/thread`. Admin-regeln omfattar `secret/thread` och `secret/threadGrades`.

Regeltester:
- **Godkänns:** utkast före och under tråd-frågan.
- **Nekas:**
  - skrivning efter sluttiden
  - skrivning efter låsning
  - skrivning utan `config/thread`
  - låsning med fel `playedAtLock`
  - text över 80 tecken
  - skrivning i någon annans post
  - läsning av `secret/thread`

**Kompatibilitet med befintliga event.** Ett redan upplagt quiz ska fungera och får inte ändras:
- Inga befintliga noder får nya obligatoriska fält, och inga värden byter betydelse. Det enda nya värdet i en befintlig nod är `wrapup.step = "thread"`, som bara används när `config/thread` finns.
- Saknas `config/thread` visas inget kort och ingen markering, steget `thread` hoppas över och `score()` räknar som i dag. Ett enhetstest kör `score()` mot en exporterad kopia av det befintliga eventet och jämför med dagens resultat.
- *Förbered kvällen* skriver bara med `update()` på egna sökvägar (`config/thread`, `secret/thread`). Den använder aldrig `set()` på `config` eller `secret`, så låtar, frågor och facit rörs inte. Tas en låt bort ur `config/songs`, tas den bort ur `config/thread/songIds` i samma `update()`.
- Ingen migrering behövs. Tråden läggs till i ett befintligt event genom att fylla i kortet *Röd tråd*.
- Före deploy av nya regler och ny kod: exportera eventet som JSON i Firebase-konsolen och kör regeltesterna i emulatorn mot den exporten.

## Ljud

Gästens telefon spelar ett kort ljud när något kräver uppmärksamhet. Allt sköts i klienten utifrån `live/`; inget nytt i databasen.

| Händelse | Utlöses när | Ljud | Övrigt |
| --- | --- | --- | --- |
| Ny glögg serveras | `live/tasting/{gästens klass}/serving` ändras till ett nytt nummer | Mjukt bjällerpling, ~1 s | Kortet för den nya glöggen blinkar till |
| Quizfråga visas | `live/quiz/state` går till `"open"` | Kort, dämpat ”ding”, ~0,3 s, lägre volym | `navigator.vibrate(150)` där det finns (Android) |

- **Upplåsning.** Webbläsare spelar bara ljud efter att gästen tryckt på sidan. Trycket på *Gå med* skapar en `AudioContext`, spelar ett tyst ljud och avkodar båda ljudfilerna i förväg. Efter omladdning är ljudet låst igen; då visas en liten knapp ”Slå på ljud” i hörnet tills gästen trycker någonstans.
- **Bara på ändringar.** Första värdet från `onValue` efter inloggning, omladdning eller återanslutning spelar inget ljud – bara en ändring därefter. Annars plingar alla telefoner när wifi hackar.
- **Av/på.** Gästens meny har ”Ljud” av/på, sparat i `localStorage` (standard: på). Vibrationen följer samma inställning.
- **Ljudfiler.** Två egna eller fritt licensierade korta filer i `public/sounds/` (OGG med MP3 som reserv), ~20 kB var.
- **Begränsningar.** Inget ljud när telefonen är låst eller webbläsaren ligger i bakgrunden; det skulle kräva push-notiser och installerad app på iPhone, vilket inte är värt det för en kväll. Ljudlöst läge på iPhone stänger normalt av webbljudet. Vibration fungerar inte på iPhone.

## Säkerhet och behörigheter

All behörighet ligger i Firebase-databasreglerna; Firebase-konfigurationen i klientkoden är publik och det är i sin ordning. Två lösenord skyddar kvällen, som kravspecen beslutat:

| Roll | Inloggning | Får |
| --- | --- | --- |
| Admin | Firebase Email/Password-konto, `uid` listat i `/admins` | Läsa och skriva allt i eventet |
| Gäst | Anonymous Auth + kvällens `joinCode` (i QR-länken) | Läsa `config`, `assets`, `live`, `reveal`, `results` och sina egna `notes`, `guesses` och `threadAnswers`; skriva bara sina egna noder, och bara när respektive läge är öppet |
| Okänd | – | Ingenting |

QR-koden pekar på `https://<användare>.github.io/glogg/#/?e=<eventId>&k=<joinCode>`. Gästen skriver `joinCode` i sin `guests/{uid}`-post, och regeln jämför med `secret/joinCode`, som gästen själv inte kan läsa. Den som saknar koden kommer inte in.

Utdrag ur reglerna (fullständig fil: `database.rules.json` i repot):

```json
{
  "rules": {
    "admins": { ".read": false, ".write": false },
    "events": {
      "$e": {
        ".read": "root.child('admins/' + auth.uid).exists()",
        ".write": "root.child('admins/' + auth.uid).exists()",
        "config":  { ".read": "data.parent().child('guests/' + auth.uid).exists()" },
        "live":    { ".read": "data.parent().child('guests/' + auth.uid).exists()" },
        "guests": {
          "$uid": {
            ".write": "auth.uid === $uid && !data.exists() && root.child('events/' + $e + '/config/joinOpen').val() === true",
            ".validate": "newData.child('joinCode').val() === root.child('events/' + $e + '/secret/joinCode').val() && newData.child('name').isString() && newData.child('name').val().length <= 30"
          }
        },
        "notes": {
          "$uid": {
            ".read": "auth.uid === $uid",
            "$n": {
              ".write": "auth.uid === $uid && root.child('events/' + $e + '/live/tasting/' + root.child('events/' + $e + '/guests/' + $uid + '/class').val() + '/open').val() === true",
              ".validate": "!newData.exists() || (newData.isString() && newData.val().length <= 500)"
            }
          }
        },
        "guesses": {
          "$uid": {
            ".read": "auth.uid === $uid",
            "map": {
              "$n": {
                ".write": "auth.uid === $uid && data.parent().parent().child('locked').val() !== true && (root.child('events/' + $e + '/live/tasting/' + root.child('events/' + $e + '/guests/' + $uid + '/class').val() + '/open').val() === true || root.child('events/' + $e + '/live/wrapup/step').val() === 'guess')",
                ".validate": "!newData.exists() || root.child('events/' + $e + '/config/gloggs/' + newData.val() + '/class').val() === root.child('events/' + $e + '/guests/' + $uid + '/class').val()"
              }
            },
            "locked": {
              ".write": "auth.uid === $uid && data.val() !== true && root.child('events/' + $e + '/live/wrapup/step').val() === 'guess'"
            }
          }
        },
        "answers": {
          "$q": {
            "$uid": {
              ".write": "auth.uid === $uid && root.child('events/' + $e + '/live/quiz/state').val() === 'open' && root.child('events/' + $e + '/live/quiz/qId').val() === $q && now <= root.child('events/' + $e + '/live/quiz/openedAt').val() + root.child('events/' + $e + '/live/quiz/durationMs').val()",
              ".validate": "newData.child('at').val() === now && ((root.child('events/' + $e + '/config/questions/' + $q + '/answerType').val() !== 'year' && newData.child('choice').isString() && newData.child('choice').val().matches(/^[ABCD]$/)) || (root.child('events/' + $e + '/config/questions/' + $q + '/answerType').val() === 'year' && newData.child('choice').isNumber() && newData.child('choice').val() % 1 === 0 && newData.child('choice').val() >= root.child('events/' + $e + '/config/questions/' + $q + '/options/min').val() && newData.child('choice').val() <= root.child('events/' + $e + '/config/questions/' + $q + '/options/max').val()))"
            }
          }
        }
      }
    }
  }
}
```

Reglerna jämför med respektive läge i stället för en gemensam fas: `ratings` och `notes` kräver `live/tasting/{class}/open == true`, `answers` kräver `live/quiz/state == "open"` och `guesses/map` kräver att provningen i gästens klass är öppen eller att `live/wrapup/step == "guess"`. Att låsa (`locked`) går bara i gissningssteget. Därför kan en gäst ranka, gissa och svara på en fråga under samma minut.

`answers` valideras efter frågetyp: A–D för text och bild, ett heltal mellan `options/min` och `options/max` för årtal. `ratings` valideras också på värde 1–5 och att numret finns i gästens klass; `notes` på sträng med max 500 tecken (tom anteckning tas bort); `guesses` på att glöggen finns i gästens klass, och alla skrivningar nekas när `locked` redan är sant. Att en glögg bara är gissad på ett nummer sköts i klienten. Reglerna testas med Firebase Emulator Suite och `@firebase/rules-unit-testing` innan kvällen: en gäst utan kod, ett svar efter sluttiden, ett svar medan låten spelas men frågan inte visats, ett svar på fel fråga, en läsning av `secret/`, en läsning av någon annans anteckning, en anteckning över 500 tecken, en gissning på en glögg i fel klass, en gissning efter låsning, ett årtal utanför tidslinjen, ett årtal med decimaler, en bokstav på en årtalsfråga och ett årtal på en vanlig fråga ska alla nekas – och en rankning eller gissning medan en fråga är öppen ska godkännas.

**Missbruk.** Anonymous Auth kan i teorin användas för att skapa många konton, men utan `joinCode` går det inte att skriva något. Admin stänger registreringen (`config/joinOpen = false`) när alla är inne. Firebase App Check med reCAPTCHA är ett tillval som inte behövs för en privat fest.

## Spotify-integration

Admin-enheten styr Spotify direkt från webbläsaren med Spotify Web API; ingen server behövs, så det fungerar på GitHub Pages. Musiken spelas i Spotify-appen på admin-enheten eller i en ansluten högtalare (Spotify Connect).

- **Inloggning:** Authorization Code med PKCE, som är gjort för appar utan server och saknar client secret. Redirect-URI: `https://<användare>.github.io/glogg/` (plus `http://127.0.0.1:5173/` för utveckling). Token sparas i admin-enhetens `sessionStorage` och förnyas med refresh token.
- **Scopes:** `user-read-playback-state` och `user-modify-playback-state`.
- **Välj enhet:** `GET /v1/me/player/devices` → admin väljer t.ex. ”MacBook” eller ”Fredriks iPad” under *Spela på*, med knappen *Uppdatera enheter*. Vald enhet sparas så att `play` alltid skickar `device_id`.
- **Spela låt:** `PUT /v1/me/player/play?device_id=…` med `{ uris: [spotifyUri], position_ms: startMs }`. Anropas av knappen *Spela låt*, innan frågan visas; övriga frågor på samma låt rör inte uppspelningen.
- **Enheter som inte syns:** listan visar bara enheter där Spotify-appen är vaken och inloggad på samma konto – en iPad försvinner när iOS söver appen. Vid *Uppdatera enheter* visas instruktionen ”Öppna Spotify på enheten, spela och pausa en låt, stäng av automatisk låsning”. Syns enheten men är inaktiv flyttas uppspelningen dit med `PUT /v1/me/player` och `{ device_ids: [id], play: false }`.
- **Spela låten igen** (rättningsläge): samma anrop.
- **Spotify-länkar:** admin klistrar in `https://open.spotify.com/track/<id>`; appen gör om den till `spotify:track:<id>` och spelar inte upp något förrän kvällen.

**Krav från Spotify.** Appen registreras som en Development Mode-app på developer.spotify.com. [Sedan februari 2026](https://developer.spotify.com/blog/2026-02-06-update-on-developer-access-and-platform-security) kräver det att appägaren har Spotify Premium, och appen får högst fem auktoriserade användare. Det räcker: bara admin loggar in mot Spotify; gästerna rör aldrig Spotify.

**Reserv om API:t krånglar.** Spotify har aviserat att Development Mode får färre endpoints. Om uppspelningsanropen inte fungerar visar kontrollpanelen i stället ”Starta låt 2 – *Last Christmas* från 0:45”, och admin startar låten för hand från en färdig spellista i rätt ordning. Quizet fungerar likadant; bara automatiken försvinner. Spotify-anropen ligger i en egen modul (`src/spotify.ts`) så att reserven är en flagga.

## Bilder

Bilder sparas i databasen som komprimerad WebP, inte i Firebase Storage, eftersom Storage numera kräver betalplanen Blaze. En glöggbild eller svarsbild skalas i webbläsaren till max 800 px och ~80 kB och sparas i `assets/{imageId}`.

- **Uppladdning:** fil väljs på *Förbered kvällen* → `<canvas>` → `toDataURL('image/webp', 0.8)`.
- **Länk:** appen försöker hämta bilden och komprimera den på samma sätt. Blockerar sajten hämtningen (CORS) sparas länken som den är, och admin får en varning om att ladda ned och ladda upp bilden i stället.
- **Förladdning:** när gästen går med hämtas alla `assets` en gång (`get`, inte prenumeration) och läggs i minnet. Inget laddar mitt i quizet.
- **Storlek:** 10 glögger + 12 frågor × 4 bildsvar ≈ 60 bilder ≈ 5 MB. 30 gäster ger ~150 MB nedladdning, långt under gratisgränsen.

## Deploy och miljöer

Koden ligger i ett GitHub-repo och publiceras med GitHub Actions till GitHub Pages vid varje push till `main`.

- **Bygg:** Vite → `dist/` → `actions/upload-pages-artifact` + `actions/deploy-pages`. `base: '/glogg/'` i Vite-konfigurationen.
- **Routing:** hash-routing (`#/admin`), eftersom GitHub Pages saknar omskrivning till `index.html` för djuplänkar.
- **Firebase:** ett projekt, `glogg-mingel`. `github.io`-domänen läggs till under Authorized domains. Reglerna deployas med `firebase deploy --only database` från samma repo.
- **Lokalt:** `npm run dev` mot Firebase Emulator Suite, så att testkvällar inte skräpar ned riktig data.
- **Generalrep:** en testkväll med 3–4 mobiler på riktiga Pages-adressen några dagar innan. Testa ljudet på både iPhone och Android, med och utan ljudlöst läge.

## Kostnad

Allt ryms i gratisnivåerna: 0 kr.

| Tjänst | Gratisgräns | Kvällens behov |
| --- | --- | --- |
| GitHub Pages | 100 GB trafik/mån, 1 GB sajt | < 1 MB app |
| Firebase Realtime Database (Spark) | 100 samtidiga anslutningar, 1 GB lagrat, 10 GB nedladdat/mån | ~30 anslutningar, ~10 MB, ~200 MB |
| Firebase Authentication | Anonymous och Email/Password utan kostnad | ~30 konton |
| Spotify | Development Mode | Admins Premium-konto |

## Risker

| Risk | Konsekvens | Åtgärd |
| --- | --- | --- |
| Spotify stänger av uppspelningsanropen i Development Mode | Ingen automatisk uppspelning | Manuell spellista (se Spotify), testas i förväg |
| Dåligt wifi hemma | Mobiler halkar efter | Firebase återansluter själv; svar sparas lokalt och skickas, men nekas efter sluttiden. Ha gästnätets QR-kod uppsatt |
| Gäst byter webbläsare eller rensar data | Ny användare, förlorade betyg | Admin kan slå ihop eller ta bort dubbletter |
| Ljudet hörs inte (låst skärm, ljudlöst läge, omladdad sida) | Gästen missar att en glögg serveras | Ljudet är bara en extra signal; startsidan visar alltid vad som serveras, och admin säger till högt |
| Admin-enheten laddas om mitt i | Inget tappas: allt läge ligger i `live/` | Admin loggar in igen och fortsätter |
| Vi vill inte ha en ny molntjänst | – | Azure-varianten nedan |

**Azure-variant (plan B).** I Alla Lirar-prenumerationen: Azure Static Web Apps (gratisplanen) serverar samma frontend, med inbyggda Azure Functions som API. Realtid via Azure Web PubSub (gratisnivån har 20 samtidiga anslutningar, för lite för 30 gäster – Standard kostar några kronor för en kväll), eller Server-Sent Events från Functions. Data i Table Storage. Functions sätter tiden och kontrollerar svaren i stället för databasregler. Frontenden byts bara i `src/data/`, men API:t är ~10 endpoints extra att bygga och testa.

## Byggplan

Varje steg är en milstolpe i GitHub, med issues under.

1. **Spike, 1 kväll:** Spotify PKCE + `play` med `position_ms` från en GitHub Pages-sida. Avgör om automatisk uppspelning fungerar.
2. **Grund:** Vite + React + TypeScript, designtoken från designcanvasen, Firebase-projekt, Pages-deploy, emulator.
3. **Registrering och startsida:** QR, namn, klassval, session, kontrollpanel med fas och antal gäster.
4. **Förbered kvällen:** formulär för glögger, kriterier, låtar och frågor, bildkomprimering.
5. **Glöggprovning:** servering per klass, ranking, *Kvällens glögger*.
6. **Musikquiz:** nästa fråga, timer mot servertid, svar, live-fördelning, Spotify.
7. **Rättning, gissning och avslöjande:** `score()` med tester, topplista steg för steg, pokaler, Kvällens glögg.
8. **Härdning:** databasregler med tester, generalrep med riktiga mobiler.

## Uppgifter: Röd tråd

Tio steg, i milstolpen *12. Röd tråd*. Steg 1 skyddar det befintliga eventet och görs först.

1. Exportera det befintliga eventet som JSON och lägg en kopia i testerna. Skriv ett test som kör `score()` mot kopian och jämför med dagens resultat.
2. Typer och datalager för `config/thread`, `secret/thread`, `secret/threadGrades`, `live/thread`, `threadAnswers`, `reveal/thread` och `results/thread`, i `src/types.ts` och `src/data/`. Allt är valfritt, och saknad tråd betyder ingen tråd.
3. Databasregler för `threadAnswers`, med tester i emulatorn, också mot det exporterade eventet.
4. Kortet *Röd tråd* på *Förbered kvällen*: facit, godkända formuleringar, titlar, låtval med varningar, tid och medley. Bara `update()` på egna sökvägar, och en borttagen låt tas bort ur `songIds`.
5. *Spela låt* skriver `live/thread/played` i samma `update()`. Markeringen ”Röd tråd n/N” på ”Lyssna noga …” och på frågan.
6. Gästens kort på startsidan: utkast med fördröjning, låsning med bekräftelse och visning av bonusen.
7. Tråd-frågan: *Visa Röd tråd-frågan*, ett lager hos gästen med förifyllt utkast, nedräkning, *+30 s* och ljud.
8. `src/medley.ts`: spela trådlåtarna i följd via `live/player/request`, med *Pausa*, *Nästa låt* och *Spela medleyt igen*.
9. Rättningsvyn: normalisering, gruppering, automatiskt *Rätt*, *Rätt*/*Delvis*/*Fel*, `threadGrades` och `state = "graded"`. Rättningsläget är spärrat tills tråden är rättad. `score()` med tråd, och tester för: inte låst, låst efter 0–5 spelade, *Delvis*, *Fel* och inget svar.
10. Steget `thread` i rättningen: `reveal/thread`, `results/thread` och gästens avslöjandevy. Generalrep med och utan tråd.
