# OpenSEO auf Hetzner vorbereiten

Dieses Profil startet die Upstream-Standalone-Edition 0.1.35 (Quellstand
`e00d5d6a1d06842a056f7cb75c858d6cc7c7c6e9`) mit Rootless Podman 4.9 und einem
systemd-Benutzerdienst. Es verwendet celld, RustFS, den Crawl-Gateway und Nginx
aus dem Upstream-Stack. Es benötigt weder Cloudflare noch die Portal-Datenbank.
Profil und Port sind absichtlich **nur für privaten Zugriff** vorbereitet.

## EveryApp-Profil mit gemeinsamem Login und Providern

Das EveryApp-Profil setzt den ergänzenden Hetzner-Gateway-PR im EveryApp-Fork
voraus. Der Launcher und OpenSEO verwenden dieselbe authentik-Anmeldung. Die
Gateway-Cookies bleiben hostgebunden, und OpenSEO legt weder ein Passwortkonto
noch eine Browser-Sitzung an. Der Gateway prüft Portalmitgliedschaft und
App-Freigabe und stellt pro Anfrage eine kurzlebige RS256-Identität für
`ard` / `every-ard-openseo` aus. Eine freigegebene Mitgliedschaft in der
Portalgruppe `openseo-admin` ergibt die OpenSEO-Rolle `admin`. Alle anderen
freigegebenen Mitglieder sind `member`. Der OpenSEO-SDK prüft Signatur,
Issuer, Audience und Organisation, bevor OpenSEO routet. OpenSEO prüft
Projekt- und Sitzungsrechte weiterhin selbst.

Für DataForSEO oder treg, Context.dev und OpenRouter verwendet der SDK
seinen normalen Binding-Vertrag über einen expliziten HTTPS-Adapter.
Das Gateway hält die Provider-Keys. OpenSEO hat nur ein zufälliges,
appgebundenes Transport-Token. Interaktive Provider-Anfragen tragen zusätzlich
das signierte Benutzer-JWT und werden erneut auf die aktuelle App-Freigabe
geprüft. App-Hintergrundarbeit darf keinen Benutzer wählen. Bestehende
organisationseigene Zeitpläne enden daher nicht automatisch mit dem
Rechteentzug eines einzelnen Mitglieds.

### Vorbereitung für eine spätere Abnahme

1. Das Standalone-Image aus dem geprüften Fork mit
   `deploy/standalone/Dockerfile` für Linux/amd64 und
   `--build-arg OPENSEO_BUILD_AUTH_MODE=everyapp` bauen. Das ursprüngliche
   gepinnte Release-Image kann den neuen Modus nicht starten. Im Env-File
   `OPENSEO_DEPLOY_MODE=everyapp`, den unveränderlichen Digest oder die
   lokale Image-ID in `OPENSEO_IMAGE`, `GATEWAY_URL=https://<Portalhost>`
   und die private Pod-IP in `OPENSEO_APP_IP` setzen. Keine Provider-Keys
   in der App-Env-Datei hinterlegen. Ein lokales Passwort-Bootstrap entfällt.
2. Mit dem Dienstkonto ein isoliertes internes Podman-Netz
   `ard-app-openseo` mit kollisionsfreiem Subnetz und ein separates
   Egress-Netz `ard-openseo-egress` vorsehen. Der Gateway gehört nur in
   das interne App-Netz. Seine App-Registry bekommt den festen Nginx-Origin
   `http://<OPENSEO_APP_IP>:80`. Runtime, RustFS und Crawl-Gateway
   binden innerhalb des Pods ausschließlich an Loopback.
   Einziger Host-Port bleibt `127.0.0.1:18446`.
3. Unter `config/everyapp/` nur den **öffentlichen** Gateway-Schlüssel als
   `identity-public.pem` und das appgebundene Transport-Token als
   `provider-token` ablegen. Ein zufälliger Wert aus `openssl rand -hex 32`.
   Die separate Gateway-Datei erhält denselben Wert in `token` und die
   echten Provider-Keys. Die Init-Phase liest beide App-Dateien mit
   rootless Unter-UIDs. Für Rotation die Eigentümer im Podman-Namespace
   prüfen. Backups der Worker-Konfiguration enthalten das Transport-Token.
