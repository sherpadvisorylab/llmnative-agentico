# Registro di parità: CMS

Fase 0 di `../piano-riordino.md` (§4 e §6.2). Ogni funzionalità agentica del CMS, con come si verifica e lo stato
prima e dopo la migrazione al nuovo Agentico. La migrazione del CMS si chiude solo con tutte le righe verdi.

- **Repository**: `llmnative/cms` (web React/Vite, Functions su Firebase, control plane `llmnative-cms`, un progetto Firebase per tenant).
- **Test**: `npm test` (Vitest), `npm run typecheck`. Il test con il modello vero, `tests/integration/aiToolCalling.test.ts`, si salta da solo senza `TEST_AI_*`.
- **Progetti (D2)**: i siti di un'organizzazione.

Legenda stato: ✅ verificato · ⬜ da verificare · ❌ rotto · ➕ test da aggiungere (oggi nessun test lo copre).

## Base

| Data | Test | Misure |
|---|---|---|
| 2026-12-02 | `npm test`: 64 file, 553 test, tutti verdi (il test con il modello vero si salta senza `TEST_AI_*`); con i test di caratterizzazione 67 file, 575 test, tutti verdi | Nessuna base di produzione: il web del CMS gira solo in locale, e il server logga solo eventi `{agentico}` di runner e connessioni, senza costi né token. La parità del CMS si prova con i test e con le prove manuali scritte qui sotto. Le `.llm-logs` locali (169 turni, luglio–settembre 2026) servono come esempi di ingressi reali per le prove |

## Sotto agenti

| # | Funzionalità | Dove oggi | Verifica | Prima | Dopo |
|---|---|---|---|---|---|
| A1 | **Theme extractor**: da un URL palette, font, logo, favicon, og:image; alimenta Library › Temi e Site › Branding | `src/domain/subagents/theme/`, UI `src/presentation/subagents/theme` | `tests/unit/theme/agent.test.ts`, `tests/domain/prompts/themeExtract.test.ts`; prova manuale P1 | ✅ test · ⬜ prova | |
| A2 | **HTML/JSX → Liquid**: crea un componente in libreria o riempie il form dell'editor componente | `src/domain/subagents/htmlToLiquid/` | `tests/unit/htmlToLiquid/{agent,looksLikeJsx,parseHtmlToLiquid}.test.ts`, `tests/domain/prompts/htmlToLiquid.test.ts`; prova manuale P2 | ✅ test · ✅ prova P2 | Prova P2 (2 dic): libreria, editor e ingresso senza AI. Corretti nel CMS il componente nuovo che non nasceva (`80fd513`) e il nome generico (`5f8c0c6`) |
| A3 | **Redirects manager**: matching deterministico con rifinitura AI, classificazione per categoria e intento; tools propri (`redirects/tools.ts`) | `src/domain/subagents/redirects/` | `tests/domain/subagents/redirects/logic/{matchRedirects,classifyPageCategory,classifySearchIntent}.test.ts`; prova manuale P3 | ✅ test · ✅ prova P3 | Prova P3 (2 dic) su `voltab.energy` con un CSV di 27 righe e la sitemap: righe 2xx scartate, matching e rifinitura giusti |
| A4 | **Chat dell'orchestratore** con prompt e regole del CMS (`configureAgenticoPrompts`, italiano) | `src/application/agentico/setupAgentico.ts`, `src/domain/prompts/` | `tests/integration/agentico/setupAgentico.test.ts` | ✅ | |
| A5 | **Ingresso manuale senza AI** (`manualEntry`) per theme e html-to-liquid | manifest dei due sotto agenti | `tests/domain/subagents/manifests.test.ts` | ✅ · ✅ prova P2 | L'interruttore AI della vecchia modale non c'è più: il percorso senza AI è "Continua senza AI" quando il modello fallisce. Provato a rete staccata |

## Tools trasversali

