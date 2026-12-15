# Registro di parità: Playbook

Fase 0 di `../piano-riordino.md` (§4 e §6.3). Ogni funzionalità agentica di Playbook, con come si verifica e lo stato
prima e dopo la migrazione al nuovo Agentico. La migrazione di Playbook si chiude solo con tutte le righe verdi e le
misure entro il 10% della base.

- **Repository**: `llmnative/playbook` (studio web e server Hono, dispatcher come modulo del runner).
- **Test**: `npm test` (Vitest, avviato da `scripts/vitest.mjs`, che su Windows fa partire vitest dalla cartella con l.unità maiuscola: con `c:…` minuscolo vitest 5 caricava due copie di sé e ogni suite falliva al caricamento) e `npm run typecheck` (web, server, runner).
- **Organizzazione e progetti (D2)**: la company è l'organizzazione, i repository sono i progetti.
- **Agenti (D3)**: dinamici; Playbook li crea e li registrerà in Agentico, e Agentico farà da orchestrator di ogni progetto secondo il suo workflow.

Legenda stato: ✅ verificato · ⬜ da verificare · ❌ rotto · ➕ test da aggiungere.

## Base

| Data | Test | Misure |
|---|---|---|
| 2026-12-02 | `vitest run --pool=vmThreads`: 92 file, 698 test, tutti verdi | vedi sotto |


Misure dei turni, 7 giorni fino al 2 dicembre 2026 (`node scripts/misure-turni.mjs <repo>... --days 7`, dalle issue):

| Progetto | Agente | Turni | Uscite | Token letti dalla cache / scritti | Costo | Tempo |
|---|---|---|---|---|---|---|
| CRM | architect | 11 | 7 ready, 2 ui-ready, 2 blocked | 4,93 M / 102.782 | 3,34 $ | 21 min |
| CRM | developer | 14 | 12 developed, 1 blocked, 1 limite | 12,11 M / 177.400 | 5,18 $ | 2 h 42 min |
| CRM | reviewer | 11 | 9 reviewed, 1 ui-changes-requested, 1 blocked | 2,28 M / 26.701 | 1,70 $ | 17 min |
| CRM | frontend | 3 | 3 ui-developed | 4,24 M / 32.034 | 1,29 $ | 31 min |
| CRM | tester | 1 | 1 blocked | 0,35 M / 3.774 | 0,25 $ | 61 min |
| testt | analyst | 1 | 1 feature | 0,06 M / 933 | 0,06 $ | 1 min |
| testt | architect | 2 | 1 ready, 1 turno fallito | 0,53 M / 5.981 | 1,19 $ | 12 min |
| crm.voltab.energy | — | 0 | — | — | — | — |

In totale 43 turni e 13,01 $ in una settimana. Il CRM porta quasi tutto il lavoro: 40 turni e 11,77 $. Il confronto dopo la
migrazione si fa sugli stessi repository e sulla stessa finestra.
## Workflow e agenti

| # | Funzionalità | Verifica | Prima | Dopo |
|---|---|---|---|---|
| W1 | Editor del workflow su canvas, con validazione e migrazioni | `domain/playbookEditing`, `playbookValidation`, `playbookMigration`, `presentation/playbookGraph`, `domain/routeDirection` | ✅ | |
| W2 | Catalogo di skill e preset con impronta (modificato, aggiornabile, ripristino) | `domain/skills`, `domain/workflowPresets`, `server/presets` | ✅ | |
| W3 | Generatori: skill degli agenti e dell'orchestrator, AGENTS.md, `dispatch.json`, modelli del runtime, CI | `domain/generators` | ✅ | |
| W4 | Pacchetto per l'IDE (claude-code, cursor, opencode, antigravity) con ledger o issue, chiave della memoria nel `.env` | `domain/githubPackage`, `infrastructure/packageArchive` | ✅ |✅ 15/12/2026, prova P2 su `testt` (Claude Code, `testt-software-delivery-v22-claude-code.zip`): 7 skill e 6 agenti, `.playbook/*` con il comando, `.mcp.json` con `playbook-memory` (`memory_search`, `memory_propose`); indirizzo e chiave della memoria nel `.env` (fuori da git, `.env.example` senza valori); la memoria risponde con la chiave del pacchetto e dà 401 con una sbagliata; nessun indirizzo dello studio. Spazio `sherpalab:testt` ancora vuoto; `memory_propose` non provato |
| W5 | CLI `transition` (claim, rotte, limiti, fallback, gate, merge, release, ci, deploy) | `domain/transitionScript` | ✅ | |
| W6 | Pubblicazione su GitHub (issue types, Project, label, PR del pacchetto) | `domain/publishPlan`, `domain/githubMapping`, `server/publish`, `server/github` | ✅ | |
| W7 | Regole di sistema (claim, fallback, limiti, autore unico, dispatch per `needs`) | `domain/transitionScript`, `domain/crRule`, `runner/dispatcher` | ✅ | |

