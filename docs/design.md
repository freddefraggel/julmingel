# Design

Källa: [Designcanvas](https://claude.ai/artifact/9RMonfT3HJ84ksjJFVr3PB). En kopia av varje skärm ligger i [`design/`](design/) som `.dc.html`. Filerna är referens för layout, text och färger, inte kod att bygga vidare på. Markupen använder canvasens egna format (`<x-dc>`, `{{hål}}`, `<sc-for>`), så den ska översättas till React-komponenter.

## Färger

| Roll | Hex |
| --- | --- |
| Bakgrund (vinröd) | `#2B1015` |
| Ytor, kort | `#3D1A20`, `#4A222A`, `#5A2C34` |
| Text (ljus) | `#F7ECDC` |
| Dämpad text | `#D9C3AE`, `#B89C88`, `#7A4A50` |
| Accent (guld) | `#E8B04B`, ljusare `#F3C873` |
| Rosé | `#D98A7E` |
| Rätt / positivt (grön) | `#8FBF9A`, mörk `#1F3A28` |
| Fel / varning (röd) | `#C4454F` |

## Typsnitt

- Rubriker: **Fraunces** (serif)
- Brödtext och knappar: **Nunito** (sans-serif)

Båda via `@fontsource`, inga externa fontanrop.

## Skärmar

Gästens mobil, 390×844:

| Fil | Skärm | Issue |
| --- | --- | --- |
| `Main.dc.html` | 1. Registrera: namn, Vanlig/Alkoholfri, Gå med | #6 |
| `HemStart.dc.html` | 2a. Hem innan start: välkomst och ”Ikväll” i tre steg | #59 |
| `Hem.dc.html` | 2. Hem under kvällen: ett glöggkort (Ranka nr X, Se kvällens glögger), quizrad, ”Ny quizfråga!” när en fråga är öppen | #59, #58 |
| `Ranka.dc.html` | 3. Ranka glögg: välj nummer, 1–5 per kriterium | #13 |
| `Glogger.dc.html` | 3b. Kvällens glögger: i hemlig ordning | #14 |
| `Gissa.dc.html` | 4. Gissa glöggen: nummer → glögg, Lås mina gissningar | #21 |
| `QuizLyssna.dc.html` | 5a. Låten spelas: ”Lyssna noga … Frågan kommer strax.”, ingen timer | #56 |
| `QuizFraga.dc.html` | 5. Quizfråga: textsvar, glöggkopp-timer, stjärnor, ”Till provningen” | #16, #58 |
| `QuizBild.dc.html` | 5b. Quizfråga med bildsvar | #16 |
| `QuizSvar.dc.html` | 6. Tiden är ute: låst svar, tillbaka till provningen efter några sekunder | #16, #58 |
| `RattningGast.dc.html` | 7a. Rättning: rätt svar, eget svar, poäng hittills | #19 |
| `TopplistaAvslojas.dc.html` | 7b. Topplistan avslöjas | #20 |
| `Topplista.dc.html` | 7c. Topplista med Kvällens glögg och Dina gissningar | #20, #21 |
| `HemPokal.dc.html` | 8. Hem efter kvällen, med pokal | #22 |

Admin-enheten, 1280×800:

| Fil | Skärm | Issue |
| --- | --- | --- |
| `AdminKontroll.dc.html` | Styr kvällen: tre lägen överst, kolumnerna Glöggprovning och Musikquiz parallellt (Spela låt → Visa fråga) | #57, #56 |
| `QRSkarm.dc.html` | Välkomstskärm med QR för surfplatta, 1280×800 | #60 |
| `QRA4.dc.html` | Välkomstaffisch A4 för utskrift, 794×1123, ljus bakgrund | #60 |
| `AdminKonfig.dc.html` | Förbered kvällen: glögger, kriterier, låtar, frågor, Spela på + Uppdatera enheter | #9, #10, #11, #61 |
| `AdminGlogg.dc.html` | Glöggprovning, detaljvy: serveras nu, nästa, hela ordningen | #12 |
| `AdminRattning.dc.html` | Rättningsläge | #19 |
| `AdminTopplista.dc.html` | Avslöja topplistan | #20 |

Årtalsfrågan har en egen canvas: [Julquiz – Vilket år kom låten?](https://claude.ai/artifact/1vcCe8NbHo1x3Lbfk8uFVy). Skärmarna finns inte i `design/`, så canvasen är referensen. Poängen visas för gästen som 3 p exakt rätt, 2 p ett år ifrån och 1 p två år ifrån.

| Skärm | Innehåll | Storlek |
| --- | --- | --- |
| Gäst – frågan är öppen | ”Vilket år kom låten?”: valt år i stort, − och + för att finjustera, tidslinje mellan `min` och `max` att dra på, rutor med 3/2/1 p, glöggkopp-timer och ”Sparat – du kan ändra tills tiden är ute” | 390×844 |
| Gäst – rättning | Rätt år, eget svar (”ett år ifrån”), tidslinje med poängzonerna runt rätt år och markeringar för Du och Rätt, poäng och stjärnor, gästernas snitt | 390×844 |
| Admin – skapa årtalsfråga | *Förbered kvällen*: svarstypen Text (A–D), Bild (A–D) eller Årtal; tidslinjens start och slut, rätt år, förhandsvisning av tidslinjen | 720×900 |
| Admin – svar i realtid | Staplar per år med rätt år markerat, antal exakt rätt, antal som får poäng (±2 år) och snittgissning | 720×600 |

## Röd tråd

Röd tråd har en egen canvas: [Julquiz – Röd tråd](https://claude.ai/artifact/8hd7osZPHbE9bM4ZDLtV9C). Skärmarna finns inte i `design/`, så canvasen är referensen. Gästen kan gissa och låsa när som helst, svarar efter sista frågan och får tråden avslöjad sist. Admin väljer tråd och låtar, spelar trådmedleyt och rättar svaren i grupper när frågan stängs.

| Skärm | Innehåll | Storlek |
| --- | --- | --- |
| Gäst – startsidan med Röd tråd-kortet | Kortet *Röd tråd* med utkast, *Lås* och vad låsningen ger i bonus | 390×844 |
| Gäst – trådlåt spelas | ”Lyssna noga …” med markeringen ”Röd tråd n/N” | 390×844 |
| Gäst – Röd tråd-frågan efter sista frågan | Lager över startsidan med förifyllt utkast (eller låst svar) och glöggkopp-timer | 390×844 |
| Gäst – tråden avslöjas | Tråden, trådlåtarna med titel, gästens svar och poäng | 390×844 |
| Admin – Förbered kvällen: Röd tråd | Facit, godkända formuleringar, låtval med titlar och varningar, tid för frågan och sekunder per låt i medleyt | 720×960 |
| Admin – tråd-frågan pågår, trådmedley | Nedräkning, *+30 s*, medleyt med *Pausa*, *Nästa låt* och *Spela medleyt igen* | 720×640 |
| Admin – rätta tråden när frågan stängs | Svaren grupperade, automatiskt *Rätt* för godkända formuleringar, *Rätt*/*Delvis*/*Fel* per grupp och *Klar – räkna poäng* | 720×900 |

Poängen visas som Rätt 4 p, Delvis 2 p och Fel eller inget svar 0 p. Låsbonusen ges bara vid Rätt: +1 p per trådlåt som inte hade spelats när gästen låste, max +3. Med 5 trådlåtar ger låsning efter 2 spelade 7 p, efter 3 spelade 6 p, efter 4 spelade 5 p och efter alla 4 p.
