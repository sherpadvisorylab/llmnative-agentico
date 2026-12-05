# Registro di parità: CRM

Fase 0 di `../piano-riordino.md` (§4 e §6.1). Ogni funzionalità agentica del CRM, con come si verifica e lo stato
prima e dopo la migrazione al nuovo Agentico. La migrazione del CRM si chiude solo con tutte le righe verdi e le misure
per tentativo entro il 10% della base (vedi *Criterio delle misure*).

- **Repository**: quello del CRM (Firebase: Functions Node 22 `.mjs`, Firestore, web React/Vite).
- **Test**: `npm test` dalla radice. Avvia gli emulatori auth, firestore e storage, poi `node --test` su `scripts/*.test.mjs` e `tests/*.test.mjs`; il modello è finto (`tests/helpers/modello-finto.mjs`).
- **Misure**: `node scripts/misure-agenti.mjs <giorni>` dal repository del CRM. Legge solo il Registro degli agenti, che non contiene dati personali.

Legenda stato: ✅ verificato · ⬜ da verificare · ❌ rotto · — non applicabile.

## Base

| Data | Test (`npm test`) | Misure (7 giorni) |
|---|---|---|
| 2026-12-02 | `npm test`: 981 test, 974 verdi, 7 rotti già prima della migrazione e fuori dagli agenti: *header passati a Resend*, *header passati a Brevo* (Posta in uscita), *ogni mail del CRM ha la sua voce*, *la build con gli emulatori ce l'ha*, *la build di produzione non ha la strada*, due test della pagina pratica (Promemoria, commento nella Timeline). Tutti i test elencati in questo registro sono verdi | vedi sotto |

Misure di produzione, 7 giorni fino al 2026-12-02 (52 righe del registro):

| Agente | Lanci/giorno | Tentativi | Esiti | Ripieghi | Token in / out | €/giorno |
|---|---|---|---|---|---|---|
| `classificatoreLead` | 6,3 | 44 | 42 ok, 2 sotto soglia | 2 | 103.952 / 11.636 | 0,0084 |
| `classificatoreMail` | 0,6 | 4 | 4 ok | 0 | 4.397 / 487 | 0,0003 |
| `profilatore` | 0,4 | 3 | 3 ok | 0 | 2.615 / 275 | 0,0002 |
| `agentico` (chat) | 0,1 | 1 | 1 ok | 0 | 193 / 534 | 0,0003 |

### Base per tentativo

Ricavata dalla tabella sopra (7 giorni fino al 2026-12-02). Il costo per tentativo viene dagli €/giorno arrotondati, quindi è
indicativo; i token sono esatti.

| Agente | Tentativi | Esiti ok | Ripieghi | Token in / tentativo | Token out / tentativo | € / tentativo |
|---|---|---|---|---|---|---|
| `classificatoreLead` | 44 | 95,5% (42; 2 sotto soglia) | 4,5% (2) | 2.363 | 264 | ≈ 0,0013 |
| `classificatoreMail` | 4 | 100% | 0% | 1.099 | 122 | ≈ 0,0005 |
| `profilatore` | 3 | 100% | 0% | 872 | 92 | ≈ 0,0005 |
| `agentico` (chat) | 1 | 100% | 0% | 193 | 534 | ≈ 0,0021 |

Su 30 giorni (73 righe): `classificatoreLead` 65 tentativi (63 ok, 2 sotto soglia, 2 ripieghi), `classificatoreMail` 4,
`profilatore` 3, `agentico` 1; nessun lancio di `smistatoreMail`, `lettorePratica` e `revisorePosta` in un mese. Per
questi tre la parità si prova con i test, non con le misure.

## Criterio delle misure (deciso il 2026-12-03)

Le misure si confrontano **per tentativo**, non per giorno: i lanci al giorno e gli euro al giorno dicono quanto lavoro
arriva (lead e mail), non se la migrazione ha cambiato il comportamento degli agenti.

- **Quando**: appena `classificatoreLead` ha almeno **30 tentativi** dopo la migrazione (deploy del 2026-12-02), senza
  aspettare una settimana di calendario. La finestra parte dal 2026-12-02: `node scripts/misure-agenti.mjs <giorni>` con i
  giorni da allora.
