# Agentico: fattibilità, piano di realizzazione e migrazione delle app

Stato: proposta, 2 dicembre 2026. Realizza il disegno di `architettura-agentico.md` (il prototipo è
`agentico-ui.html`). Questo documento è la traccia di lavoro: ogni fase rimanda alle sezioni del disegno, ogni CR
rimanda a una fase. Si aggiorna a ogni fase chiusa (stato, CR, misure).

Le tre app che adottano Agentico oggi sono il banco di prova: un **CMS**, un **CRM** e **Playbook**. Nessuna
funzionalità di queste app deve andare persa. Per questo si parte misurando, si migra un'app alla volta e si
confronta prima/dopo.

## 1. Da dove partiamo (ricognizione del 2 dicembre 2026)

| Pezzo | Versione | Stato in breve |
|---|---|---|
| `@llmnative/agentico` | 0.30.0 | Chat, orchestratore, sotto agenti nel browser, tools trasversali, approvazione (CR-008), regole di pagina (CR-023), harness (CR-024), server con connessioni, runner, memoria, progetti (CR-025…030). Unica CR aperta: CR-002 |
| `@llmnative/runner` | 1.5.0 | Server Node senza dipendenze, harness in container (Claude Code, opencode a versione fissa), account per tenant e per persona con ordine e cambio a credito finito, moduli, abbinamento, chiavi solo come hash |
| CMS | Agentico 0.30.0 | Workspace = tenant; 3 sotto agenti (theme, html-to-liquid, redirects), 4 tools di raccolta, destinazioni, ingresso manuale, chat per entità; server Agentico come funzione HTTP; test Vitest |
| CRM | Agentico 0.30.0 | 8 agenti sul server (6 usati) con un solo ingresso `eseguiAgente`, registro per tentativo con token e costi, soglia e ripiego, correzioni come esempi, Revisore con approvazione, avvisi di spesa e ripieghi; una sola azienda; chat di Agentico senza tools; test con emulatori |
| Playbook | Agentico 0.30.0, runner 1.5.0 (modulo `FROM` 1.4.0) | Company = organizzazione, progetto = repository, workflow con agenti generati, dispatcher come modulo del runner, pacchetto per l'IDE, memoria per company, sotto agenti statici `design` e `project-chat` (20 tools); gli agenti del workflow non sono in Agentico |

### Lo scarto principale

Oggi i livelli sono **due**: nel server di Agentico `project` è l'app (`crm`, `cms`, `playbook`) e `tenant` è
l'organizzazione; il namespace è `<app>-<org>` ed è insieme tenant sul runner e contenitore della memoria. Il disegno
ha **tre** livelli: app (fisica), organizzazione/workspace e progetto (logici). Il progetto come verticale dentro
un'organizzazione non esiste ancora in nessuna delle tre app dentro Agentico. Quasi tutto il resto dipende da questo.

## 2. Fattibilità, punto per punto

Legenda lavoro: S piccolo, M medio, L grande. "Nuovo" = da costruire; "riordino" = esiste e va spostato o esteso.

