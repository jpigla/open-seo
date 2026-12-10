# OpenSEO 0.1.35 auf Hetzner – Funktionsabgleich und Abnahme

Referenz ist Upstream `e00d5d6a1d06842a056f7cb75c858d6cc7c7c6e9` mit celld
0.5.1 und EveryApp SDK 0.4.2. Abgeglichen sind Projekt-Routen unter
`src/routes/_app/p/`, die Operator-, Report- und OAuth-Routen, das Toolregister
`src/server/mcp/server.ts`, Worker und Cron aus `wrangler.standalone.json`,
EveryApp-Capabilities aus `everyapp.config.ts` und die Modusgrenzen in
`docs/maintainers/every-app.md`. Lokale Belege sind keine Live-Abnahme.

| Funktion im Ausgangsstand                                                                                                   | Abhängigkeit und Umsetzung                                                                                                                                                                                                                          | Lokaler Beleg / Abnahme                                                                                                                                             |
| --------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Projekte, Rollen, Kontext, Einstellungen und Cookie-Präferenzen                                                             | Portal-authentik, frische RS256-App-Identität, aktuelle App-Freigabe, D1. Bestehende Projekt- und Rollenprüfungen, keine zweite OpenSEO-Sitzung.                                                                                                    | OIDC/PostgreSQL-Fixture, gültige und fremde org-ID im celld-Smoke, RPC-Header-Test. Browser-Sitzung und Projekt-Sichtbarkeit prüfen.                                |
| Keywords, SERP, gespeicherte Recherche, Domains, Backlinks, Brand Lookup, Local SEO                                         | DataForSEO oder SDK-Fallback zu treg, App-KV/D1. Gateway hält Schlüssel und lässt nur geschäftliche Read-Endpunkte zu.                                                                                                                              | Provider-Fallback-, Routen-, Credential- und Fehlerprüfungen. Mit Testkontingent fachliche Abrufe durchführen.                                                      |
| Rank Tracking, Local Rank und AI Visibility                                                                                 | D1/KV, Durables, celld-Workflows und Cron; DataForSEO/treg und ggf. OpenRouter.                                                                                                                                                                     | Build und Provider-Vertrag lokal. Manuelle Messung und geplanten Lauf mit kleinem Testdatensatz beobachten, inkl. Fehler und Retry.                                 |
| Local SEO und Karten in internen Reports/PDF                                                                                | Map Tiles API mit separatem Gateway-Key. Session-, Viewport- und 2D-Tile-Routen. Der Report-Frame hat nur einen kurzlebigen, räumlich begrenzten Map-Grant.                                                                                         | SDK-Pfad, Routen, Tile-Weitergabe, Public Marker und Grant-Tests. Zoom, Attribution und Export im Browser prüfen.                                                   |
| GSC                                                                                                                         | Pro Portalmitglied eine verschlüsselte Google-Verbindung. Scope `webmasters.readonly`, Sites, Search Analytics und Inspection.                                                                                                                      | OAuth-Code/PKCE, Zustand, Replay, getrennte Mitglieder, Refresh und Routen mit lokaler PostgreSQL-Fixture. Reale GSC-Property prüfen.                               |
| GA4 und kombinierte Performance                                                                                             | Dieselbe personenbezogene Verbindung. Scope `analytics.readonly`, Admin/Data APIs. Das Projekt nutzt die Verbindung des Mitglieds, das die Property hinzugefügt hat.                                                                                | GA4/GSC-Client- und Gateway-Tests. Auswahl, Kontrollbericht, kombinierten Bericht und Fehler nach Entzug prüfen.                                                    |
| Audit und Rendering, Bot-/Shopify-Crawler                                                                                   | celld-Audit-Worker und Workflow, interner Crawl-Gateway, optional Context.dev, separater Crawler-Zugang.                                                                                                                                            | Crawl-Gateway-Tests und Build. Realer HTML- und gerenderter Audit sowie geschützte Testseite offen.                                                                 |
| Context-Recherche, Prompt Explorer und SAM                                                                                  | Context/OpenRouter, ggf. DataForSEO/treg; SAM über beschränkten WebSocket-Gateway und vorhandene Agent-Rollen.                                                                                                                                      | Status/Fallback/API und WebSocket-Handshake lokal. Streaming und Wiederverbindung nach Rechteentzug über Traefik prüfen.                                            |
| Interne Reports, Templates, Widgets, Druck, JSON/CSV und Zeitpläne                                                          | D1/R2, Browser und vorhandene OpenSEO-Anwendungsrouten. Map-Grants und MCP-Ressourcen verwenden die Originalimplementierung.                                                                                                                        | Build, Grant-/MCP-Transporttests. Bericht erstellen, Widget/Export/Druck und einen geplanten Bericht öffnen.                                                        |
| MCP-Tools, strukturierte Ergebnisse und MCP-App-Ressourcen                                                                  | Gemeinsames Original-Toolregister mit nativen `openseo_<tool>`-Namen am Portal und Streamable HTTP. Bearer oder Portal-OAuth mit widerrufbarer, auf OpenSEO beschränkter Anmeldung. Die aktuelle App-Freigabe und Rolle werden pro Anfrage geprüft. | SDK-Katalogvergleich, abgewiesener mutierender RPC bei Lesezugriff, OAuth- und PostgreSQL-Tests. Einen zugelassenen Desktop-/Server-Client und Widgets live prüfen. |
| Datenübernahme aus kompatibler OpenSEO-Instanz                                                                              | Temporärer POST-Pfad mit signiertem öffentlichem Marker und Upstream-Einmalcode/Schemaabgleich. Bekannte eindeutige E-Mail-Adressen aus bestätigten Portal-Anmeldungen werden auf Mitglieder abgebildet.                                            | POST-/Marker-/Pfad-Tests. Isoliert Projekte, Reports/Dateien und Zuordnung prüfen. Andere Identitäten fallen gemäß Upstream an den Code-Ersteller.                  |
| Einrichtung, Neustart, Backup, Restore                                                                                      | Rootless Podman, systemd, RustFS, verschlüsseltes Off-Host-Backup. Portal-DB und passende Schlüssel mit sichern.                                                                                                                                    | Lifecycle-Tests und Build; echter Start, Speicher, Neustart, Last und isolierter Restore offen.                                                                     |
| Hosted-only: öffentliche Reports/Embeds, Stripe, Cloud-Abrechnung, Hosted-API-Key-/Gast- und Hosted-OAuth-Flows, Telemetrie | Schon im nativen Upstream-EveryApp-Profil nicht verfügbar. Kein Wechsel in den Hosted-Modus.                                                                                                                                                        | Keine Gleichwertigkeit zum gehosteten SaaS. Separate Produktentscheidung, Zugang und Freigabe erforderlich, falls diese Modi ebenfalls gefordert sind.              |
| Mehrere Apps und EveryApp-Plattformtools auf einem MCP-Endpunkt                                                             | Nur OpenSEO auf `/mcp`. Der native ToolBus kombiniert dort zusätzlich andere Apps und `everyapp_*`-Werkzeuge. Nicht portiert.                                                                                                                       | Ein OpenSEO-Client kann dessen Tools aufrufen, aber nicht mit demselben Endpoint andere Apps oder Workspace-Tools aufrufen.                                         |

