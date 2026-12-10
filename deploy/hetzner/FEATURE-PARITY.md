# OpenSEO 0.1.35 auf Hetzner – Funktionsabgleich und Abnahme

Referenz ist Upstream `e00d5d6a1d06842a056f7cb75c858d6cc7c7c6e9` mit celld
0.5.1 und EveryApp SDK 0.4.2. Abgeglichen sind Projekt-Routen unter
`src/routes/_app/p/`, die Operator-, Report- und OAuth-Routen, das Toolregister
`src/server/mcp/server.ts`, Worker und Cron aus `wrangler.standalone.json`,
EveryApp-Capabilities aus `everyapp.config.ts` und die Modusgrenzen in
`docs/maintainers/every-app.md`. Lokale Belege sind keine Live-Abnahme.

| Funktion im Ausgangsstand                                                           | Abhängigkeit und Umsetzung                                                                                                                                                                                                                                                                                         | Lokaler Beleg / Abnahme                                                                                                                                                                                   |
| ----------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Projekte, Rollen, Kontext, Einstellungen und Cookie-Präferenzen                     | Portal-authentik, frische RS256-App-Identität, aktuelle App-Freigabe, D1. Bestehende Projekt- und Rollenprüfungen, keine zweite OpenSEO-Sitzung.                                                                                                                                                                   | OIDC/PostgreSQL-Fixture, gültige und fremde org-ID im celld-Smoke, RPC-Header-Test. Browser-Sitzung und Projekt-Sichtbarkeit prüfen.                                                                      |
| Keywords, SERP, gespeicherte Recherche, Domains, Backlinks, Brand Lookup, Local SEO | DataForSEO oder SDK-Fallback zu treg, App-KV/D1. Gateway hält Schlüssel und lässt nur geschäftliche Read-Endpunkte zu.                                                                                                                                                                                             | Provider-Fallback-, Routen-, Credential- und Fehlerprüfungen. Mit Testkontingent fachliche Abrufe durchführen.                                                                                            |
| Rank Tracking, Local Rank und AI Visibility                                         | D1/KV, Durables, celld-Workflows und Cron; DataForSEO/treg und ggf. OpenRouter.                                                                                                                                                                                                                                    | Build und Provider-Vertrag lokal. Manuelle Messung und geplanten Lauf mit kleinem Testdatensatz beobachten, inkl. Fehler und Retry.                                                                       |
| Local SEO und Karten in internen Reports/PDF                                        | Map Tiles API mit separatem Gateway-Key. Session-, Viewport- und 2D-Tile-Routen. Der Report-Frame hat nur einen kurzlebigen, räumlich begrenzten Map-Grant.                                                                                                                                                        | SDK-Pfad, Routen, Tile-Weitergabe, Public Marker und Grant-Tests. Zoom, Attribution und Export im Browser prüfen.                                                                                         |
| GSC                                                                                 | Pro Portalmitglied eine verschlüsselte Google-Verbindung. Scope `webmasters.readonly`, Sites, Search Analytics und Inspection.                                                                                                                                                                                     | OAuth-Code/PKCE, Zustand, Replay, getrennte Mitglieder, Refresh und Routen mit lokaler PostgreSQL-Fixture. Reale GSC-Property prüfen.                                                                     |
| GA4 und kombinierte Performance                                                     | Dieselbe personenbezogene Verbindung. Scope `analytics.readonly`, Admin/Data APIs. Das Projekt nutzt die Verbindung des Mitglieds, das die Property hinzugefügt hat.                                                                                                                                               | GA4/GSC-Client- und Gateway-Tests. Auswahl, Kontrollbericht, kombinierten Bericht und Fehler nach Entzug prüfen.                                                                                          |
| Audit und Rendering, Bot-/Shopify-Crawler                                           | celld-Audit-Worker und Workflow, interner Crawl-Gateway, optional Context.dev, separater Crawler-Zugang.                                                                                                                                                                                                           | Crawl-Gateway-Tests und Build. Realer HTML- und gerenderter Audit sowie geschützte Testseite offen.                                                                                                       |
| Context-Recherche, Prompt Explorer und SAM                                          | Context/OpenRouter, ggf. DataForSEO/treg; SAM über beschränkten WebSocket-Gateway und vorhandene Agent-Rollen.                                                                                                                                                                                                     | Status/Fallback/API und WebSocket-Handshake lokal. Streaming und Wiederverbindung nach Rechteentzug über Traefik prüfen.                                                                                  |
| Interne Reports, Templates, Widgets, Druck, JSON/CSV und Zeitpläne                  | D1/R2, Browser und vorhandene OpenSEO-Anwendungsrouten. Map-Grants und MCP-Ressourcen verwenden die Originalimplementierung.                                                                                                                                                                                       | Build, Grant-/MCP-Transporttests. Bericht erstellen, Widget/Export/Druck und einen geplanten Bericht öffnen.                                                                                              |
| MCP-Tools, strukturierte Ergebnisse und MCP-App-Ressourcen                          | Gemeinsames Original-Toolregister mit nativen `openseo_<tool>`-Namen am Portal und Streamable HTTP. Bearer oder Portal-OAuth mit widerrufbarer, auf OpenSEO beschränkter Anmeldung. Workspace-OAuth nutzt für Widgets denselben OpenSEO-Transport. Die aktuelle App-Freigabe und Rolle werden pro Anfrage geprüft. | SDK-Katalogvergleich, abgewiesener mutierender RPC bei Lesezugriff, OAuth- und PostgreSQL-Tests. Einen zugelassenen Desktop-/Server-Client und Widgets live prüfen.                                       |
| Datenübernahme aus kompatibler OpenSEO-Instanz                                      | Temporärer POST-Pfad mit signiertem öffentlichem Marker und Upstream-Einmalcode/Schemaabgleich. Bekannte eindeutige E-Mail-Adressen aus bestätigten Portal-Anmeldungen werden auf Mitglieder abgebildet.                                                                                                           | POST-/Marker-/Pfad-Tests. Isoliert Projekte, Reports/Dateien und Zuordnung prüfen. Andere Identitäten fallen gemäß Upstream an den Code-Ersteller.                                                        |
| Einrichtung, Neustart, Backup, Restore                                              | Rootless Podman, systemd, RustFS, verschlüsseltes Off-Host-Backup. Portal-DB und passende Schlüssel mit sichern.                                                                                                                                                                                                   | Lifecycle-Tests und Build; echter Start, Speicher, Neustart, Last und isolierter Restore offen.                                                                                                           |
| Öffentliche Reports und Embeds                                                      | `/s/<token>`, Raw-Sandbox, PNG-Vorschau sowie `/e/<token>` und begrenztes Read-only-Widget-RPC. Signierter anonymer Perimeter, Capability an Restore-Generation gebunden, aktuelles Herausgeberrecht für Embeds.                                                                                                   | PostgreSQL/Gateway für Marker, Header, Frame-Ausnahme, Limits und verweigerten Zugriff. Vitest für Renderer, Token und Isolation. Live-D1/RustFS, fremde Frame-Origin und echte GSC-Daten bleiben ARD-46. |
| OAuth-Refresh und dynamische Callback-Ports                                         | PKCE bindet den Code exakt an Client, Ressource und vollständigen Rücksprung. Nur der Port einer explizit konfigurierten Loopback-IP samt Pfad darf variieren. Opt-in `offline_access` mit begrenzter rotierender Familie, Wiederverwendung widerruft auch Zugriffstokens.                                         | Negative Redirect-Fälle, einmalige Einlösung, Opt-in, Rotation, falscher Client/Scope, Replay und Sperre in lokalen Gateway-Tests. Chromium für Consent und Rücksprung.                                   |
| Mehrere Apps und EveryApp-Plattformtools auf einem MCP-Endpunkt                     | Nativer `@every-app/toolbus` aus EveryApp für explizit freigegebene SDK-Apps und Katalog/Discovery/Wrapper. Eigenes Scope `mcp:workspace`. Unterstützte Workspace-Verwaltung unten.                                                                                                                                | Zwei SDK-Verträge mit getrennten Audiences, Freigabeentzug, App-Rolle und Schreibsperre. Echter zweiter Dienst und MCP-Client in ARD-46.                                                                  |

