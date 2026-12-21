# Vakantieserver: Weerlab draaien terwijl de Mac Studio uit staat

Met `vakantie.sh` neemt een gehuurde Hetzner-server tijdelijk alle automatische taken van de Mac Studio over:
Weerlab, de data voor data.weerlab.nl en de gladheidstaken van Meteobewaking. Na de vakantie gaat alles
terug naar de Mac Studio en wordt de server verwijderd. Je betaalt alleen voor de uren dat de server bestaat,
plus een kleine maandprijs voor de bewaarde kopie (snapshot).

## Eenmalig voorbereiden (op de Mac Studio)

1. Maak een account op [hetzner.com](https://www.hetzner.com/cloud) en een project "Weerlab".
2. Maak in dat project een API-token (Security → API tokens, lezen en schrijven).
3. Installeer de hulpmiddelen en koppel het token:
   ```bash
   brew install hcloud rsync
   hcloud context create weerlab      # plak het token
   ```
4. Installeer de gratis app **ntfy** op je telefoon. Draai `cloud/vakantie.sh` één keer: dat maakt
   `~/.weerlab-cloud/instellingen` aan met een geheim meldingen-onderwerp (`NTFY_TOPIC`). Abonneer je in de app op dat onderwerp.
5. Bouw de basis (duurt 1 à 3 uur, vooral het kopiëren):
   ```bash
   cloud/vakantie.sh bouw
   ```
   Halverwege vraagt het script om een sleutel als *deploy key* (met "Allow write access") toe te voegen op
   <https://github.com/aldused/weerkaarten/settings/keys>. Daarmee mag de server naar GitHub pushen, en alleen naar deze repository.

## Menubalk-app (Mac Studio en MacBook)

```bash
bash cloud/menubalk/installeer.sh
```

Rechtsboven verschijnt **☁︎ uit** of **☁︎ aan** (met **⚠︎2** als er twee taken mislukt zijn). Via het menu:
status bekijken, de server aan- of uitzetten, mislukte taken bekijken, een taak herstarten en inloggen.
Aan- en uitzetten kan alleen op de Mac waar de taken normaal draaien (`HOOFD_MAC` in de instellingen);
op de MacBook zijn die knoppen grijs, de rest werkt wel. Op de MacBook ook eenmalig
`brew install hcloud` en `hcloud context create weerlab` doen. Verwijderen: `bash cloud/menubalk/installeer.sh --verwijder`.

## Op vakantie

| Moment | Opdracht (op de Mac Studio) |
| --- | --- |
| Vlak voor vertrek | `cloud/vakantie.sh aan` |
| Onderweg kijken | de menubalk-app, of `cloud/vakantie.sh status` / `ssh` (ook vanaf de MacBook) |
| Na terugkomst | `cloud/vakantie.sh uit` |

`aan` kopieert de laatste stand naar de server, zet de taken op de Mac Studio uit (ook na een herstart) en zet ze op
de server aan. `uit` doet het omgekeerde, haalt nieuwe data en archieven terug naar de Mac Studio en verwijdert de
server. Gebruik `uit --bewaar` als je de snapshot wilt bijwerken (sneller bij de volgende keer `aan`).

## Ingrijpen onderweg

Log in met `cloud/vakantie.sh ssh` (of Termius op je iPhone, gebruiker `aldus`) en gebruik:

```
weerlab status            welke taken draaien, welke zijn mislukt
weerlab log radar         laatste regels van het logboek van een taak
weerlab herstart radar    taak nu opnieuw starten
weerlab stop / start      alles uit of aan
weerlab schijf            vrije schijfruimte
```

Mislukt een taak, dan krijg je een pushbericht in ntfy (hetzelfde bericht hoogstens eens per 6 uur).

## Hoe het werkt

- **Zelfde paden als op de Mac.** Op de server is `/Users/aldus` een verwijzing naar `/home/aldus`, en
  `/usr/local/bin/python3`, `/opt/homebrew/bin/rclone` enz. bestaan ook. De scripts hoeven dus niet te veranderen.
- **Taken.** `launchd_naar_systemd.py` leest de plist-bestanden uit `~/Library/LaunchAgents` en maakt er
  systemd-timers van, met dezelfde tijden (de server staat op Nederlandse tijd). Overgeslagen worden: de
  MacBook-controle, de MacBook-pull, de Mac-back-up en het jaarlijkse gladheidsbesluit.
- **Mac-specifieke opdrachten.** `stat -f %m` en `osascript`-meldingen worden op de server vertaald
  (zie `shims/`). Meldingen gaan naar ntfy.
- **Beveiliging.** Inloggen alleen met SSH-sleutel, geen wachtwoorden, firewall met alleen SSH open,
  automatische beveiligingsupdates, fail2ban. Geheimen staan in `/etc/weerlab/secrets.env`, alleen leesbaar
  voor de Weerlab-gebruiker. De GitHub-sleutel van de server werkt alleen voor deze repository.
- **Wat wordt gekopieerd.** `KNMI_Project` (zonder grote caches), `~/Library/Application Support/weerlab`,
  de Meteobewaking-mappen in `Documents`, en de instellingen voor rclone, Open-Meteo en X. Geheimen die als
  `export KNMI_API_KEY=...` (en dergelijke) in `~/.zshrc` staan, gaan naar `/etc/weerlab/secrets.env`.

## Bekende aandachtspunten

- Drie scripts gebruiken `sed -i ''` (macOS-vorm); die moeten in de testweek gecontroleerd worden.
- De gladheidstaak van Meteobewaking logt in met de persoonlijke wrangler-login uit
  `Meteobewaking/state/cloudflare-auth`. Beter is een eigen Cloudflare API-token met alleen D1-rechten.
- Doe de eerste keer een proefdag terwijl je thuis bent: `aan` 's ochtends, de site en `weerlab status`
  in de gaten houden, `uit` 's avonds. Zo vind je ontbrekende onderdelen vóór de echte vakantie.

## Testen

```bash
python3 -m unittest discover -s cloud/tests
```