## Native MCP-Nutzung und Grenzen

In OpenSEO `e00d5d6a` speist `src/server/everyapp/tools.ts` aus
`registerOpenSeoTools` ausschließlich den OpenSEO-Katalog und klassifiziert
Tools ohne `readOnlyHint` als schreibend. Die Aggregation passiert in EveryApp,
nicht in OpenSEO. Der Hetzner-Port übernimmt denselben Katalog, die
`openseo_`-Namen und diese Lese-/Schreibgrenze ohne Cloud-ToolBus. Da er den
OpenSEO-Transport nutzt, bleiben zusätzlich dessen Widget-Ressourcen
verfügbar. Manuelle Bearer-Aufrufer des vorigen Drafts müssen auf die
präfixierten Namen wechseln.

Der native Gateway-Seiteneinstieg mit Browser-Consent, Clientregistrierung
und PKCE funktioniert hier für vorab zugelassene exakte Rücksprung-URIs
(`OPENSEO_MCP_REDIRECT_URIS` in der Gateway-Env). Der Benutzer kann Schreibzugriff
auf Lesezugriff absenken. Anders als bei nativen EveryApp-Verbindungen gibt
es weder `offline_access`/Refresh noch offene DCR, Client-Metadaten-URLs oder
einen mobilen Plattform-Anmeldeweg. Nach einer Stunde ist neuer Consent
nötig. Clients, die einen variablen Callback-Port, Refresh oder einen anderen
Client-Authentifizierungsmodus verlangen, werden dadurch nicht abgedeckt.
Client und exakten Callback für ARD-46 bestätigen. Dauerhafte OAuth-Verbindungen
und plattformweite MCP-Aufrufe erfordern eine eigene Freigabe und Umsetzung,
wenn sie für den vorgesehenen Betrieb nötig sind. Die vorhandenen
OpenSEO-App- und Toolfunktionen benötigen diese Plattformfunktionen nicht.