## Esecuzione

| # | Funzionalità | Verifica | Prima | Dopo |
|---|---|---|---|---|
| E1 | Dispatcher dei turni: priorità, parallelismo, failure → blocked, Interrupted, ripresa, risposte alle domande | `runner/dispatcher`, `domain/runnerTurns`, `domain/openQuestions`, `domain/waitingQuestions`, `server/dispatcher` | ✅ | |
| E2 | Dispatcher come modulo del runner (`/v1/modules/playbook/*`, webhook `/hooks/playbook/<company>/webhook`) | `runner/module`, `server/runnerSync` | ✅ | ✅ fase 1: tenant `<company>` (modulo 0.61.0 con `renameTenant`); `/state` 200 per le 4 organizzazioni |
| E3 | Provider e modelli per agente, ordine e cambio account a credito finito; abbonamento Claude Code; effort | `domain/claudeCode`, `runner/claudeCode`, `runner/copyClaudeAccounts`, `server/ai` | ✅ | |
| E4 | Gate CI e crediti CI | `domain/ciGate`, `domain/ciCredits`, `runner/ciGate`, `server/ci`, `server/ciCredits`, `server/ciStatus`, `domain/projectCi` | ✅ | |
| E5 | Ciclo di release con QA, release watch e rollout watch (CD) | `server/release`, `server/releaseWatch`, `server/rolloutWatch`, `server/deploy` | ✅ |✅ 15/12/2026, sherpalab/testt v0.1.0: Tess (#12) bloccata sulla persona (niente CI né suite), "Rilasciarla così", `tester-verified-release`; lo studio ha unito la PR #11 (`release/v0.1.0` → `main`) e messo il tag `v0.1.0` con la release. Nessun deploy configurato |
| E6 | Local run | `server/localRuns` | ✅ | |
| E7 | Installer, auto-update, Coolify del runner (passano nel pacchetto runner, D7) | `server/installer`, `server/autoUpdate`, `server/coolify`, `presentation/serverAutoUpdate`, `runner/docker` | ✅ | |
| E8 | Un turno vero su un'issue di prova, dall'etichetta `needs:` alla sua riga in Agentico → Attività con costo e chi ha pagato (Playbook #4; prima: il commento con l'uso) | prova manuale P1 | ⬜ | ✅ 15/12/2026, sherpalab/testt#9: architect → developer → reviewer, tre righe in Agentico → Attività con progetto `testt`, ruolo, chi ha pagato (`claude-code · t:36f7a3fc (subscription)`), token, durata e costo (Agentico 0.78.0, CR-064; runner di Playbook 0.74.0 su llmnative-runner 2.17.0). Prima: 2/12/2026, sherpalab/testt#3, con l'uso nel commento |

## Sapere, memoria, progettazione

| # | Funzionalità | Verifica | Prima | Dopo |
|---|---|---|---|---|
| M1 | Memoria della company e dei progetti (tag `org:repo`, company, tag fissi, lettura di altri progetti), su `createMemories` di Agentico | `server/memory`, `runner/companyFiles` | ✅ | |
| M2 | Spostamento della memoria (*Sposta qui una memoria*) | `server/memoryMove` | ✅ | |
| M3 | Backup della memoria | `runner/backup` | ✅ | |
| M4 | Memoria via MCP per l'IDE (`memory.mjs`, `memory-mcp.mjs`) | `domain/githubPackage` | ✅ | |
| M5 | Sapere (proposte che seguono le CR) e journal | `domain/knowledge`, `runner/knowledge`, `server/knowledge`, `server/journal` | ✅ | |
| M6 | Fonti e canale source | `domain/source` | ✅ | |
| M7 | Sessioni di progettazione con kit (Matt, BMAD, Galileo) e memoria in sola lettura | `domain/design`, `runner/designs`, `runner/designMemory` | ✅ | |
| M8 | Standard con `check.mjs` | `domain/standard` | ✅ | |

## Agentico, chat, statistiche

| # | Funzionalità | Verifica | Prima | Dopo |
|---|---|---|---|---|
| G1 | Jonny (`project-chat`): 20 tools (sapere, CR, CI, journal, attività, turni, impostazioni, bozze e apertura di CR, priorità, pausa, rilasci, deploy), 5 con approvazione | `application/projectChat`, `presentation/projectThreadEvents`, `server/chatSources` | ✅ |✅ 15/12/2026, prova P3 su sherpalab/testt: bozza di CR aperta dalla chat (#9), stato della CI (`ci: none`, nessuna run su `develop`), attività recente (#5, #7, #9 e le CR in attesa di una persona), piano del rilascio (v0.1.0, tre CR), avvio con approvazione (PR #11, CR del rilascio #12), stato del rilascio. Jonny ha detto che avrebbe chiuso il rilascio lui con `finish_release` dopo Tess; lo ha chiuso lo studio alla verifica |
| G2 | Sotto agente `design` nel pannello | `domain/design` | ✅ | |
| G3 | Server di Agentico nello studio (`/api/agentico/<company>`, `tenantOwned`, abbinamento dei runner, chiavi dei tenant), chat in `.data/chats` | `server/agentico`, `server/api` | ✅ | ✅ fase 1: app `playbook`, organizzazione = company, progetto = repository; test 702/702 |
| G4 | Statistiche e KPI, uso di GitHub, log dei turni, valutazione ESLOC/COCOMO con le tariffe umane | `domain/stats`, `domain/statsContext`, `domain/githubUsageStats`, `domain/humanRates`, `runner/usage`, `runner/turnLogs`, `runner/githubUsage`, `runner/valuation`, `server/usage` | ✅ | Playbook #4 (15/12/2026): costo, token e modelli dei turni tolti dalle statistiche, sono in Agentico → Panoramica e Attività (il runner notifica le run dei workflow a `/api/agentico-events`); restano KPI, flusso, tempi, contesto, ESLOC/COCOMO e GitHub |
| G5 | Attività di un progetto e azioni sulle issue | `domain/activity`, `domain/issueActions`, `server/issueActions`, `domain/turnSteps` | ✅ | |
| G6 | Notifiche | `server/notifications` | ✅ | |

## Accessi e vincoli (da `AGENTS.md`)

| # | Funzionalità | Verifica | Prima | Dopo |
|---|---|---|---|---|
| V1 | Accesso unico con GitHub, appartenenza all'organizzazione ricontrollata, filtro sul server (snapshot, scritture, eventi, route, proxy AI) | `server/access`, `server/studioAuth` | ✅ | |
| V2 | Segreti solo in `server/.data`, eccezioni approvate ("Copia la chiave", accessi per altri progetti mostrati una volta, chiave della memoria nel `.env` del pacchetto); pacchetti che non nominano lo studio | `server/access`, `domain/githubPackage` | ✅ | |
| V3 | Company isolate: GitHub App per company, nessun uso incrociato di credenziali | `server/github`, `server/access` | ✅ | |

## Prove manuali

- **P1 Turno vero**: su un repository di prova, apri una CR. Il workflow `playbook/playbook` deve far partire l'agente giusto, che fa claim, lavora ed esce con `transition`. Controlla la riga del turno in Agentico → Attività, con costo e chi ha pagato (Playbook #4: costo e uso dei turni non sono più nelle statistiche dello studio).
- **P2 Pacchetto per l'IDE**: scarica il pacchetto di un progetto per Claude Code e verifica skill, `.playbook/*`, memoria via MCP e chiave nel `.env`.
- **P3 Jonny**: in chat apri una bozza di CR e approvala, consulta CI e attività, avvia e chiudi un rilascio di prova.

## Fase 1 (2 dicembre 2026)
Fatta in produzione: immagine del runner di Playbook 0.61.0 (modulo che tiene il tenant di ogni company e lo segue
con `renameTenant`) su `sherpalab` e `codemegreen` (backup di `.env` e `compose.yaml`, su `codemegreen` aggiornato solo
il servizio del runner, non supermemory); `migrate-tenants --apply` con backup `/data/backup-pre-playbook-migration.tgz`:
`playbook-sherpalab`, `playbook-voltab-energy`, `playbook-consuletica` (fuso con `consuletica` del CRM: gli stessi 3
abbonamenti, nessun doppione) e `playbook-codemegreenlab` sulle loro company; `playbook` (la macchina) resta. Studio:
commit `ce0ee33`, dati migrati con `scripts/migra-agentico.mjs --apply` (copia in `records.json.bak-pre-cr031`), i 4
contenitori `playbook-<company>` (un documento di verifica ciascuno) copiati sotto `<company>`. Verifica: per ogni
organizzazione Agentico raggiunge il suo tenant e il dispatcher risponde. Il turno vero (E8) è passato su sherpalab/testt#3. Restano i vecchi
contenitori da togliere con `removeMoved`.

## Note per la migrazione
- `docs/playbook-model.md` §8.7 e la parte di `AGENTS.md` sugli accessi `pa_` sono superate: il dispatcher non fa più chat per altri progetti. Vanno aggiornate.
- Il modulo del runner è su llmnative-runner 2.0.0 (immagine 0.61.0).
- Namespace migrati il 2 dicembre 2026: `<company>` per record e tenant, `<company>:<repo>` per la memoria (già usato).
