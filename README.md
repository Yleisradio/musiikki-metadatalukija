# Metatietolukija

React-sovellus lukee audiotiedoston metatiedot ja esittää oleellisimmat niistä jäsenneltynä, käyttämällä kirjastoa music-metadata-browser. Sovellus esittää myös kirjaston palauttamat metatiedot muokkaamattomana omassa sarakkeessaan (pois lukien kuvien binääridata).

Metatiedot on vain luettavissa. Ne kopioidaan tästä sovelluksesta ja liitetään Tempo CMS:ään, jossa niitä voidaan myös editoida. Sovellus on päivittäisessä tuotantokäytössä Yle Arkistossa.

## Ominaisuudet

- **Tiedoston valinta:** Audiotiedoston voi avata raahaamalla sen sovellukseen tai valitsemalla sen tiedostovalitsimesta.
- **Tiedostoon tallennettujen metatietojen lukeminen:** Hyödyntää `music-metadata-browser`-kirjastoa esimerkiksi kappaleen nimen, esittäjien, albumin, uranumeron, tekijöiden, julkaisuvuoden, ISRC-koodin, musiikkilajin ja levymerkkitietojen lukemiseen, kun tiedot ovat saatavilla.
- **Unicode-normalisointi:** Normalisoi tekstikenttiä Unicode NFC -muotoon. Esimerkiksi ä-, ö- ja å-kirjainten erilliset kirjain- ja tarkemerkit yhdistetään yhtenäiseen esitysmuotoon.
- **Yleistiedot:** Näyttää tiedostosta saadut (oleelliset) metatiedot jäsenneltynä.
- **Metadatanäkymä:** Muuntaa tiedostometadatan track.json-rakenteeseen saatavilla olevien kappale-, albumi-, esittäjä- ja custom-tietojen osalta. Järjestelmäkohtaisia tunnisteita ja oikeustietoja ei päätellä puuttuvasta lähdedatasta.
- **Muokkaus ja lähetys:** Track-metadataa voi muokata lomakkeella ja kopioida Tempo CMS:ään.
- **JSON-esitystapa:** Metatietoja voi tarkastella tekstimuotoisena JSONina.
- **Metadatan vertailu:** Muokkausvälilehdellä lomake, muokattu metadata ja alkuperäinen metadata näkyvät suurilla näytöillä rinnakkain. Molemmat metadatanäkymät voi piilottaa erikseen.
- **Kappale- ja albumitietojen Apple Music -linkit:** Muodostaa linkit julkaisun Apple Music -sivulle, jos tiedostoon on tallennettu vastaavat Apple-tunnisteet.


## Projektirakenne

- `frontend/` sisältää TypeScriptillä toteutetun React-käyttöliittymän.
- `backend/` sisältää TypeScriptillä toteutetun Node.js-taustapalvelun.

Frontendin `src/App.tsx` koostaa näkymät. Hakemiston `src/hooks/` hookit
hallitsevat tiedostonlukemisen ja metadatan lähetyksen tilaa sekä ilmoituksia.
`src/services/readAudioMetadata.ts` lukee audiotiedoston ja valmistelee sen
metadatan. Hakemiston `src/utils/` funktiot muodostavat yleistiedot,
muuntavat metadatan lähetettävään rakenteeseen ja päivittävät lomakkeen dataa.
Komponentti- ja yksikkötestit sijaitsevat testattavien moduulien vieressä;
`src/App.test.tsx` kattaa sovelluksen työnkulut.

Backendissä `src/server.ts` alustaa ja käynnistää palvelimen, `src/routes.ts`
määrittelee rajapinnat ja `src/errors.ts` käsittelee niiden virheet.

Käyttöliittymä käyttää Bootstrap 5:n responsiivista ruudukkoa, kortteja,
välilehtiä, painikkeita ja apuluokkia. Bootstrapin CSS tuodaan npm-paketista
tiedostossa `frontend/src/index.tsx`; näkymien tila hallitaan Reactilla ilman
Bootstrapin JavaScript-lisäosia. Sovelluskohtaiset tyylit ovat tiedostossa
`frontend/src/App.css`.

## Käynnistys Docker Composella

Käynnistä frontend ja backend projektin juurihakemistosta:

```bash
docker compose up --build
```

Frontend avautuu osoitteessa http://localhost:3000. 
frontendin `/api/`-pyynnöt välitetään backendille.

Frontend käyttää Node.js 24 LTS:ää. Paikalliseen kehitykseen vaaditaan Node 24
tai uudempi; version voi valita esimerkiksi `nvm use` -komennolla
hakemistossa `frontend/` (`.nvmrc`). Dockerin frontend-build käyttää samaa
Node-versiota.

Frontendin voi käynnistää myös paikallisesti komennolla `npm start`
hakemistossa `frontend/`, kun backend on käynnissä Docker Composella.
Kehityspalvelin välittää `/api/`-pyynnöt osoitteeseen `http://localhost:3001`
ja poistaa `/api`-etuliitteen, kuten Dockerin Nginx-välityskin.