## Upstream-Abgleich und verbleibende ToolBus-Grenzen

In OpenSEO `e00d5d6a` speist `src/server/everyapp/tools.ts` aus
`registerOpenSeoTools` ausschließlich den OpenSEO-Katalog. Tools ohne
`readOnlyHint` gelten als schreibend. Die Aggregation passiert in EveryApp,
nicht in OpenSEO. Der Hetzner-Port verbindet das geprüfte native
`packages/toolbus/src` mit PostgreSQL-Freigaben und dem internen SDK-Vertrag
`/__everyapp/tools/{list,call}`. Browser und OAuth verwenden weiterhin den
gleichen Gateway und dieselben Provider. Das frühere OpenSEO-only-Profil bleibt
inklusive Widget-Ressourcen über persönliches Bearer oder OAuth ohne
`mcp:workspace` verfügbar.

Workspace-OAuth sieht nur aktuell für die Person freigegebene MCP-Apps und
native `everyapp_*`-Katalog-, Such-, Aufruf- und Identitätswerkzeuge. Für
Clients, die pro Anfrage MCP Apps aushandeln, kommen die OpenSEO-Ressource und
die zugehörigen Quell-/Anzeige-Tools dazu. Der Gateway verwendet dieselbe
an die Person gebundene OpenSEO-Identität wie der direkte Zugang. Die
bestehende Risikoklasse bleibt bindend: Bei Lese-Scope ist GSC verfügbar,
der kontingentpflichtige SERP-Abruf und sein Anzeige-Tool nicht. Ohne
UI-Aushandlung bleibt der native Tool-Katalog unverändert.