4. App-Subdomain und exakten OIDC-Callback am Portal einrichten. Traefik
   routet die App-Subdomain an den **Gateway**, nicht an Nginx. Den
   ausgehenden HTTPS-Aufruf des Pods an den Portalhost und das Zertifikat
   prüfen. Gateway und Proxy dürfen Authorization weder protokollieren
   noch in Fehlermeldungen ausgeben.
5. Mit Testkonten prüfen, dass das Portal-Login ohne OpenSEO-Passwort
   weiterverwendet wird, ein Konto ohne Freigabe und falsche Audience
   abgewiesen werden, POST-Origin und App-Cookies geschützt bleiben und
   SAM nach Rechteentzug keine neue Socket-Verbindung erhält. Ein
   bestehender Socket wird spätestens nach 110 Sekunden getrennt.
   DataForSEO/treg und OpenRouter mit Testbudget prüfen. Unauthentifiziert
   muss Nginx auf `/api/health` HTTP 401 liefern, der private DB-Probe
   `/_openseo/ready` ist nur innerhalb des Pods erreichbar.

GSC und GA4 nutzen eine gemeinsame Google-Verbindung pro Portalmitglied.
Maps nutzt den separaten Map-Tiles-Key des Gateways. MCP-Agents erhalten ein
persönliches, widerrufbares Token aus EveryApp. Die Migration aus einer
kompatiblen OpenSEO-Instanz lässt sich zeitweise freigeben. Funktionsmatrix
und Abnahme stehen in [FEATURE-PARITY.md](FEATURE-PARITY.md).

Quellen: [Standalone](../standalone/compose.yaml),
[EveryApp-Integration](../../docs/maintainers/every-app.md),
[Podman-Pod](https://docs.podman.io/en/v4.9.3/markdown/podman-pod-create.1.html).

## Separates Passwortprofil für privaten Einzelbetrieb

Nur für den Einzelbetrieb ohne EveryApp und erst ausführen, wenn die
Installation beauftragt ist. Die allgemeinen Schritte für Rootless Podman,
systemd und die Datenverzeichnisse gelten für beide Profile. Als
Dienstkonto prüfen:

- x86-64, 4-KiB-Speicherseiten, rootless Podman mit cgroups v2 und
  slirp4netns. Den Benutzerdienst für automatischen Betrieb nur bei aktiviertem
  Linger und nach erfolgreicher Abnahme einschalten.
- `127.0.0.1:18446` muss frei sein. Die Anwendungscontainer nutzen gemeinsam einen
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
curl -fsS http://localhost:18446/api/health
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

Für die erste Anmeldung einen SSH-Tunnel verwenden, der lokal auf Port 18446
bindet (`ssh -N -L 127.0.0.1:18446:127.0.0.1:18446 …`), und
`http://localhost:18446` öffnen. Browser-Anmeldung, geschlossene öffentliche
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

## Öffentliche Freigaben und Restore

Öffentliche Reports und Embeds sind im Hetzner-EveryApp-Profil optional.
Aktiviere `OPENSEO_PUBLIC_REPORTS=1` nur in beiden Diensten gemeinsam und
setze in der App-Env eine mit `openssl rand -hex 16` erzeugte
`OPENSEO_PUBLIC_REPORT_GENERATION`. Der Worker leitet daraus und aus dem
vorhandenen Operator-Secret seinen Freigabeschlüssel ab. Der Salt ist
kein Ersatz für das Secret. Das öffentliche App-Routing muss die
Token-Pfade von Zugriffslogs ausschließen.

Bei einem Restore die öffentliche Freigabe in App und Gateway abschalten.
Vor der Wiederfreigabe eine **neue** Generation setzen. Die neue Generation
entwertet Report- und Embed-Links sowie Map-Grants aus alten Backups, ohne
die gespeicherten Berichte zu löschen. Gewollte Links nach Sichtung
deaktivieren und neu freigeben. Die Prüfschritte in der
[Funktionsmatrix](FEATURE-PARITY.md) decken die alten Links und den Zugriff
auf bewusst neu freigegebene Daten ab.