Backendin TypeScript-koodin voi kääntää hakemistossa `backend/` komennolla
`npm run build`.

Frontendin voi kääntää ja sen tyypit tarkistaa hakemistossa `frontend/`
komennoilla `npm run build` ja `npm run typecheck`. Frontendin nykyiset
TypeScript-testit voi suorittaa komennolla `npm test -- --watchAll=false`.

Frontendin tuotantobuildi sisältää source mapit, joiden mukana lähdekoodi on
selaimen saatavilla. Kahden riippuvuuden npm-paketeista puuttuvat map-tiedostot
palautetaan hakemistosta `frontend/source-maps/` ennen buildia ja
kehityspalvelimen käynnistystä. Kartat vastaavat lukittuja riippuvuusversioita;
versioita päivitettäessä generaattorin versiot ja lähdecommitit tulee päivittää
ja kartat muodostaa uudelleen komennolla
`npm run generate:dependency-source-maps` (vaatii verkkoyhteyden).
Generaattori tarkistaa käännetyn JavaScriptin ennen karttojen tallentamista.
Riippuvuuksien lähdekoodin lisenssiehdot sisältyvät buildin tiedostoon
`source-map-licenses.txt`.

## Track-rajapinta

Backend tarjoaa rajapinnan `POST /tracks`, joka näkyy Docker Composessa
käyttöliittymälle osoitteessa `/api/tracks`. Rajapinta hyväksyy vain
`multipart/form-data`-pyynnön, jossa on `audio`-tiedosto ja `payload`-kentässä
JSON-muotoinen metadata. Backend lähettää metadatan JSON-muodossa ja audion
alkuperäisinä tavuina erillisinä POST-pyyntöinä. Molempien polussa on sama,
jokaista lähetystä varten generoitu tunniste: `metadata-lukija/{id}/metadata`
ja `metadata-lukija/{id}/audio`. Audiotiedoston enimmäiskoko on 400 MiB;
backend käyttää sen käsittelyyn väliaikaista levytilaa ja poistaa tiedoston
pyynnön jälkeen.

Välityksen kohteet asetetaan kunkin ympäristön ympäristömuuttujilla
`TRACK_METADATA_BASE_URL` ja `TRACK_AUDIO_BASE_URL`. Ne ovat täydellisiä
HTTP(S)-perusosoitteita, joiden mahdollisen polun perään edellä mainitut
polut lisätään. Molemmat asetukset vaaditaan. Esimerkiksi Docker Composessa
ne voi antaa juurihakemiston `.env`-tiedostossa tai komentoympäristössä:

```text
TRACK_METADATA_BASE_URL=http://host.docker.internal:8080
TRACK_AUDIO_BASE_URL=http://host.docker.internal:8080
TRACK_FORWARD_USERNAME=kehittaja
TRACK_FORWARD_PASSWORD=salasana
```

Paikallisen vastaanottajan Basic-tunnistautumista varten asetetaan molemmat
`TRACK_FORWARD_USERNAME` ja `TRACK_FORWARD_PASSWORD`; samaa tunnusta käytetään
molempiin pyyntöihin. Jätä molemmat pois, kun tunnistautumista ei tarvita.
Käytä oikeille tunnuksille salaisuuksien hallintaa äläkä tallenna niitä
versionhallintaan. Basic-tunnus kulkee salaamattomana ilman HTTPS:ää.
Composessa `localhost` viittaa backend-konttiin, joten isäntäkoneen palveluun
voi viitata esimerkiksi osoitteella `host.docker.internal`.

Rajapintaa voi kutsua esimerkiksi näin:

```bash
curl -X POST http://localhost:3000/api/tracks \
  -F 'audio=@esimerkki.m4a;type=audio/mp4' \
  -F 'payload={"tracks":[{"title":"Esimerkki"}]}'
```

Onnistunut välitys palauttaa HTTP 202 -vastauksen, kun molemmat vastaanottavat
rajapinnat ovat vastanneet onnistuneesti; tämä ei takaa vastaanottajan pysyvää
tallennusta. Jos metadata onnistuu mutta audio epäonnistuu, vastaanottajalle voi
jäädä keskeneräinen pari. Uusi lähetys saa uuden tunnisteen; vastaanottajan
tulee vanhentaa keskeneräiset parit. Puuttuva tai virheellinen välitysasetus
palauttaa HTTP 503 ja vastaanottajan virhe HTTP 502. Virheellinen JSON palauttaa
HTTP 400 ja muu kuin multipart-sisältötyyppi HTTP 415. Lokituksen tasoa voi
säätää ympäristömuuttujalla `LOG_LEVEL` (oletus `info`).

Backendin testit voi suorittaa hakemistossa `backend/` komennolla `npm test`.