| Area del disegno | Oggi | Lavoro | Rischi e vincoli |
|---|---|---|---|
| App → workspace → progetto, progetto passato dall'app (§1) | Due livelli, scope opaco nel browser | L, nuovo | Migrazione di tenant del runner, contenitori della memoria e record `agentico_*` in tutte e tre le app |
| Scheda del sotto agente, registro anche sul server, contratto unico (§3.1–3.3) | Manifest e registro solo nel browser; conversione MCP esiste | L, nuovo + riordino | Gli agenti del CMS sono legati al browser (destinazioni con DOM e Blob); quelli del CRM sono già sul server; quelli di Playbook sono dati, non codice |
| Trigger | Assenti in Agentico; presenti nel CRM (Pub/Sub, cron, eventi) e in Playbook (webhook `needs:`) | M | Il registro dei trigger va portato dentro Agentico senza togliere i trigger dalle app |
| Tools con effetto lettura/scrittura e approvazione (§2.3, §6.6) | `needsApproval` manuale; approvazione CR-008 | M, riordino | Nel CRM chi scrive sono i chiamanti: le scritture vanno esposte come tools |
| Registro delle attività, costi, budget, Da rivedere, correzioni (§4) | Quasi nulla in Agentico; il CRM ha registro, costi, avvisi, correzioni, Revisore | L, porting dal CRM | Il formato del registro del CRM è letto da avvisi, dashboard, Revisore, anonimizzazione |
| Connessioni del workspace, abbonamenti personali (§2.1) | Cloud per namespace; account del runner per tenant | L | Tenant = organizzazione sul runner; abbonamenti personali sopra gli account per persona che il runner ha già (D5) |
| Modello ed effort: agente → dove gira → progetto → personale → chat (§3.4) | Un solo `defaultModel`; default per abbonamento (CR-030) | L, nuovo | Tocca impostazioni, harness, catalogo e UI |
| Memoria con namespace `organizzazione/progetto`, memorie in lettura (§1) | Un `memoryId` per namespace `<app>-<org>` | M | Il server di memoria è condiviso tra app: serve un nome fisico che non collida tra app (decisione D1) |
| Pagine per regex (App → Pagine) | Esiste (CR-023), salvato per tenant | S, riordino | Diventa un dato dell'app, non del workspace |
| Chat: menu per fonte e provider, effort, allegati, `/`, fonte che non risponde | Allegati, slash, catalogo modelli esistono | M | Menu a gruppi con intestazioni fisse: verificare il componente nel framework |
| Server MCP per app, chiavi, accesso pubblico (§6.6.2) | Assente | L, nuovo | Da quale identità l'app ricava l'organizzazione di chi chiama (decisione D6) |
| Runner agnostico, contesto a ogni lancio, impronta e cache (§3.3) | Il runner conosce solo tenant e utente; il brief viaggia come prompt | L | Claude Code oggi riceve il brief da stdin: per la cache dei prompt serve un flag per il system prompt in ordine stabile |
| Runner: default, aggiornamento, scollegamento, Coolify (§6.8) | Default solo per namespace; aggiornamento solo in Playbook via SSH; Coolify solo in Playbook | M | Allineare le versioni (modulo di Playbook `FROM` 1.4.0) |
| Registro con la connessione che ha pagato | Il runner sceglie l'account ma non lo restituisce in modo strutturato; il credito esaurito si riconosce dal testo stampato | M | Fragile: serve un esito strutturato dagli harness |
| Pannello: gruppi Panoramica/Attività/Workspace/App, switch del workspace | Tab orizzontali (Chat, Sotto agenti, Strumenti, Pagine, Connessioni, Memoria, Progetti) | M | Componenti del framework: selettore modello con intestazioni fisse, combobox con valore libero, liste a interruttori, vista di uno schema (CR sul framework se mancano) |

**Conclusione.** Il disegno è fattibile. Circa il 60% è lavoro nuovo, non riordino. Nessun punto è bloccato da un
limite tecnico. I punti più rischiosi sono:
1. il terzo livello e il nuovo namespace, con la migrazione dei dati;
2. il registro e il contratto unico sul server per agenti nati in posti diversi;
3. il runner agnostico con l'MCP dell'app;
4. il registro dei costi con la connessione che ha pagato;
5. la cascata dei modelli;
6. gli abbonamenti personali, che però si appoggiano agli account per persona già presenti sul runner.

## 3. Decisioni (tutte prese il 2 dicembre 2026)

| # | Decisione | Stato |
|---|---|---|
| D1 | Namespace della memoria | **Deciso (2 dicembre 2026)**: `organizzazione/progetto`, senza l'app. Le app formano una **suite**: un'organizzazione è una sola e usa più app, che accedono davvero alla stessa organizzazione e, se puntano allo stesso server di memoria, alla stessa memoria. È voluto; non serve isolamento per app (§3.1) |
| D2 | App e progetti | **Deciso**: CMS, CRM e Playbook sono tre **app**. Ogni app definisce i suoi progetti e li passa ad Agentico; Agentico non li inventa. CMS: i progetti sono i **siti** di un'organizzazione. CRM: un'organizzazione con un progetto. Playbook: la **company** è l'organizzazione, i **repository** sono i progetti |
| D3 | Agenti dinamici di Playbook | **Deciso**: non sono un'eccezione. Il registro di Agentico accetta **registrazioni dinamiche**: Playbook crea agenti dalla sua interfaccia e li registra in Agentico, con scheda e impronta come gli altri. Ogni progetto sceglie il suo **workflow**, cioè come quegli agenti lavorano tra loro; dentro Playbook Agentico **fa da orchestrator** di ogni progetto e segue il suo workflow (§3.2) |
| D4 | Ordine di migrazione delle app | **Deciso**: CRM → CMS → Playbook (§6) |
| D5 | Abbonamenti personali | **Deciso**: si implementano, come già fatto sui runner attuali (account per persona sul runner); i termini d'uso sono già stati verificati |
| D6 | Chiavi MCP | **Deciso**: una chiave MCP è **slegata dall'organizzazione**: chi la possiede la usa. È un JWT che porta dentro quali agenti e tools si possono chiamare. Vale solo per l'**accesso diretto via MCP**, cioè la frontiera esterna: il funzionamento interno non passa dalla chiave, e un agente usa i tools che gli servono anche se una chiave li esclude |
| D7 | Installazione e gestione dei runner | **Deciso**: nel pacchetto runner (UI `AddRunner`, `installOverSsh`, aggiornamento, Coolify) e nel server di Agentico (flotta); Playbook smette di avere installer e auto-update propri |