### Plattformwerkzeuge im EveryApp-Referenzstand

Referenz sind die nativen Workspace-, Provider-, Sign-in- und MCP-App-Handler
aus dem EveryApp-Stand des Gateway-PRs vor diesem Nachtrag (`983a6f4d`).
Die Werkzeugnamen unten verwenden den nativen Präfix `everyapp_`.

| Fläche                             | Hetzner-Stand und lokaler Nachweis                                                                                                                                                                                                                                                                                                                                                                     | Restlücke                                                                                                                                                                                                                                                                                      |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Mitglieder, Rollen und Einladungen | Owner-Bootstrap über den Betreiber, rollenbeschränkte Änderungen, Deaktivierung und bestätigte Entfernung. Einladung per MCP anlegen/widerrufen, einmaligen Code im Portal übergeben und mit verifizierter E-Mail desselben OIDC-Issuers annehmen. Lokale OIDC-/Chromium-Tests für Annahme, Replay, falsche Identität, Rotation und Ablauf.                                                            | Kein Mailversand, kein Reset im Gateway. App-Freigaben werden separat vergeben; Mitglied entfernen löscht keine OpenSEO-Projekte.                                                                                                                                                              |
| Gruppen und App-Freigaben          | Verwaltete Gruppen erstellen, umbenennen, löschen und Mitglieder/Apps setzen. Direkte App-Freigaben separat lesen und ändern. Fremde Realms und unbekannte Apps werden nicht übernommen. Die Operator-Gruppen bleiben lesbar, aber über MCP unveränderbar. Lokale Gruppen-, Realm- und Grant-Tests.                                                                                                    | App-Registry, globales `everyone`, App-Änderung und -Löschung bleiben in Betreiberhand. Der Listenstand ist begrenzt, es gibt hier noch keine Mitglieder-Paginierung.                                                                                                                          |
| Audit und Agent Activity           | Additive PostgreSQL-Migration mit 90 Tagen Aufbewahrung, Cursor und Filtern. MCP-Verwaltungsänderungen und ihr Audit-Eintrag sind atomar. Owner-Bootstrap und Budgetabgleich erscheinen ebenfalls im Audit, direkte ACL-Eingriffe nicht. Toolaufrufe werden ohne Argumente, Ergebnisse oder Credentials protokolliert. PostgreSQL-Tests für Filter, Trennung, Cursor, erlaubte und blockierte Aufrufe. | Kein Vollabgleich mit den nativen Events, Abos, Webhook-Lieferungen oder allen Auth-/Provider-Ereignissen. Kein Ersatz der nativen Usage-Seite.                                                                                                                                                |
| API-Provider und Budgets           | Konfigurationsstatus ohne Secret-Werte. Monatliche USD-Grenze pro App oder Workspace-Standard, explizite Ausnahme und Nutzungsbericht für den OpenSEO-Proxy. Gemessen werden DataForSEO, treg und OpenRouter anhand gemeldeter Preise; PostgreSQL begrenzt Parallelität bei aktivem Cap. Lokal sind Aggregation, Mandantentrennung, Ablehnung, Freigabe und Restore geprüft.                           | Kein Prepaid-Hardlimit: Abschluss eines bereits begonnenen Aufrufs kann die Grenze überschreiten. Fehlende Kostenmeldungen oder abgelaufene, ungeklärte Aufrufe sperren die budgetierte App bis zum Betreiberabgleich. Andere Apps, Provider-Registry, dynamische Secrets und Composio fehlen. |
| Verbundene Google-Konten           | Google Workspace listen und lokal trennen, standardmäßig nur das eigene Konto. Admins können gezielt andere Mitglieder verwalten. Lokaler Widerruf entfernt Grant und laufende Anmeldeversuche. Tests für fremde Konten, fehlende Rechte und redigierte Daten.                                                                                                                                         | OpenSEO ist der einzige Google-Verbraucher. Keine App-spezifische Trennung bei verbleibender Google-Verbindung anderer Apps, kein externer Google-Widerruf. Letzterer kann im Google-Konto vorgenommen werden.                                                                                 |
| Sign-in-Katalog                    | `signin_list/show` bilden den lokalen authentik-OIDC-Vertrag ab, einschließlich Callback und booleschen Einstellungszuständen. Test prüft die Rolle und redigierte Antwort. Keine Änderungen von Login-Providern via MCP, auch nativ nur lesend.                                                                                                                                                       | Kein eigener Better-Auth-Login. Externe Identitätsquellen am Broker werden vom Gateway nicht abgefragt. Cloudflare Access wird nicht verwendet.                                                                                                                                                |
| OpenSEO-Widgets                    | `resources/list/read` auf die feste OpenSEO-Widget-URI begrenzt. GSC-Widget-Ergebnis, MCP-Metadaten, kein fremder Katalog, korrekte Audience, Lese-Scope und Live-Entzug im lokalen Gateway-Test. App-Test prüft Originalschema mit/ohne UI-Aushandlung.                                                                                                                                               | Noch kein Widget für beliebige zweite Apps über Workspace-MCP. In ARD-46 mit einem echten MCP-Apps-Client testen.                                                                                                                                                                              |
| Weitere Plattformwege              | Nativer ToolBus für aktuell freigegebene SDK-Apps. Öffentliche MCP-DCR nur für registrierte Endpunkte einschließlich sicherer Loopback-Vorlage.                                                                                                                                                                                                                                                        | Native CIMD, allgemeine DCR, externe MCP-App-Registrierung, Agent-/PAT-Selbstverwaltung per MCP, Linked Dev, Event-Webhooks, Plattform-Telemetrieschalter und native mobile Plattformanmeldung sind nicht portiert.                                                                            |

