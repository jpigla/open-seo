# OpenSEO auf Hetzner vorbereiten

Dieses Profil startet die Upstream-Standalone-Edition 0.1.35 (Quellstand
`e00d5d6a1d06842a056f7cb75c858d6cc7c7c6e9`) mit Rootless Podman 4.9 und einem
systemd-Benutzerdienst. Es verwendet celld, RustFS, den Crawl-Gateway und Nginx
aus dem Upstream-Stack. Es benötigt weder Cloudflare noch die Portal-Datenbank.
Profil und Port sind absichtlich **nur für privaten Zugriff** vorbereitet.

## EveryApp ist kein austauschbarer Reverse Proxy

Der Hetzner-Port der Toolbox prüft Portal-Freigaben und signiert für registrierte
Apps eine kurzlebige RS256-Identität. Er gibt jedoch keine App-Cookies weiter und
akzeptiert keine Upgrades. Standalone braucht Better-Auth-Cookies, eigene
OAuth-Callbacks und für SAM WebSockets. Die Registrierung als HTTP-Upstream
ersetzt diese Verträge nicht. Den Dienst daher nicht in `apps.json` eintragen
und keine Gateway-Identität aus Browser-Headern übernehmen.

Auch `AUTH_MODE=everyapp` ist hier kein Umschalter. Das Standalone-Image akzeptiert
nur `password` oder `local_noauth`. Der EveryApp-Build verlangt zusätzlich zum
Identitätsvertrag unter anderem Worker-Bindings für Provider und Audit, die
lokale Gateway-Variante bietet diese nicht.

Für eine spätere Freigabe gibt es zwei verschiedene Ziele:

- **Launcher-Verweis mit getrennten Konten**. Die Toolbox braucht einen eigenen
  Link-Typ ohne Proxying. OpenSEO behält App-Konten und wird erst nach gesicherter
  Ersteinrichtung separat per HTTPS geroutet. Dafür vorab Zugriff am Rand,
  öffentliche Origin, Cookies, OAuth-Callbacks, WebSockets und Ratenlimits
  festlegen. Toolbox-Rechteentzug beendet keine OpenSEO-Sitzung.
- **EveryApp-SSO und gemeinsame Provider**. Separaten App-/Gateway-Port
  spezifizieren. Er muss Organisation, Rollen, Sperrung, Provider und
  Hintergrundjobs abbilden. Den JWT-Vertrag und jede fehlende Fähigkeit erst
  nachweisen, bevor Passwortanmeldung oder App-Schutz entfallen.