### 3.1 Conseguenze di D1

- **Le app sono una suite.** Un'organizzazione è una sola e le app che usa la vedono tutte: stessa organizzazione, stessi progetti dove coincidono, stessa memoria se puntano allo stesso server di memoria. È voluto. Non serve isolamento per app.
- **Il namespace non nomina l'app.** È `organizzazione/progetto`. Due app che lavorano sullo stesso progetto di un'organizzazione condividono la sua memoria.
- **Runner.** Il tenant sul runner segue l'organizzazione (§2.1 del disegno). Gli account di un'organizzazione su un runner servono tutte le sue app.
- **Le app non si parlano.** Non c'è comunicazione diretta tra app né un registro comune delle organizzazioni. Accedono alla stessa porzione di memoria solo perché, dato un server di memoria, rispettano lo stesso schema di namespace (`organizzazione/progetto`).

### 3.2 Workflow e orchestrator di progetto (da D3)

Playbook è un gestore di workflow di agenti. Questi sono i concetti di Playbook (`playbook/docs/playbook-model.md` §1–2), da conservare:
- un **workflow** ha:
  - **status** con un solo autore;
  - **agenti**, cioè istanze di skill con le loro porte di ingresso;
  - **rotte** con una condizione in linguaggio naturale, il prossimo agente e lo status;
  - **entry point**;
  - **limiti** di ciclo e di passaggi;
  - impostazioni dell'**orchestrator**;
- ogni **progetto** sceglie un workflow;
- le **regole di sistema** valgono sempre:
  - gli agenti non si chiamano tra loro;
  - claim;
  - fallback verso la persona;
  - transizioni solo via comando;
  - limiti ricavati dalla storia;
  - dispatch per `needs` e status.

Cosa diventa Agentico, restando generico (non conosce GitHub né Playbook):
- **Registrazione dinamica.** Il registro sul server accetta da un'app agenti creati a runtime: registra, aggiorna (nuova versione e impronta) e ritira. Gli agenti dinamici compaiono in App → Sotto agenti come gli altri, con il workspace che li ha creati.
- **Workflow come dato del progetto.** L'app registra per ogni progetto il workflow che ha scelto, con la sua versione. Agentico lo conserva e lo mostra in sola lettura: si modifica nell'app.
- **Orchestrator di progetto.** In un progetto con workflow, l'orchestrator di Agentico impersona quello del workflow:
  - sa da dove entra il lavoro, chi lo prende e con quali uscite;
  - fa partire l'agente giusto quando un elemento è in `needs` per lui;
  - applica claim, limiti e fallback;
  - in chat risponde come l'orchestrator del progetto, con il nome e le regole del workflow.

  Dove non c'è workflow (CRM, CMS) l'orchestrator resta quello libero di oggi.
- **Gli elementi di lavoro restano dell'app.** Agentico li legge e li sposta tramite una porta che l'app implementa: elencare, prendere in carico, transire, commentare. In Playbook la porta è sulle issue di GitHub e sul comando `transition`, che resta la sola via per cambiare `needs` e status.
- **I turni girano sui runner.** Agentico lancia ogni turno sul runner del progetto con il contesto: organizzazione, progetto, versione del workflow, impronta dell'agente, memoria. Il registro delle attività tiene ogni turno.
- **Coesistenza con il dispatcher di Playbook.** Prima Agentico guida il dispatcher, che resta modulo del runner e fa i turni come oggi. Poi la parte generica (scelta del prossimo agente, limiti, claim, ripresa, priorità) passa all'orchestrator di Agentico; nel modulo resta solo ciò che è di GitHub.

## 4. Metodo: misurare, migrare, confrontare

Per ogni app, prima di toccarla:

1. **Registro di parità**: una tabella con ogni funzionalità agentica dell'app (l'inventario di §6). Per ognuna
   annota:
   - come si verifica: test automatico esistente, test da aggiungere, oppure prova manuale scritta passo per passo;
   - lo stato prima;
   - lo stato dopo.

   I registri stanno in `docs/parita/` di questo repository, uno per app (`crm.md`, `cms.md`, `playbook.md`).
2. **Test di caratterizzazione** dove mancano: fissano il comportamento attuale. Esempi:
   - CMS: destinazioni e `withCollected`;
   - CRM: flusso posta e lettore pratica con modello finto;
   - Playbook: un turno del dispatcher su un'issue di prova.
3. **Misure di base**, una settimana, dai dati che ciascuna app ha già:
   - lanci al giorno per agente;
   - esiti (ok, sotto soglia, errore, ripiego);
   - token e costo al giorno;
   - tempo per lancio.

   Le fonti sono il registro degli agenti del CRM, i log `{agentico}` e `.llm-logs` del CMS, e `usage`/`turnLogs` di Playbook.