### OpenSEO-Funktionen im Hosted- und Standalone-Ausgangsstand

`docs/maintainers/every-app.md` am Referenzcommit unterscheidet den
integrierten Betrieb ausdrücklich von hosted und standalone. Diese
Unterscheidung ist keine Aussage, dass die folgenden Funktionen portiert sind.
Die Tabelle hält fachliche Funktion und noch fehlende Betriebsform auseinander.

| Ausgangsfunktion und Referenz                                                                                                                 | Abgleich mit dem gemeinsamen Betrieb                                                                                                                                     | Für eine zusätzlich geforderte SaaS-Parität                                                                                                                                                                                                                              |
| --------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Anmeldung mit E-Mail/Passwort, Bestätigung und Reset (Better Auth, `src/routes/_auth.sign-in.tsx`, `verify-email.tsx`)                        | Anmeldung und Passwort-Lifecycle beim authentik-Portal. OpenSEO darf in EveryApp keine zweite App-Sitzung ausstellen.                                                    | Welche lokal gepflegten Konten oder Importpfade unterstützt werden sollen, muss der Betreiber festlegen. Mail- und Reset-Flow im konkreten authentik-Tenant sind nicht lokal abgenommen.                                                                                 |
| Google-Anmeldung (`_auth.sign-in.tsx`, `src/lib/auth.ts`)                                                                                     | Native Better-Auth-Route aus. Google als GSC-/GA4-Datenprovider getrennt integriert.                                                                                     | Für Google-Login braucht authentik eine gesondert zugelassene OAuth-App und einen geprüften Prozess zur Kontenzuordnung.                                                                                                                                                 |
| ChatGPT-Anmeldung (`src/server/auth/chatgpt-sign-in.ts`)                                                                                      | Hosted-Sign-in mit Feature Flag und verifiziertem E-Mail-Claim. Kein entsprechender Portalweg gebaut.                                                                    | Freigegebener Sign-in-with-ChatGPT-Client (`OPENAI_SIWC_CLIENT_ID`, ggf. `OPENAI_SIWC_CLIENT_SECRET`) mit registriertem Rücksprung. Broker-Adapter und Account-Linking fehlen.                                                                                           |
| Stripe-Projekte-Login und API (`stripe-projects.login.tsx`, `src/server/stripe-projects/handler.ts`)                                          | Partner-API mit signierten Nachrichten und einmaligem Login-Link, kein Ersatz für Checkout. Im Portal nicht nachgebildet.                                                | Zugelassener Stripe-Projects-Partnerzugang, `STRIPE_PROJECTS_SIGNING_SECRET` und `STRIPE_PROJECTS_API_KEY`; dazu Gateway-Adapter für Provisionierung und einmaligen, an das Portal gebundenen Rücksprung.                                                                |
| Externe EveryApp-Identitätsquellen (native Sign-in-Tools)                                                                                     | Google/Microsoft/GitHub/Apple-Login am Gateway selbst ist aus. Ob eine Quelle in authentik eingerichtet ist, bleibt unbekannt. Das Gateway kennt nur seinen OIDC-Client. | Je gewünschter Quelle eine separate Client-Registrierung mit dem authentik-Callback. Microsoft-Tenant, GitHub-App und Apple Services ID separat prüfen.                                                                                                                  |
| Cloudflare Access und `local_noauth` (Upstream-Profil `docs/maintainers/every-app.md`)                                                        | Andere Betriebsmodi. Beide dürfen den authentik- und EveryApp-Perimeter auf Hetzner nicht umgehen.                                                                       | Separate Instanz bzw. separate Sicherheitszone nötig, falls diese Modi zusätzlich betrieben werden sollen.                                                                                                                                                               |
| OpenSEO-Team, Einladungslink, Organisationswechsel (`accept-invitation.$id.tsx`)                                                              | Ein fest verdrahteter ARD-Workspace mit Owner-Lifecycle und einmaliger Einladung am authentik-Gateway.                                                                   | Einladung per E-Mail und mehrere Workspaces fehlen. Für automatischen Versand braucht der Betreiber eine freigegebene Absenderdomäne und SMTP- oder Loops-Zugang.                                                                                                        |
| `oseo_`-API-Schlüssel, Hosted OAuth/Consent und Gast mit Claim (`_authenticated.oauth-consent.tsx`, `src/server/mcp/transport.ts`)            | Bestehende personengebundene, widerrufbare Portal-Credentials. Keine Übernahme der alten Schlüssel, kein anonymer Gast mit Schreibzugang.                                | Claim benötigt einen definierten anonymen Mandanten, befristete Datenhaltung, zur Person gebundene Übernahme und eigenes Nutzungsbudget. Unabhängige Produkt-/Datenschutzentscheidung, keine fehlende technische Zugangsdatenvoraussetzung.                              |
| Subscription, Stripe Checkout/Portal und Aufladung, Autumn-Planlimits (`_app/billing.tsx`, `_authenticated.subscribe.tsx`, `api/autumn/$.ts`) | Kein OpenSEO-Checkout im nativen EveryApp-Profil. Provider laufen mit Betreiberkontingenten, nicht mit eigener OpenSEO-Abrechnung.                                       | Ein eigenes Abrechnungsmodell müsste Pläne, Nutzung, Entitlements, idempotente Webhooks und Erstattungen abbilden. Für echte Zahlungen braucht es freigegebene Betreiberkonten bei Stripe/Autumn, Preis-IDs und getrennte Webhook-Secrets. Vorher kein Live-Zahlungsweg. |
| Turnstile, Loops/Onboarding-Mail und PostHog (Signup, `src/server/email/onboarding-drip.ts`, `src/server/lib/posthog.ts`)                     | Geschlossenes Portal statt öffentlicher Anmeldung. Workspace-Audit ersetzt keine Produkttelemetrie.                                                                      | Falls öffentliches Signup oder Produktanalyse gefordert ist, sind Captcha-/Mail-/Analytics-Konfiguration und ein Datenschutzentscheid für Daten und Aufbewahrung nötig. Kein Ersatz über ungeprüfte Secrets in der App.                                                  |
| Öffentliche Reports und Embeds                                                                                                                | Integriert als gezielt anonymer, read-only Veröffentlichungsweg. Kein Stripe, kein Gastkonto und kein Öffnen anderer App-Routen nötig.                                   | Widget-Client, Traefik, echter Datenprovider und Restore in ARD-46.                                                                                                                                                                                                      |