- **Cosa**: per `classificatoreLead`, entro il 10% della base per tentativo: quota di esiti ok, quota di ripieghi, token
  in e out per tentativo, costo per tentativo. Gli esiti sono conteggi piccoli: un ripiego o un "sotto soglia" in più su 30
  tentativi vale ~3 punti, quindi lo scarto sulle quote si legge insieme alle righe del registro, non da solo.
- **Gli altri agenti**: `classificatoreMail`, `profilatore` e la chat di `agentico` hanno troppo pochi lanci per una
  media (3–4 a settimana): per loro bastano esiti tutti ok o sotto soglia, senza errori, nella stessa finestra. La parità
  dei loro comportamenti è già provata dai test.
- **Se una misura esce dal 10%**: si guardano le righe del registro che la spostano (una richiesta molto lunga, un modello
  diverso) prima di considerarla una regressione.

### Controlli dopo la migrazione

| Data | Finestra | Tentativi `classificatoreLead` | Esito |
|---|---|---|---|
| 2026-12-03 | 2 giorni (dal 2026-12-01) | 2 | Parziale: 5 voci in tutto (2 `classificatoreLead`, 3 `classificatoreMail`), tutte ok, nessun ripiego. Troppo pochi tentativi per il confronto (servono 30) |

## Agenti

| # | Funzionalità | Dove oggi | Verifica | Prima | Dopo |
|---|---|---|---|---|---|
| A1 | `classificatoreMail`: categoria di una mail (6 categorie), `praticaId`, indizi | `functions/src/agenti/definizioni.mjs`, `posta.mjs` (`classifica`) | `tests/agenti.test.mjs`, `tests/posta.test.mjs` | ✅ | |
| A2 | `smistatoreMail`: sceglie la pratica tra quelle aperte del cliente | `posta.mjs` (`scegli`) | `tests/posta.test.mjs` | ✅ | |
| A3 | `classificatoreLead`: lead, candidatura o scarto, con richieste, settore e zona | `mail-lead.mjs` (`creaDecisoreLead`) | `tests/mail-lead.test.mjs`, `tests/candidature.test.mjs` | ✅ | |
| A4 | `lettorePratica`: cliente, servizio, dati chiave, cosa verificare da testo e documenti | `agenti-porte.mjs` → `upload-pratica.mjs` (comando `uploadPratica`) | `tests/agenti.test.mjs`, `tests/pratiche.test.mjs`, `tests/documenti.test.mjs` | ✅ | |
| A5 | `profilatore`: frase → etichette di servizi, settori, zone | `commands/profilo.mjs` (`proposeProfile`) | `tests/profilo.test.mjs` | ✅ | |
| A6 | `revisorePosta`: propone linee guida migliori dalle correzioni, provate prima e dopo sui casi decisi | `revisore.mjs` (cron 04:00, `avviaRevisore`) | `tests/revisore.test.mjs` | ✅ | |
| A7 | `registaCoda`, `suggeritoreFornitori`: definiti, non chiamati | `definizioni.mjs` | `tests/agenti.test.mjs` (`deepEqual` della lista) | ✅ | |
| A8 | Assistente in chat (Admin), `agenticoTurno` | `commands/agentico.mjs`, `web/src/agentico.mjs` | `tests/agentico.test.mjs`, `tests/agentico-server.test.mjs` | ✅ | |

## Comportamento comune degli agenti (`eseguiAgente`)

| # | Funzionalità | Verifica | Prima | Dopo |
|---|---|---|---|---|
| C1 | Un solo ingresso `eseguiAgente(nome, contesto, opzioni)`, una chiamata con uscita strutturata `{confidenza, motivo, dati}` | `tests/agenti.test.mjs` | ✅ | |
| C2 | Idempotenza (`idempotenzeAgenti`) | `tests/agenti.test.mjs` | ✅ | |
| C3 | Soglia, tentativi con backoff, ripiego sotto soglia (`impostazioni/agenti`) | `tests/agenti.test.mjs`, `tests/impostazioni.test.mjs` | ✅ | |
| C4 | Modello per agente e modello di ripiego scelti nelle impostazioni | `tests/agenti-prodotto.test.mjs`, `tests/impostazioni.test.mjs` | ✅ | |
| C5 | Linee guida approvate nel prompt (`lineeGuidaAgenti`) | `tests/revisore.test.mjs` | ✅ | |
| C6 | Fino a 5 correzioni simili come esempi | `tests/correzioni.test.mjs` | ✅ | |
| C7 | Contesto filtrato sui campi dello schema d'ingresso; validazione con `schema.mjs` | `tests/agenti.test.mjs` | ✅ | |
| C8 | Esiti `ok` / `sotto-soglia` / `errore` | `tests/agenti.test.mjs` | ✅ | |
| C9 | Opzione `prova` (usata dal Revisore) | `tests/revisore.test.mjs` | ✅ | |