## Schritte für ARD-46

1. **Vorbereiten.** Geprüfte App-/Gateway-SHAs und den gebauten App-Image-Digest
   notieren. Port 18446, freien Arbeitsspeicher, CNI-Netz, App-Pfad und
   Rootless-UIDs nach Betriebsanleitung prüfen. Portal-DB samt passenden
   Secrets vor den additiven Migrationen 002–004 verschlüsselt extern sichern.
2. **Konfigurieren.** Exakte App-Subdomain und authentik-Callback zum vorhandenen
   Gateway einrichten. Für Google einen Web-OAuth-Client mit dem Portal-Callback
   `https://<portal>/connect/google-workspace/callback` und einen eingeschränkten
   Map-Tiles-Key bereitstellen. Search Console API, Analytics Admin/Data und Map
   Tiles aktivieren. Google-Testkonten brauchen echte Leserechte auf getrennten
   Properties. Provider-Testschlüssel und Budgets separat hinterlegen.
   Authorization, OAuth-Code, State, Transfer-Code und Map-Grant nicht loggen.
3. **Dienst und Identität.** Auf dem Server `systemctl --user status open-seo.service`
   und `curl -sS -o /dev/null -w '%{http_code}\n' http://127.0.0.1:18446/api/health`
   prüfen. Der Direktzugriff muss 401 liefern. Über den Launcher mit zwei Konten
   anmelden und eine App-Freigabe entziehen. Projektgrenzen und Cookies im
   Browser prüfen. SAM-Turn streamen lassen und Reconnect nach Entzug prüfen.
4. **Provider und Karten.** Einen Keyword-/SERP-Test abrufen. Je Konto Google
   verbinden, Consent abbrechen und neu beginnen, GSC- und GA4-Property auswählen,
   Search Analytics, Inspection und GA4-Bericht ausführen. Unberechtigtes Konto
   sowie den Widerruf prüfen. Map laden, zoomen, Copyright sowie Map im Report und PDF kontrollieren.
5. **MCP und Transfer.** Im Portal ein Token erzeugen und
   `https://<portal>/mcp` mit Bearer verwenden. Dann im vorgesehenen MCP-Client
   Discovery, DCR und den authentik-Rücksprung mit dem registrierten Callback
   durchlaufen. Consent einmal verweigern und danach nur Lesezugriff erlauben.
   `initialize`, `tools/list`, `openseo_list_projects`, einen Provider-Tool-Aufruf
   und das GSC-Widget samt Daten-Refresh prüfen. `openseo_create_project` darf bei
   Lesezugriff weder sichtbar noch aufrufbar sein. Mit separater Schreibfreigabe
   ein Wegwerfprojekt erstellen und einen Widget-Schreibaufruf prüfen. Ohne
   Token, nach Entzug der App-Freigabe und nach Widerruf muss 401 folgen.
   Keine Rücksprung-Query, Authorization-Header oder Consent-Daten protokollieren.
   Für Transfer nur ein Wegwerf-Projekt auf identischem Schema verwenden.
   Konten vorher anmelden, Flag danach zurücknehmen.
6. **Jobs und Audit.** Einen Rank- und einen Report-Zeitplan im Testprojekt
   auslösen. Beide müssen zum vorgesehenen Zeitpunkt ein dauerhaft abrufbares
   Ergebnis liefern. Einen auditierbaren Testhost erst ohne Rendering, dann
   mit Context.dev prüfen. Für die renderabhängige Seite muss der zweite Crawl
   den erst clientseitig erzeugten Inhalt erkennen.
7. **Neustart und Restore.** Beide Dienste kontrolliert neu starten. Projekte,
   Grants und Google-Verbindung müssen erhalten bleiben. Das verschlüsselte
   Backup in separater Umgebung wiederherstellen und prüfen. Bei Kopien
   produktive Zeitpläne und externe Provider-Aufrufe deaktivieren. Pro Test
   Datum, SHA, Testkonto-Kürzel, Ergebnis und ggf. HTTP-Status dokumentieren.

Quellen: [Google Web-OAuth](https://developers.google.com/identity/protocols/oauth2/web-server),
[Map Tiles Session](https://developers.google.com/maps/documentation/tile/session_tokens),
[Upstream EveryApp-Profil](../../docs/maintainers/every-app.md).