### Noch nicht implementierte Plattformpfade

| Upstream-Pfad                                      | Ist auf Hetzner                                                                         | Noch erforderlich                                                                                                          |
| -------------------------------------------------- | --------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| `everyapp_provider_add` / `remove`                 | Kein dynamischer Pfad, nur vorhandene Provider und festgelegte Routen.                  | Persistierte Spec-Registry, sichere Proxy-Zielprüfung und eine verantwortete Berechtigungszuordnung je App.                |
| Provider-Secrets                                   | Betreiberdatei, kein Auslesen oder Ändern über MCP.                                     | Verschlüsselte Speicherung mit separat gehaltenem Schlüssel, Rotation und Audit, Abhängigkeiten von verwendenden Apps.     |
| Caps und Usage anderer Apps                        | Kein anderer App-Provider-Pfad ist an die OpenSEO-Kostenmessung angeschlossen.          | App-übergreifende Provider-Attribution und Kostenbelege.                                                                   |
| Native Events, `workspace_events_*` und Redelivery | Lokales Audit, unter anderem `cap.reached` und Betreiberabgleich. Kein Delivery-Worker. | Native Ereignisdaten, persistierte Subscription und Outbox, signierte Webhook- oder E-Mail-Zustellung, Retry und Widerruf. |
| Externe MCP-App-Registrierung                      | Nur explizit konfigurierte SDK-Apps.                                                    | Registrierung mit Auth/Secrets, stabiler Katalog und Widerruf.                                                             |
| Widgets anderer Apps                               | Ausschließlich die OpenSEO-Widget-URI.                                                  | App-gebundene Ressourcen- und Metadatenauflösung mit durchgängiger Scope-Prüfung.                                          |