4. **Migrazione dietro un interruttore** quando possibile: la via vecchia resta disponibile finché il registro di
   parità non è tutto verde.
5. **Confronto dopo una settimana** con le stesse misure. Criteri di chiusura:
   - tutte le righe del registro di parità verdi;
   - esiti e costi entro il 10% della base (o spiegati);
   - nessun errore nuovo nei log.
6. **Pulizia** della via vecchia solo dopo il confronto.

## 5. Piano di realizzazione di Agentico e del runner

Ogni fase è una o più CR (Agentico: `docs/directives/maintainers/llm-rule-change-release.md`, issue prima del codice;
runner: stesso schema). Le fasi 1 e 2 sono la base; dalla 3 alcune possono procedere in parallelo.

### Fase 0: preparazione (nessun cambio di comportamento)
- Decisioni D1–D7.
- Registro di parità, test di caratterizzazione e misure di base delle tre app (§4).
- Allineamento delle versioni: modulo di Playbook su runner 1.5.0.
- Verifica nel framework dei componenti mancanti per il pannello:
  - selettore con intestazioni fisse;
  - combobox con valore libero;
  - lista a interruttori con "Tutti";
  - vista di uno schema.

  Dove mancano, CR sul framework.
- Pulizia dei residui senza sorgenti (CMS: `functions/lib/runnerApi.js` e simili) e rotazione della chiave di memoria
  trovata in chiaro in un file locale del CMS.

#### Componenti del framework per il pannello (verifica del 2 dicembre 2026, `@llmnative/react`)

| Serve al prototipo | Nel framework | Esito |
|---|---|---|
| Modali a destra sovrapposte | `Modal` `position="right"`, `stackedBehind` | c'è |
| Zona pericolosa | `DangerZone` | c'è |
| Griglia con riga cliccabile e ordine trascinando | `Table` `onRowClick`, `reorderable`; `SortableList` | c'è |
| Multi-scelta a chip (memorie in lettura, agenti di una pagina) | `Autocomplete` | c'è |
| Scelta singola o valore libero ("Che cos'è") | `Autocomplete` con `maxItems={1}` e `creatable` | c'è |
| Interruttori (liste con "Tutti") | `Switch` | c'è, la lista si compone |
| Barra d'uso del budget | `Percentage` | c'è |
| Riquadri dei numeri, badge, avvisi, schema di ingresso e uscita | `Card`, `Badge`, `Alert`, `Table`, `DescriptionList` | c'è |
| Selettore di modello ed effort: intestazioni fisse per fonte e provider, piede sempre visibile, apertura verso l'alto | `Dropdown` con `header`, `footer`, `placement="auto"`, `DropdownHeader`; ma l'intero menu scorre con intestazione e piede, e `DropdownHeader` non resta fisso | **fatto**: CR-159 del framework (#140), 3.24.0: `header` e `footer` fissi, `DropdownSection` con intestazione sticky a due livelli e `aside` |
| Menu delle impostazioni verticale a gruppi (Panoramica senza intestazione, Workspace, App) | `Tab` `layout="left"` è verticale ma senza gruppi; i gruppi li ha `SideNav`, che però è la barra dell'app | **fatto**: CR-158 del framework (#139), 3.24.0: `TabGroup`, il primo gruppo senza intestazione |

### Fase 1: tre livelli e namespace (CR Agentico + runner)
- `AgenticoIdentity` con organizzazione e progetto. L'app passa l'elenco dei progetti e il progetto corrente, e si toglie la tendina dal pannello.
- Namespace `organizzazione/progetto` (D1), con lettura del vecchio `<app>-<org>` durante la transizione e uno script di migrazione per i record `agentico_*` e per i contenitori della memoria. Le app usano tutte lo stesso schema di namespace sul server di memoria (§3.1).
- Runner: tenant = organizzazione (§3.1), con migrazione delle cartelle degli account; il progetto diventa un'etichetta di lanci e costi.
  Chiavi di piattaforma (decisione del 2 dicembre 2026): una chiave vede le organizzazioni che crea; un'organizzazione che sul runner esiste già (creata da un'altra app) la vede solo se l'admin del runner gliela concede dalla console, come approva un abbinamento.