## Trigger

| # | Funzionalità | Verifica | Prima | Dopo |
|---|---|---|---|---|
| T1 | Notifica Gmail (Pub/Sub `notificaGmail`) → classificazione e smistamento | `tests/posta.test.mjs`, `tests/sincronizzazione.test.mjs` | ✅ | |
| T2 | Lettura IMAP ogni 5 minuti (`leggiCaselleImap`) | `tests/caselle-imap.test.mjs` | ✅ | |
| T3 | Trigger su documento `passoSincronizzazione` | `tests/sincronizzazione.test.mjs` | ✅ | |
| T4 | Casella o categoria lead → decisore lead | `tests/mail-lead.test.mjs`, `tests/mail-segreteria.test.mjs` | ✅ | |
| T5 | Cron del Revisore alle 04:00 | `tests/revisore.test.mjs` | ✅ | |

## Registro, costi, avvisi, revisione

| # | Funzionalità | Verifica | Prima | Dopo |
|---|---|---|---|---|
| R1 | Registro degli agenti: una riga per tentativo (agente, modello, confidenza, ripiego, tentativo, token, esito, at), chiuso ai client | `tests/registro-agenti.test.mjs`, `tests/agenti.rules.test.mjs` | ✅ | |
| R2 | Lettura del registro per l'Admin (`listRegistroAgenti`), pagina Impostazioni → Registro degli agenti, riquadro nella dashboard | `tests/registro-agenti.test.mjs` | ✅ | |
| R3 | Costi in euro da tabella prezzi (`prezzi.mjs`) | `tests/avvisi-spesa.test.mjs` | ✅ | |
| R4 | Avviso di spesa ogni ora contro il tetto (`impostazioni/spesa`) | `tests/avvisi-spesa.test.mjs` | ✅ | |
| R5 | Avviso giornaliero dei ripieghi per agente | `tests/avvisi-agenti.test.mjs` | ✅ | |
| R6 | Correzioni solo in aggiunta, da `aggiornaPosta` e `spostaContatto`, chiuse ai client | `tests/correzioni.test.mjs`, `tests/correzioni.rules.test.mjs` | ✅ | |
| R7 | Proposte del Revisore e decisione dell'Admin (`proposteRevisore`, `decidiPropostaRevisore`) | `tests/revisore.test.mjs` | ✅ | |
| R8 | Posta da verificare (`posta.stato = daVerificare`) e correzione dalla pagina Posta | `tests/posta.test.mjs` | ✅ | |
| R9 | Regole imparate per mittente, che evitano il modello | `tests/posta.test.mjs` | ✅ | |
| R10 | Anonimizzazione (diritto all'oblio) che tocca registro e correzioni | `tests/anonimizzazione.test.mjs` | ✅ | |

### Dove va ogni riga in Agentico (CR-036, fase 4)

Mappa per la migrazione del CRM: le funzioni ci sono in Agentico dalla CR-036, la colonna "Dopo" si riempie quando il
CRM ci passa (fuori dalla CR-036).

| # | In Agentico | Che cosa resta del CRM |
|---|---|---|
| R1 | `agentico_activity`, una riga per lancio con i tentativi dentro (in più: `runId`, impronta, chiamante, progetto, chi ha pagato, costo) | L'adattatore di lettura che rifà le righe per tentativo da `attempts`, per avvisi, dashboard e `misure-agenti.mjs` finché leggono `registroAgenti` |
| R2 | `GET agents/-/activity`, `AgenticoActivityView`, `GET agents/-/overview` | Dove mettere le viste (Impostazioni, dashboard) |
| R3 | `pricing: { models }` in USD (D1: costi, budget e avvisi sempre in USD); il costo si salva nella riga | Riscrivere in USD il listino di `prezzi.mjs` e il tetto, togliere la copia del listino dal browser |
| R4 | Budget del progetto `consuletica/crm` = il tetto, soglie 50/90/100, `checkAlerts()` | Il cron orario chiama `checkAlerts`; `onAlert` manda la mail `avviso-spesa-ai` agli Admin |
| R5 | Avvisi di ripieghi per agente (quota del giorno prima, `fallbackRates`, predefinita 0,2) | Lo stesso cron; la mail `avviso-ripieghi` |
| R6 | `corrections.save` (solo aggiunte, riferimenti per l'anonimizzazione), esempi con `similarity` | La somiglianza per mittente e dominio come aggancio `similarity`; `aggiornaPosta` e `spostaContatto` chiamano `corrections.save` |
| R7 | Proposte e `reviewAgent` (almeno 3 errori, 10 righe da 300 caratteri, prova su 20 casi), approva che supera le altre | `choiceOf` (la `sceltaDi` del CRM), il cron delle 04:00 e `impostazioni/revisore` |
| R8 | — (la coda di Agentico raccoglie i lanci dei trigger; la Posta resta del CRM) | La pagina Posta e i suoi stati |
| R9 | — | Le regole per mittente restano del CRM |
| R10 | `forget({ soggetto })` su righe, correzioni e coda | L'anonimizzazione chiama `forget` con il riferimento che mette nei `refs` dei lanci |

Differenze da decidere alla migrazione: il CRM ragiona in €, Agentico in USD (le mail e la pagina del tetto vanno riscritte); il CRM ha un solo tetto globale, Agentico budget per progetto e per chiave; il
CRM conta a 0 € i modelli dell'abbonamento senza dirlo, Agentico li segna come costo fisso (`paidBy.kind:
'subscription'`); la porta del modello del CRM non dà `paidBy` né `costUsd` (vanno aggiunti per il costo per chiave).

## Connessioni e Agentico

| # | Funzionalità | Verifica | Prima | Dopo |
|---|---|---|---|---|
| K1 | Connessioni AI: Vertex del progetto (zona eu) e chiavi di anthropic, openai, gemini, mistral; segreti in `caselleSegreti` | `tests/connessioni-ai.test.mjs` | ✅ | |
| K2 | Runner per gli abbonamenti, preso da Agentico (`runnerDelCrm`) | `tests/connessioni-ai.test.mjs`, `tests/agentico-server.test.mjs` | ✅ | ✅ fase 1: tenant `consuletica` sul runner 2.0.0, 3 abbonamenti Claude visti dal codice in produzione |
| K3 | Server di Agentico come funzione HTTP `agentico` (identità da ID token, Admin = platform), namespace `crm-<azienda>` | `tests/agentico-server.test.mjs` | ✅ | ✅ fase 1: app `crm`, organizzazione `consuletica`, progetto `crm`, memoria `consuletica:crm`; test 977/982 (la base) |
| K4 | Pannello di Agentico solo per l'Admin, modello in `impostazioni/agenti.modelloAgentico` | `tests/agentico.test.mjs` | ✅ | |

## Fase 1 (2 dicembre 2026)
Fatta in produzione, nell'ordine: runner `sherpalab` alla 2.0.0 con l'immagine di Playbook 0.60.0 (backup di `.env` e
`compose.yaml`); `migrate-tenants` solo `crm-consuletica=consuletica` (backup `/data/backup-pre-2.0-migration.tgz`, i
tenant di Playbook fermi); deploy delle functions dall'hotfix PR #351 (solo i commit di Agentico, `develop` ha altro da
rilasciare); `scripts/migra-agentico.mjs --apply` subito dopo, con la stessa chiave del tenant. Da fare: la misura di una
settimana dal registro per la colonna Dopo; la PR #350 su `develop` porta lo stesso cambio.

## Note per la migrazione
- I test fanno `deepEqual` sulla lista degli agenti e sui modelli predefiniti: vanno aggiornati insieme alle schede, non tolti.
- Il formato del registro e delle correzioni è letto da avvisi, dashboard, Revisore e anonimizzazione. Va tenuto un adattatore di lettura finché non si spostano.
- Il CRM non anonimizza i dati prima del modello: è una nuova funzionalità da valutare, non una regressione.
- `codaCasi` e l'opzione `casoCoda` esistono ma nessun agente li usa. Il ramo "proposte" di `lettorePratica` non ha chiamanti.