Quellen: [Standalone](../standalone/compose.yaml),
[EveryApp-Integration](../../docs/maintainers/every-app.md),
[Podman-Pod](https://docs.podman.io/en/v4.9.3/markdown/podman-pod-create.1.html).

## Spätere private Erstinbetriebnahme

Erst ausführen, wenn die Installation beauftragt ist. Als Dienstkonto prüfen:

- x86-64, 4-KiB-Speicherseiten, rootless Podman mit cgroups v2 und
  slirp4netns. Den Benutzerdienst für automatischen Betrieb nur bei aktiviertem
  Linger und nach erfolgreicher Abnahme einschalten.
- `127.0.0.1:18444` muss frei sein. Die Anwendungscontainer nutzen gemeinsam einen
  privaten Pod-Netznamespace ohne Verbindung zu Toolbox-App-Netzen. Nur Nginx
  erhält ein Portmapping. Loopback schützt nicht vor anderen lokalen Benutzern.
- Upstream benötigt mindestens 4 GiB verfügbaren RAM. Vor Start unter laufender
  Toolbox prüfen. Der Pod erhält maximal zwei CPUs, celld 2 GiB Container-RAM und
  1,5 GiB internen RSS-Schwellwert. Beim ersten parallelen Crawl zusätzlich RAM,
  OOM-Ereignisse, freien Plattenplatz und Antwortzeiten beider Dienste beobachten.
  Volumes und Journal brauchen eigene Kapazitätsüberwachung.

Unter `/srv/apps/open-seo` einen nur für das Dienstkonto zugänglichen App-Pfad
anlegen. Den geprüften Checkout als `src/` ablegen. Die Env-Vorlage nach
`config/open-seo.env` kopieren (Modus 0600) und zwei unterschiedliche zufällige
RustFS-Zugangswerte und bei Bedarf Provider-Keys setzen. Keine Env-Datei in
`src/` ablegen. Der Zugriff auf Schlüssel in den Containern entspricht dem
Zugriff auf das Dienstkonto.

Für eine leere Datenbank `OPENSEO_BOOTSTRAP_EMAIL` in der Env-Datei setzen
und ein starkes initiales Passwort in `config/bootstrap-password` (Modus 0600)
hinterlegen, ohne es als Kommandozeilenargument oder im Shell-Verlauf zu
speichern. Der Dienst legt den ersten Admin über den privaten Upstream-
Operator-Endpunkt an. Nginx startet erst, wenn die offene Ersteinrichtung
nachweislich geschlossen ist. Nach erfolgreicher Anmeldung die temporäre
Passwortdatei und die Bootstrap-Variable entfernen.

Die drei im Skript festgeschriebenen Images vorab als Dienstkonto per
`podman pull <image@sha256:…>` laden. Den Podman-eigenen Infra-Container
(catatonit/Pause) bei der ersten Abnahme mitprüfen. Die Unit in
`~/.config/systemd/user/open-seo.service` ablegen. Danach:

```sh
systemd-analyze --user verify ~/.config/systemd/user/open-seo.service
systemctl --user daemon-reload
systemctl --user start open-seo.service
curl -fsS http://localhost:18444/api/health
journalctl --user -u open-seo.service -n 100 --no-pager
```

Der Dienst signalisiert erst nach Initialisierung, Migration und erfolgreicher
Prüfung über Nginx sowie direkt gegen RustFS und den Crawl-Gateway
Bereitschaft. Das ersetzt keine Funktionsprüfung. Bei drei
aufeinanderfolgenden fehlgeschlagenen Prüfungen startet systemd den Pod neu, mit
maximal drei Startversuchen in 30 Minuten. Container-Logs stehen über
`podman logs open-seo-hetzner-<storage|runtime|init|crawl|web>` und nach
Entfernen der Container über das Journal (zum Beispiel
`journalctl --user CONTAINER_NAME=open-seo-hetzner-init`) zur Verfügung.

Für die erste Anmeldung einen SSH-Tunnel verwenden, der lokal auf Port 18444
bindet (`ssh -N -L 127.0.0.1:18444:127.0.0.1:18444 …`), und
`http://localhost:18444` öffnen. Browser-Anmeldung, geschlossene öffentliche
Registrierung, eine Einladung und einen Dienstneustart mit unverändertem
Zustand prüfen. Unter Last einen erlaubten
externen Probe-Crawl sowie die tatsächlich benötigten Provider-Funktionen
prüfen. Upstream blockiert private Crawl-Ziele. Der Test darf keine privaten
Netze scannen. Rank Tracking/Keywords brauchen DataForSEO oder treg, SAM
OpenRouter, gerenderte Audits Context.dev und GSC/GA4 einen eigenen Google-Client
mit passenden Callback-URLs. Keine produktiven Keys für Basisprüfungen nötig.

## Daten, Backup und Rollback

`data/storage` hält den dauerhaften RustFS-Zustand, `data/config` enthält
Deployment-Konfiguration und Geheimnisse, `data/runtime` dient celld und
`data/web-config` enthält die erzeugte Nginx-Konfiguration. Der Benutzerdienst
entfernt beim Stop nur den Pod. Podman setzt Unter-UIDs für die Bind-Mounts
(`:U`), daher Daten nicht mit einfachem Kopieren als Dienstkonto sichern.

Für ein konsistentes Backup den Dienst nach Abschluss aktiver Jobs stoppen.
Den gesamten Datenbaum und die Env-Datei mit Eigentümern über `podman unshare`
archivieren, direkt an einen genehmigten externen Empfänger verschlüsseln,
anschließend Dienst starten und prüfen. Vor Freigabe einen Restore in einer
isolierten Instanz testen, inklusive Konten, Projekten und deaktivierter
Ausführung produktiver Zeitpläne. Keine unverschlüsselten Zwischenarchive
ablegen. Off-Host-Ziel, Aufbewahrung und Alarm für ausbleibende Backups sind
vor Produktionsbetrieb festzulegen.

Für Updates ohne automatische Registry-Pulls die Digests im Code anpassen und
die zugehörigen Upstream-Migrationshinweise lesen. Vorher sichern. Bei einem
Fehler nach Datenmigration reicht ein Downgrade der Images nicht. Den
passenden Stand samt Daten und Env-Konfiguration wiederherstellen und prüfen.

## Prüfen ohne Installation

```sh
bash -n deploy/hetzner/open-seo.sh
python3 deploy/hetzner/test_open_seo.py
```

Die Tests prüfen den Aufrufvertrag mit Kommando-Doubles. Sie starten keine
Container. Die echte Podman-Inbetriebnahme, cgroup-Grenzen, Anmeldungen,
Provider, Last und Wiederherstellung sind Abnahmeprüfungen, keine Ergebnisse
dieser Tests.