- Memoria: namespace per progetto, memorie in sola lettura, accesso dichiarato per agente, namespace passato al lancio.
- **Uscita**: le tre app girano come prima su un solo progetto ciascuna, con i dati migrati.
- **Stato (2 dicembre 2026)**: pubblicati runner 2.0.0 (issue #1, commit 0d96e81) e Agentico 0.31.0 (CR-031, commit 779c9c3). Il nome concreto della
  memoria è `organizzazione:progetto` (supermemory non tiene `/`). Agentico ha il modo dei nomi `legacy` (predefinito,
  le app restano come sono) e `organization`; ogni app passa al secondo con la sua migrazione (§6), che usa
  `migrateAgenticoNamespaces` (record, segreti, copia della memoria; prova a secco) e `migrate-tenants` del runner. Le
  tre app compilano e passano i test con i pacchetti locali senza cambiare nulla. Restano per le migrazioni delle app:
  identità con `app`/`organization`/`project` e `projects`, dati migrati, e per Playbook l'hook `renameTenant` del suo
  modulo del runner (i suoi dati per tenant). Le scelte per progetto (dove gira, modelli) sono della fase 5.

### Fase 2: runner agnostico e gestione dei runner (CR runner + Agentico)
- Campo `context` nel lancio: organizzazione, progetto, memoria con namespace. Il runner lo inoltra e non lo interpreta.
- Esito strutturato degli harness: account e connessione che hanno pagato, token, credito esaurito senza regex sul testo.
- Default di modello ed effort sul runner e sul Cloud.
- Versione, aggiornamento dal pannello (porting di `autoUpdate` e Coolify da Playbook nel pacchetto runner) e scollegamento.
- Quarta strada di installazione: Coolify.
- System prompt passato agli harness con un flag, in ordine stabile (istruzioni e tools prima, ingresso in fondo).

### Fase 3: scheda, registro e contratto unico (CR Agentico)
- **Scheda del sotto agente**: versione con impronta, `tools`, `memory`, `defaults` (modello, effort, soglia), `triggers` e `pages`. Fuori dalla scheda i campi nati dal CMS: `indexPath`, `destinationIds`, `autoApplyDestinationIds`, che diventano opzioni dell'app.
- **Registro sul server** in `@llmnative/agentico/server`. Accetta agenti da codice e **registrazioni dinamiche** delle app (registra, aggiorna, ritira), con versione e impronta (D3).
- **Contratto unico** di ingresso e uscita (`caller`, `runId` idempotente, `status`, `confidence`, `writes`, `usage`) con validazione degli schemi. Va deciso il punto di incontro tra lo schema Zod di Agentico e il sottoinsieme JSON Schema del CRM.
- **Tools** con `effect` (lettura o scrittura) e `outputSchema`. Regola dei trigger per le scritture: si applica oppure si mette in coda.
- **Trigger** dichiarati dalla scheda e lanciati dall'app con lo stesso contratto.

### Fase 3b: workflow e orchestrator di progetto (CR Agentico, da D3)
- Workflow come dato del progetto, registrato dall'app con la sua versione: status, agenti, rotte, entry point, limiti e impostazioni dell'orchestrator. Il formato generale si ricava da quello di Playbook senza GitHub dentro.
- Porta degli elementi di lavoro, implementata dall'app: elenca, prendi in carico, transisci, commenta.
- Orchestrator di progetto che segue il workflow (§3.2):
  - dispatch per `needs` e status;
  - claim, limiti e fallback;
  - ripresa dei turni interrotti;
  - priorità e parallelismo.
- Turni lanciati sui runner con il contesto completo e scritti nel registro delle attività.
- Nel pannello: nella modifica del progetto, il workflow scelto in sola lettura (nome, versione, agenti), perché si modifica nell'app.

### Fase 4: attività, costi, budget, revisione (CR Agentico, porting dal CRM)
- Registro delle attività: una riga per lancio con i tentativi, la connessione che ha pagato, token, costo, versione dell'agente, caller e progetto.
- Costi per connessione (Cloud a consumo, abbonamenti a costo fisso), budget per chiave e per progetto, avvisi (spesa, ripieghi), Da rivedere con soglia, correzioni come esempi, proposte di linee guida (Revisore) con approvazione.
- Schede Attività e Da rivedere sul workspace, Panoramica.

### Fase 5: modelli, connessioni, chat (CR Agentico)
- Cascata agente → dove gira → progetto → personale → chat. Formato `<runner|cloud|mine>:<provider>:<modello>`, "Default" risolto con l'origine visibile, effort risolto.
- Connessioni del workspace con le card (Cloud, runner con harness), ordine delle chiavi e degli account, scheda del runner e del Cloud.
- Chat:
  - menu del modello per fonte e provider, con effort;
  - avviso "Passa a…" quando una fonte non risponde;
  - passo "sotto agente · modello · stato" collegato all'attività;
  - Chat del workspace: default personale e sotto agenti offerti, con Salva.
- Abbonamenti personali (D5): la card "I miei abbonamenti", i loro modelli nel menu della chat e il default personale, sopra gli account per persona che il runner ha già.

### Fase 6: MCP dell'app e runner per impronta (CR Agentico + runner)
- Server MCP dell'app: espone agenti e tools del registro all'esterno, con chiavi (JWT con l'insieme di agenti e tools e la scadenza; la revoca tiene l'elenco degli id revocati) e accesso pubblico in sola lettura. Le chiavi sono slegate dall'organizzazione e valgono solo per l'accesso diretto via MCP (D6); i lanci interni, compresi i tools che un agente usa sul runner, non passano dalle chiavi MCP.
- Pacchetto per impronta (`agente@versione#hash`) scaricabile da Agentico; cache sul runner.
- Tools degli harness via MCP remoto, con un accesso interno del lancio (non una chiave MCP esterna) che apre i tools dell'agente.

### Fase 7: pannello nuovo (CR Agentico)
- Gruppi: in cima Panoramica, Attività, Da rivedere; poi Workspace (Connessioni, Memoria, Progetti, Chat) e App (Sotto agenti, Tools, Pagine, MCP). Switch del workspace.
- Liste con riga cliccabile, modifica in un modale con la zona pericolosa in fondo, Salva dove serve.
- La UI si può portare avanti scheda per scheda insieme alle fasi 3–6, purché ogni scheda arrivi con il dato vero dietro.

## 6. Migrazione delle app

L'ordine è CRM → CMS → Playbook (D4):
- il **CRM** ha una sola organizzazione e gli agenti già sul server, quindi è il banco di prova del contratto, del registro e della revisione;
- il **CMS** porta il terzo livello (i siti) e gli agenti del browser;
- **Playbook** è il più complesso: agenti da dati, dispatcher, pacchetti per l'IDE.

Ogni app migra fase per fase man mano che le fasi di §5 si chiudono, e non solo alla fine.

### 6.1 CRM
**Da non perdere** (registro di parità):
- gli 8 agenti con i loro ingressi e uscite (`classificatoreMail`, `smistatoreMail`, `classificatoreLead`, `lettorePratica`, `profilatore`, `revisorePosta`; `registaCoda` e `suggeritoreFornitori` definiti ma non usati);
- i trigger: Pub/Sub Gmail, IMAP ogni 5 minuti, sincronizzazione, cron del Revisore;
- l'idempotenza;
- soglia, tentativi e ripiego;
- le linee guida approvate e le correzioni come esempi;
- il registro con token e costi, con gli avvisi di spesa e ripieghi;
- le regole imparate per mittente;
- la pagina Posta con lo stato da verificare;
- la chat dell'Admin;
- le connessioni AI (Vertex del progetto e chiavi);
- il runner per gli abbonamenti.

**Passi:**
1. Fase 0: registro di parità sui test esistenti (`npm test` con emulatori), misure di base dal registro degli agenti.
2. Fase 1: namespace `crm-<azienda>` → organizzazione `<azienda>`, progetto `crm` (D2); migrazione dei record e del tenant sul runner.
3. Fase 3: le definizioni di `AGENTI` diventano schede nel registro del server; `eseguiAgente` diventa l'esecutore del contratto unico, che mappa gli esiti (`ok`, `sotto-soglia` → `below-threshold`, `errore` → `error`) e usa `runId` al posto di `idempotenzaId`. Le scritture dei chiamanti diventano tools di scrittura.
4. Fase 4: il registro degli agenti, gli avvisi, le correzioni e il Revisore passano nel registro di Agentico. Questo è il porting di riferimento, e prevede un adattatore di lettura per dashboard e anonimizzazione finché non si spostano.
5. Fase 5: la chat di Agentico può chiamare gli agenti del CRM come sotto agenti, con i tools di lettura che oggi costruiscono il contesto (pratiche aperte, catalogo).
6. Confronto e pulizia, togliendo le due vie verso il runner.

**Attenzione:**
- i test fanno `deepEqual` sulla lista degli agenti e sui modelli predefiniti;
- i prezzi sono scritti nel codice;
- non c'è anonimizzazione prima del modello: è una nuova funzionalità da valutare, non una regressione.

### 6.2 CMS
**Da non perdere:**
- la chat dell'orchestratore con i prompt del CMS;
- theme extractor, html-to-liquid e redirects;
- i tools `read_sitemap`, `scrape_page`, `list_csv_columns`, `extract_csv_column` e `withCollected`;
- le destinazioni: libreria componenti, salvataggio redirects con controllo dell'host, export CSV e `.htaccess`, form del componente;
- l'ingresso manuale senza AI;
- la chat per entità con titoli ed eventi;
- le connessioni AI del tenant (11 provider) e il ripiego `allowPersonalKeyFallback`;
- runner e memoria;
- i 5 ruoli più il superadmin.

**Passi:**
1. Fase 0: registro di parità sui test Vitest esistenti più test sulle destinazioni; misure dai log `{agentico}`.
2. Fase 1: i progetti del CMS sono i siti, passati ad Agentico (D2). Le chat (`agenticoChats/{uid}`), le impostazioni e il routing passano dallo scope del tenant a quello del sito o dell'app. Gli id dei siti vanno resi conformi al nuovo namespace. Migrazione da `cms-<tenant>`.
3. Fase 3: le schede di theme, html-to-liquid e redirects senza `indexPath` e `destinationIds` (che diventano opzioni del CMS); le destinazioni restano nel browser, mentre gli agenti invocabili da trigger o da MCP devono scrivere tramite tools.
4. Fase 5: un solo percorso delle chiavi, cioè le connessioni del workspace. La cascata delle integrazioni del CMS viene assorbita, e `allowPersonalKeyFallback` diventa la regola degli abbonamenti personali (D5).
5. Fase 7: il routing salvato per tenant diventa App → Pagine.
6. Confronto e pulizia: collezioni legacy `runners/` e `runnerChats/`, e documenti `docs/31-runners.md` e `26-agentico-orchestrator.md`.

### 6.3 Playbook
**Da non perdere** (22 funzionalità censite):
- editor del workflow con validazione e migrazioni;
- catalogo di skill e preset con impronta;
- generatori di skill e orchestrator;
- pacchetto per l'IDE (4 target);
- CLI `transition` (claim, limiti, gate, merge, release, ci, deploy);
- pubblicazione su GitHub;
- dispatcher dei turni (priorità, parallelismo, blocchi, ripresa, risposte);
- provider e modelli per agente con cambio account ed effort;
- gate CI e crediti;
- valutazione ESLOC/COCOMO;
- sapere e journal;
- canale source;
- sessioni di progettazione con kit;
- Jonny (project-chat, 20 tools);
- ciclo di release con QA e rollout;
- standard;
- statistiche, KPI e log dei turni;
- notifiche;
- local run;
- memoria via MCP per l'IDE;
- spostamento e backup della memoria.

Valgono i vincoli di `AGENTS.md`: segreti solo in `server/.data`, company isolate, filtro sul server, pacchetti che non nominano lo studio.

**Passi:**
1. Fase 0: registro di parità sui circa 120 file di test (`npm test`, `npm run typecheck`), più un turno vero su un'issue di prova come prova manuale scritta. Misure da `usage` e `turnLogs`.
2. Fase 1: la company è l'organizzazione e i repository sono i progetti (D2). Namespace da `playbook-<company>` a `organizzazione/progetto` (D1). I tag di memoria `org:repo` diventano namespace, e lo *Sposta qui una memoria* esistente fa da strumento di migrazione. Tenant del runner per organizzazione.
3. Fase 2: il dispatcher resta un modulo del runner e riceve il contesto a ogni lancio. Installer, auto-update e Coolify passano nel pacchetto runner (D7) e lo studio li usa da lì.
4. Fase 3: Playbook registra in Agentico gli agenti che crea, in modo dinamico (D3), con impronta `agente@<versione>#<hash>` presa dalle impronte che ha già (skill, workflow, pacchetto). `design` e `project-chat` diventano schede normali.
5. Fase 3b: ogni progetto registra il suo workflow, e Agentico diventa l'orchestrator del progetto (§3.2). La porta degli elementi di lavoro si appoggia alle issue di GitHub e a `transition`, i trigger sono il webhook `needs:` e `runId` = issue + turno. Prima Agentico guida il dispatcher, poi ne assorbe la parte generica. Jonny diventa la voce dell'orchestrator del progetto in chat.
6. Fase 4: turni e usage nel registro delle attività, valutazione e KPI letti da lì.
7. Fase 6: la CLI `transition` e la memoria esposte come tools MCP dell'app, con permessi da `agent.permissions`. Il pacchetto per impronta coincide quasi con `generateGitHubPackage` filtrato per agente, e il pacchetto per l'IDE resta.
8. Confronto e pulizia; aggiornare `docs/playbook-model.md` §8.7 e `AGENTS.md` sugli accessi `pa_`, che sono superati.

## 7. Come non perdere il filo
- Questo file è la traccia: a ogni fase chiusa si segnano stato, CR, misure prima/dopo e decisioni.
- Le CR di Agentico partono da **CR-031**. Ogni CR del runner e delle app rimanda alla fase.
- Nella memoria di progetto (contenitore `playbook`) si salva una voce per fase chiusa e per decisione D1–D7.
- Il registro di parità di ogni app è la condizione per chiudere la migrazione di quell'app.

## 8. Stato

| Fase | Stato | CR | Note |
|---|---|---|---|
| 0 Preparazione | chiusa | — | D1–D7 decise il 2 dicembre 2026. Registri di parità in `docs/parita/`. Componenti del framework fatti (CR-158, CR-159, framework 3.24.0). Modulo di Playbook sul runner (oggi playbook-runner 0.62.0 su runner 2.1.0). Prove manuali fatte: CMS P1–P5 superate il 2–3 dicembre (`parita/cms.md`; difetti corretti in CMS, Agentico 0.32.x–0.33.1, runner 2.0.1–2.1.0), turno vero di Playbook E8 superato. Pulizia del 3 dicembre: vecchi namespace di memoria `playbook-<company>` svuotati (`cms-demo` non esisteva come memoria). Chiusa il 3 dicembre 2026: residui del CMS tolti (`docs/26-agentico-orchestrator.md`, commit 70d6b0e; i file di `functions/lib` senza sorgenti; i documenti di `runners/` e `runnerChats/` del control plane, copiati prima). `docs/31-runners.md` resta: il codice lo cita e descrive il modello attuale. La chiave della memoria trovata in chiaro nel `.mcp.json` del CMS non si ruota (decisione del 3 dicembre 2026): è la chiave unica di memory.sherpalab.net, condivisa con lo studio, i runner e i pacchetti per l'IDE, e sta solo in file locali esclusi da git |
| 1 Tre livelli e namespace | fatta | Agentico CR-031 (#31) ✅ 0.31.0, runner #1 ✅ 2.0.0 | Le tre app migrate il 2 dicembre 2026 (CRM: organizzazione `consuletica`, progetto `crm`; CMS: tenant `demo` = organizzazione, siti = progetti; Playbook: company = organizzazione, repository = progetti). Parità: CMS P1–P5 e Playbook E8 superate; il CRM ha la correzione di `gestoreHttp` in produzione (hotfix #353, release v0.33.0) e chiude con la misura per tentativo, appena `classificatoreLead` ha 30 tentativi dopo il 2 dicembre (`parita/crm.md`) |
| 2 Runner agnostico e gestione | fatta per runner e Agentico | Agentico CR-034 (#34) ✅ 0.34.0–0.38.1, runner #3 ✅ 2.2.0–2.6.0 | Chiusa il 3 dicembre 2026: esito strutturato (chi ha pagato, token, credito finito dai dati dell'harness), `context` e system prompt, default per tenant sul runner, aggiornamento dal pannello (provato sul runner del CMS, 2.5.0 → 2.6.0), "Scollega", Coolify (installazione e aggiornamento dalla sua API). Restano: i default del Cloud (con la fase 5), il system prompt per i modelli del catalogo del framework, e Playbook che passa ad aggiornamento e Coolify del pacchetto del runner togliendo il suo codice |
| 3 Scheda, registro, contratto | in corso | Agentico CR-035 (#35) 0.39.0–0.40.4; CRM consuletica/crm#364 | AC1–AC6 e AC8 fatti: scheda e impronta, contratto unico, registro sul server con le registrazioni dinamiche, esecutore dichiarativo, tools con effetto; il CMS sulla scheda (prove P1–P5 del 4 dicembre). Resta AC7: il CRM sul contratto (PR consuletica/crm#371) con il merge, il rilascio e la misura per tentativo |
| 3b Workflow e orchestrator di progetto | — | — | |
| 4 Attività, costi, revisione | in corso | Agentico CR-036 (#36) ✅ 0.41.0–0.43.0 | Rilasciati registro delle attività, costi, budget per chiave e per progetto, avvisi, coda di revisione, correzioni, linee guida e Revisore, viste Attività, Da rivedere, Panoramica, Budget (0.42.0) e Linee guida; valuta di visualizzazione e budget che solo avvisano (`budgets: 'alert'`, 0.43.0). Il CRM ha budget e avvisi di spesa in Agentico, in produzione dal 7 dicembre 2026 (consuletica/crm#397). Restano: Revisore e linee guida del CRM (da decidere con la persona), il modulo di Correggi dallo schema, `paidBy`/`costUsd` nella porta del CRM |
| 5 Modelli, connessioni, chat | anticipata in parte | Agentico CR-032 ✅ 0.32.0, CR-033 (#33) ✅ 0.33.0–0.33.1, runner #2 ✅ 2.1.0 | Dalle prove del CMS: harness del runner più solido (chat riaperta, modello scelto tenuto e ricordato, modelli aggiornati); una sola sessione che segue la pagina, strumenti a due livelli (`load_tools`), sessioni nello storico, sotto agenti come passi della sessione con link all'entità salvata; strumenti per messaggio sul runner. Resta tutto il resto della fase (cascata dei modelli, connessioni del workspace, menu per fonte, abbonamenti personali) |
| 6 MCP e impronta | — | — | |
| 7 Pannello nuovo | anticipata | Agentico CR-037 (#37), CR-038 (#38) | Decisione del 7 dicembre 2026: le interfacce di controllo degli agenti stanno nel pannello di Agentico e la sorgente di verità è il suo server; le app tolgono le loro impostazioni doppie (CRM consuletica/crm#415, CMS llmnative-cms#2, Playbook llmnative-playbook#4). Valuta e cambio del workspace in Agentico; soglia, tentativi e tetto dei ripieghi in Modelli del progetto |
| Migrazione CRM | — | — | |
| Migrazione CMS | — | — | |
| Migrazione Playbook | — | — | |