Die externen Registrierungen für Hosted-Flows sind als Vorbereitung separat
beschrieben. Sie stehen nicht für einen bereits portierten Flow.
[Betreiberregistrierungen für Hosted-Integrationen](HOSTED-INTEGRATIONS.md).

## Schritte für ARD-46

1. **Vorbereiten.** Geprüfte App-/Gateway-SHAs und den gebauten App-Image-Digest
   notieren. Port 18446, freien Arbeitsspeicher, CNI-Netz, App-Pfad und
   Rootless-UIDs nach Betriebsanleitung prüfen. Portal-DB samt passenden
   Secrets vor den additiven Migrationen 002–011 verschlüsselt extern sichern.
2. **Konfigurieren.** Exakte App-Subdomain und authentik-Callback zum vorhandenen
   Gateway einrichten. Für Google einen Web-OAuth-Client mit dem Portal-Callback
   `https://<portal>/connect/google-workspace/callback` und einen eingeschränkten
   Map-Tiles-Key bereitstellen. Search Console API, Analytics Admin/Data und Map
   Tiles aktivieren. Google-Testkonten brauchen echte Leserechte auf getrennten
   Properties. Provider-Testschlüssel und Budgets separat hinterlegen.
   Authorization, OAuth-Code, State, Transfer-Code, Map-Grants und Pfade
   mit Freigabe-/Embed-Token nicht loggen. Public-Sharing auf beiden Diensten
   mit `OPENSEO_PUBLIC_REPORTS=1` aktivieren. Vor dem App-Start eine Generation
   mit `openssl rand -hex 16` erzeugen und nur in die App-Env eintragen.
   Für ToolBus `EVERYAPP_WORKSPACE_MCP=1` und bei einer zweiten SDK-App
   `"mcpTools":true` in der Gateway-Registry setzen.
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
   Offline-Zugriff anschließend explizit bestätigen und mit dem Client nach
   Tokenablauf ohne Login erneuern. Ein gezielt nicht mehr gültiges Test-Refresh
   muss abgewiesen werden. Für Workspace mit `mcp:workspace` separat zustimmen.
   Mit einem zweiten Testkonto die Liste und einen Toolaufruf vor und nach
   Rechteentzug prüfen. Die zweite App darf ohne Freigabe nicht erscheinen.
   Ein App-Admin ohne Workspace-Gruppe darf keine Workspace-Verwaltungswerkzeuge
   sehen. Als Workspace-Admin eine Testgruppe anlegen und ihr eine zweite App
   freigeben. Zugriff auf die zweite App mit dem Mitglied vor und nach
   Rechteentzug prüfen. Die OpenSEO-Freigabe separat setzen und entziehen.
   GSC-Widget via `resources/read` und Folgeaufruf prüfen. Rolle und Scope getrennt testen. Audit/Activity abfragen,
   auf fehlende Secrets prüfen und eine Testmitgliedschaft deaktivieren und
   reaktivieren. Alte Credentials müssen gesperrt bleiben. Eine
   Einen expliziten Workspace-Owner als Betreiber bootstrappen. Danach
   eine Testeinladung erstellen, unter `/_ard/invite` einen Code ausgeben
   und privat an das Testkonto übergeben. Mit falschem Konto und mit der
   richtigen verifizierten Adresse testen. Code danach erneut abgeben
   und 403 erwarten. Im Restore darf kein alter Einladungscode gelten.
   Eine Google-Testverbindung in MCP listen und trennen, danach den Browserstatus
   und ein zweites Konto kontrollieren. Mit niedriger Monatsgrenze einen
   bepreisten Testaufruf durchführen, `everyapp_workspace_usage` prüfen und
   beim nächsten Aufruf 429 erwarten. Cap anheben und erneut prüfen. Keine Rücksprung-Query, Authorization-Header oder Consent-Daten protokollieren.
   Für Transfer nur ein Wegwerf-Projekt auf identischem Schema verwenden.
   Konten vorher anmelden, Flag danach zurücknehmen.