| # | Funzionalità | Verifica | Prima | Dopo |
|---|---|---|---|---|
| T1 | `read_sitemap` | `tests/domain/services/tools/pageTools.test.ts` | ✅ | |
| T2 | `scrape_page` | `tests/domain/services/tools/pageTools.test.ts` | ✅ | |
| T3 | `list_csv_columns` | `tests/domain/services/tools/listCsvColumnsTool.test.ts` | ✅ | |
| T4 | `extract_csv_column` | `tests/domain/services/tools/extractCsvColumnTool.test.ts` | ✅ | |
| T5 | `collected` e `withCollected` di redirects (i valori raccolti integri nell'ingresso del comando) | `tests/domain/subagents/manifests.test.ts` | ✅ | |

## Destinazioni dei risultati

| # | Funzionalità | Verifica | Prima | Dopo |
|---|---|---|---|---|
| D1 | `component-library`: crea un componente versionato in `/components` | `tests/integration/agentico/destinations.test.ts`; prova manuale P2 | ✅ test · ✅ prova P2 | Prima di `80fd513` scriveva solo `history/1.0` (componente "fantasma", mai in lista); Elimina lasciava lo storico orfano (32 puliti in `llmc-demo`) |
| D2 | `redirects-save`: scrive in `/redirects/{hostId}`, rifiuta un host diverso da quello aperto (`pinnedEntityId`) | `tests/integration/agentico/destinations.test.ts`; prova manuale P3 | ✅ test · ✅ prova P3 | Il salvataggio passa da "Save changes" dell'editor (l'auto-apply è stato tolto prima della migrazione). Non scriveva nulla: valori `undefined` rifiutati da Firestore ed errore scartato, righe nuove fuse con quelle salvate per id (CMS `4aa1e7b`). Il rifiuto di un altro host è coperto dai test: l'agente non ha uno strumento per salvare |
| D3 | Export CSV e `.htaccess` | `tests/integration/agentico/destinations.test.ts` | ✅ | |
| D4 | `componentFormDestination` (form dell'editor componente, da `ComponentEditPage`) | prova manuale P2 | ✅ prova P2 | "Applica a questo Component" dall'editor di `component-contact-info` |
| D5 | Nessuna destinazione applicata in automatico: redirects l'ha tolta, il risultato popola l'editor e si salva con Salva; le destinazioni dichiarate dai manifest | `tests/domain/subagents/manifests.test.ts` | ✅ | |
| D6 | Anchor dei sotto agenti (`useSubagentComponentContext`: theme indexList, editor, siteBranding; redirects indexList, editor) | prova manuale P1 e P3 | ✅ prova P1 e P3 (4 dic) | Dal CMS PR #1 anche html-to-liquid: indexList delle liste componenti (Library e sito) e editor del componente |

## Chat, contesto, impostazioni

| # | Funzionalità | Verifica | Prima | Dopo |
|---|---|---|---|---|
| C1 | Chat per entità e thread (`theme:<host>`, `redirects:<host>`), titolo automatico, speaker | `tests/integration/agentico/agenticoStorage.test.ts` | ✅ | |
| C2 | Eventi di thread dei redirects | `tests/integration/redirects/redirectsThreadEvents.test.ts` | ✅ | |
| C3 | Regole di pagina (`CMS_AGENTICO_ROUTING`) e modifiche del routing salvate per tenant (`/agenticoConfig/routing`) | `tests/unit/agentico/cmsRouting.test.ts`, `tests/integration/agentico/agenticoRouting.test.ts` | ✅ | |
| C4 | Dove si salva: chat `/agenticoChats/{uid}/chats/{subagent__entity}`, impostazioni personali `/agenticoSettings/{uid}`, vecchio localStorage `llmnative.cms.entityChat` | `tests/integration/agentico/agenticoStorage.test.ts` | ✅ | |
| C5 | Pannello in `layouts/Default.tsx`, toggle nell'header, apertura da `ThemeToolPage`, `redirects/ToolPage`, `SitePage`; `startOrchestrator` da `SiteEditorPage` e `ComponentEditPage` | prova manuale P4 | ✅ prova P4 | Dopo CR-033: una sessione che segue la pagina; editor di temi e redirect non aprono più la chat dell'entità sopra la sessione (CMS `dd139a7`) |

## Connessioni, runner, memoria, ruoli

| # | Funzionalità | Verifica | Prima | Dopo |
|---|---|---|---|---|
| K1 | Chiavi AI del tenant per provider (11), in Secret Manager, mostrate nelle impostazioni di Agentico (`AiIntegrationsHydrator`, `tenantAIConnections`) e in `IntegrationsSettingsPage` | `tests/integration/integrations/tenantAIConnections.test.ts`, `tests/unit/integrations/buildAIConfig.test.ts` | ✅ | |
| K2 | Ripiego sulle chiavi personali (`TenantPolicy.allowPersonalKeyFallback`) e chiavi da env in sviluppo | `tests/unit/integrations/buildAIConfig.test.ts` | ✅ | |
| K3 | Server di Agentico (funzione `agentico`): identità da `x-session` e `x-tenant`, superadmin = platform, owner/admin = admin; segreti `agentico--…`; migrazione dei vecchi runner | `tests/unit/agentico/agenticoServer.test.ts` | ✅ | ✅ fase 1: app `cms`, organizzazione = tenant, progetto = sito aperto (`x-site`), siti come progetti; test 576/576 |
| K4 | Runner e memoria per tenant (`cms-<tenant>`), pagina di piattaforma `RunnersSettingsPage` | `tests/unit/agentico/agenticoServer.test.ts`; prova manuale P5 | ✅ test · ⬜ prova | ✅ fase 1: tenant `demo` sul runner 2.0.0, raggiunto dal control plane con i nomi nuovi · ⬜ prova P5 |
| K5 | Ruoli owner, admin (legacy), crafter, creator, viewer, più superadmin; `tenant.settings.edit` governa routing e connessioni | `tests/application/rbac/permissions.test.ts` | ✅ | |
| K6 | Tool calling con un modello vero | `tests/integration/aiToolCalling.test.ts` (con `TEST_AI_*`) | ⬜ da lanciare con una chiave di prova | |

## Prove manuali

Si fanno sul CMS in locale, prima e dopo la migrazione, con lo stesso tenant e lo stesso sito.

- **P1 Theme**: da Library › Temi, estrai il tema di un sito noto. Controlla palette, font e logo, salvalo, poi verifica che Site › Branding lo mostri.
- **P2 HTML → Liquid**: incolla un HTML in chat e crea un componente in libreria, con la versione giusta. Poi dall'editor di un componente riempi il form dal risultato. Prova anche l'ingresso manuale con l'AI spenta.
- **P3 Redirects**: con un CSV di URL vecchi e una sitemap, genera i redirects. Salvali sull'host aperto, e verifica che il salvataggio su un altro host venga rifiutato. Esporta CSV e `.htaccess`.
- **P4 Pannello**: apri Agentico dall'header e dalle pagine strumento. Controlla che lo storico per entità sia quello di prima e che il routing per pagina offra i sotto agenti giusti.
- **P5 Runner e memoria**: dalle impostazioni di Agentico, controlla connessioni, runner e memoria del tenant, e fai un turno con un abbonamento del runner.

### Esito (2 dicembre 2026, dopo la fase 1)
- **P1** ✅ tema di anthropic.com estratto e salvato (dopo il runner 2.0.2: il brief del tema superava il limite di 20k caratteri del messaggio).
- **P2** ✅ libreria, editor e ingresso senza AI. Difetti trovati e corretti: componente nuovo senza documento principale ed Elimina che lasciava lo storico (CMS `80fd513`), nome generico "Imported component" (CMS `5f8c0c6`), nome del tool con il trattino rifiutato dal runner (runner 2.0.3), chat riaperta senza risultato né destinazioni applicate (Agentico 0.32.3).
- **P4** ✅ pannello e routing per pagina (routing della lista componenti corretto, CMS `4521893`); dopo CR-033 (Agentico 0.33.0–0.33.1, runner 2.1.0, CMS `dd139a7`, `39527d0`) una sola sessione che segue la pagina, strumenti caricati su richiesta, sotto agenti come passi con link all'entità salvata, sessioni generiche nello storico.
- **P5** ✅ connessioni, runner e memoria del tenant; turno con l'abbonamento Claude Code del runner (dopo Agentico 0.32.0–0.32.1: modello scelto tenuto, modelli del runner aggiornati).
- **P3** ✅ generazione, salvataggio sull'host aperto (dopo la correzione di "Save changes" nel CMS), export CSV e `.htaccess`. Il rifiuto di un altro host è provato dai test, non dalla chat.

### Esito (4 dicembre 2026, dopo CR-035 fase 3)
Le schede senza `indexPath`, `destinationIds` e `autoApplyDestinationIds` (opzioni del CMS da Agentico 0.40.0); CMS su Agentico 0.40.1–0.40.4.
- **P1** ✅ tema estratto da Library › Temi, segnaposto nella lista ed editor del tema nuovo già compilato.
- **P2** ✅ libreria ed editor. Trovati: una richiesta di conversione fatta dentro il passo del tema finiva al Theme extractor (si torna alla chat con "Back to the chat"); "Import HTML/JSX" con la chat principale aperta non faceva nulla, e il risultato poteva solo creare un componente nuovo. Corretti in Agentico 0.40.4 (la richiesta va nella chat aperta) e nel CMS PR #1: segnaposto nelle liste dei componenti, editor nuovo già compilato da salvare, editor del componente ancorato a html-to-liquid; tolta `component-library`, che salvava senza revisione.
- **P3** ✅ CSV di 12 URL di `voltab.energy` (10 in 404) e sitemap: 10 redirect, righe 2xx scartate, editor dell'host compilato, salvato, export CSV e `.htaccess`. Da osservare: tutte le righe con confidenza "high".
- **P4–P5** nelle stesse sessioni: pannello dall'header e dalle pagine strumento, routing per pagina, turni sull'abbonamento Claude Code del runner.

## Fase 1 (2 dicembre 2026)
Fatta in produzione: runner `161-97-140-94.sslip.io` (runner semplice) alla 2.0.0 (backup di `.env` e `compose.yaml`
in `/opt/llmnative-runner`); `migrate-tenants --apply cms-demo=demo` (backup `/data/backup-pre-2.0-migration.tgz`; le
sue chiavi di piattaforma, di prima della 1.2, vedono ancora tutti i tenant); commit `b364f18` su `master`, deploy della
sola function `agentico` su `llmnative-cms`; `functions/scripts/migra-agentico.mjs --apply` (`cms-demo` → `demo`, stessa
chiave del tenant). Restano le prove manuali P1–P5 con la web in locale.

## Note per la migrazione
- Le destinazioni dipendono dal browser (`DataProviderAdapter`, Blob): restano nel CMS. Gli agenti invocabili da trigger o da MCP scrivono tramite tools.
- `indexPath`, `destinationIds` e `autoApplyDestinationIds` escono dalla scheda e diventano opzioni del CMS (fase 3).
- Chat, impostazioni e routing oggi hanno lo scope del tenant. Dopo la migrazione chat e impostazioni passano al sito o alla persona, mentre il routing diventa App → Pagine.
- Prima di migrare si ruota la chiave di memoria trovata in chiaro in un file locale del CMS (`.mcp.json`, escluso da git).
- Residui da togliere dopo il confronto: `functions/lib/{runnerApi,platformRunners,runners/fleet}.js` senza sorgenti, collezioni `runners/` e `runnerChats/`, documenti `docs/31-runners.md` e `docs/26-agentico-orchestrator.md`.