6. **Jobs und Audit.** Einen Rank- und einen Report-Zeitplan im Testprojekt
   auslösen. Beide müssen zum vorgesehenen Zeitpunkt ein dauerhaft abrufbares
   Ergebnis liefern. Einen auditierbaren Testhost erst ohne Rendering, dann
   mit Context.dev prüfen. Für die renderabhängige Seite muss der zweite Crawl
   den erst clientseitig erzeugten Inhalt erkennen.
7. **Öffentliche Freigaben.** Im Testprojekt Report freigeben. In privatem
   Fenster Wrapper, Framed-Raw und Vorschau prüfen. Embed für Rankings/GSC
   aktivieren und in einer origin-fremden Testseite einbinden. Der Browser
   muss ohne Portal-Session Daten sehen. Link deaktivieren, alte URL erneut
   laden und 404 erwarten. Für einen gültigen Embed-Link dem Herausgeber
   Integrationsrolle oder App-Freigabe entziehen. Danach müssen Seite und
   Datenanfrage 404 liefern. Cross-Origin-POST und Eingaben über 16 KiB
   müssen scheitern.
8. **Neustart und Restore.** Beide Dienste kontrolliert neu starten. Projekte,
   Freigaben und Google-Verbindung müssen beim Neustart erhalten bleiben.
   Das verschlüsselte Backup isoliert wiederherstellen. Vor Netzfreigabe
   `OPENSEO_PUBLIC_REPORTS=0` in beiden Diensten setzen, produktive Zeitpläne
   deaktivieren und eine neue App-Generation per `openssl rand -hex 16`
   eintragen. Das Gateway-Restore-Skript löscht Portal-Sitzungen und die
   wiederhergestellten MCP-Credentials. Nach Reaktivierung mit neuer Generation
   müssen vor dem Backup kopierte Report-/Embed-Links 404 liefern. Öffentliche
   Links erst nach Sichtung gezielt deaktivieren und neu freigeben. Pro Test
   Datum, SHA, Testkonto-Kürzel, Ergebnis und ggf. HTTP-Status dokumentieren.

[RFC 8252](https://www.rfc-editor.org/rfc/rfc8252.html) · [RFC 9700](https://www.rfc-editor.org/rfc/rfc9700.html) · [Google Web-OAuth](https://developers.google.com/identity/protocols/oauth2/web-server),
[Map Tiles Session](https://developers.google.com/maps/documentation/tile/session_tokens),
[Upstream EveryApp-Profil](../../docs/maintainers/every-app.md).
