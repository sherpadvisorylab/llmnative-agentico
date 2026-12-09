# Agentico: modello funzionale e piano di riordino

Stato: proposta (1 dicembre 2026). Da qui partono le CR del riordino; ogni CR rimanda alla sezione che realizza.

Questo documento descrive che cosa Agentico governa, come i pezzi stanno insieme e che cosa manca per farne un
nucleo unico, modulare, che ogni progetto verticalizza senza toccarne il codice. Le app che lo adottano oggi
(un CRM, un CMS, Playbook) compaiono solo come esempi: la regola del pacchetto resta che Agentico non conosce nessun
host (vedi `AGENTS.md`).

## 1. Principio: organizzazioni e progetti

Decisione del 2026-12-01, il modello fisico e logico:

- **App**: Agentico è una libreria distribuita a più app (un CRM, un CMS, Playbook), ognuna con la sua copia. Tra le
  app non c'è nulla in comune: sotto agenti e tools sono **codice dell'app** e sono gli stessi per tutte le sue
  organizzazioni. Il pannello di Agentico mostra sempre una sola app, quella in cui è aperto.
- **Organizzazioni e progetti** sono logici, dentro un'app: un'app può avere più organizzazioni, un'organizzazione più
  progetti. Il progetto corrente lo dice l'app (la pagina in cui si trova chi scrive): il pannello non ha una tendina
  per cambiarlo.
- **Memoria**: il server di memoria può servire più app, ma ogni app lo collega per conto suo. I namespace sono
  `organizzazione/progetto`, o solo `progetto` se l'app non ha organizzazioni.
- **Runner**: un runner può servire più app, ma ogni app lo collega per conto suo. Il runner è **agnostico**: non
  conosce app, organizzazioni né progetti; a ogni lancio l'app gli passa il contesto (organizzazione, progetto,
  memoria con il namespace giusto).
- **Server MCP**: uno per app, per tutte le sue organizzazioni (§6.6.2); un'altra app può collegarsi con una sua chiave.
- **Agentico è di livello più basso delle app**: CRM, CMS e Playbook sono sue concretizzazioni. Il pannello non nomina
  mai l'app né contiene testi o riferimenti scritti per una di loro, e non aggiunge note che spiegano da dove viene un
  dato ("lo definisce il codice…"): le schede del gruppo App sono in sola lettura e basta.

Dentro un'app, tutto ruota su due livelli:

- **organizzazione**: possiede le connessioni (modelli, runner, memoria), i segreti, le persone e i loro ruoli;
- **progetto**: una verticale dentro un'organizzazione; sceglie fra le connessioni dell'organizzazione e ha
  l'ultima parola su come le usa.

Un host senza organizzazioni lavora con il solo progetto. Nessuna risorsa (chiave, sessione, memoria, account di un
runner) di un'organizzazione è mai usata per un'altra.

```
organizzazione ─┬─ connessioni: modelli (cloud, runner), memoria
                └─ progetto ─┬─ impostazioni: modello/effort, runner, memorie
                             └─ pagina (contesto) → sotto agenti offerti → tool

trigger (cron, eventi, webhook) ─┐
chat di Agentico ────────────────┼─→ contratto di invocazione ─→ sotto agente ─→ tool
IDE e altri tool (MCP) ──────────┘
```

## 2. Che cosa Agentico governa

### 2.1 Connessioni ai modelli

- **Cloud**: i provider del framework (`@llmnative/react`), con chiave API.
- **Runner**: la macchina (un server, di solito una VPS) su cui girano gli agenti di un'organizzazione; ospita uno o
  più harness. "Aggiungi un runner" collega o installa una macchina.
- **Harness**: il programma agente che gira su un runner, Claude Code od opencode, con l'abbonamento o la chiave che
  usa (CR-024, `src/domain/harness.ts`). "+ Harness" sulla card di un runner ne aggiunge uno. L'host implementa
  `AgenticoHarness`; Agentico non sa dove gira.
- **Provider**: nel Cloud, il fornitore di API a consumo (OpenAI, DeepSeek…) di cui il workspace tiene le chiavi;
  "+ Provider" sulla card del Cloud.
- Per ogni provider più connessioni (chiavi o account), in un ordine: quando una finisce il credito si passa alla
  successiva.

Le connessioni sono **dell'organizzazione**, sul Cloud come sul runner: chiavi e abbonamenti si collegano una volta e
ogni progetto dell'organizzazione li usa (quelli del runner su cui gira), scegliendo in Modelli quali e in che ordine.
Decisione del 2026-12-01: oggi il runner tiene gli account per tenant = progetto (due progetti sullo stesso runner non
li condividono); va portato a tenant = organizzazione, con il progetto come etichetta di lanci e costi. È una CR sul
runner e sul dispatcher.

Accanto ci sono gli **abbonamenti personali**: una persona collega il proprio (per esempio Claude Pro o Max) e i suoi
modelli compaiono solo nel menu del modello delle sue chat, in una sezione "I tuoi abbonamenti", in ogni progetto (§6.9).
Decisione del 2026-12-01: è l'unico punto in cui entrano. Non sono un livello della catena agente → runner → progetto
(§3.4): i sotto agenti, anche quelli chiamati da quella chat, e i trigger restano sulle connessioni
dell'organizzazione. Nessun altro li vede né li usa.

### 2.2 Memoria

Supermemory, con un namespace per `organizzazione/progetto` (solo `progetto` senza organizzazione). Un progetto ha:

- una memoria **di lavoro**, in lettura e scrittura;
- zero o più memorie **in sola lettura**, da consultare (la memoria dell'organizzazione, un altro progetto).

Il nome del namespace di memoria segue **una sola regola**, definita in un punto (oggi convivono forme diverse come
`<progetto>-<org>`); il tenant sul runner è l'organizzazione.
La regola è in `src/server/namespace.ts` (CR-031): supermemory v5 tiene nei nomi solo lettere, cifre, `_`, `:` e `-`,
quindi `organizzazione/progetto` si scrive `organizzazione:progetto` (come già fa Playbook, `org:repo`), un punto del
progetto diventa `-`, e la memoria dell'organizzazione è `organizzazione`.

### 2.3 Tool

Funzioni che un agente può chiamare, registrate dall'host (`registerCrossAgentTools`). Ogni tool dichiara:

- schema di ingresso e di uscita (Zod; la forma serializzata è quella di MCP, `src/domain/mcpTool.ts`);
- **effetto**: `lettura` oppure `scrittura`. Un tool che scrive chiede l'approvazione (§4.1);
- **dove gira**: `browser`, `server` o `runner`.

### 2.4 Sotto agenti

Agenti specializzati registrati dall'host, con una **scheda** (§3.2). Ogni sotto agente ha i suoi tool, il suo
modello predefinito, il suo accesso alla memoria. Si usa da due parti, sempre con lo stesso contratto (§3.1):

- **in autonomia**, dai trigger del progetto (cron, eventi, webhook), senza la chat;
- **dalla chat**, quando Agentico lo sceglie per la richiesta della persona.

### 2.5 Contesto di pagina e instradamento

CR-023 (`src/domain/routing.ts`): ogni pagina ha un contesto per il modello (dove si trova la persona, quale record
guarda) e un elenco di sotto agenti offerti; su una pagina legata a un sotto agente i tool si restringono ai
suoi. Agentico decide quale parte del contesto passare al sotto agente che chiama. L'instradamento decide che cosa
Agentico propone, non chi può farlo: i permessi sono in §4.1.

### 2.6 Chat e storico

Una chat per **record** (`chatEntityId`), non per pagina: la pratica X, il sito Y. Una pagina senza record ha la sua
chat. Le chat sono della persona; un progetto può decidere di condividerle.

## 3. Le scelte di fondo

### 3.1 Un solo contratto di invocazione

C'è un solo modo per chiamare un sotto agente. Le porte cambiano (funzione, HTTP, CLI, tool MCP), il contratto
no. Agentico in chat lo usa come chiunque altro: è l'unico punto di comunicazione con un agente.

Il contratto è compatibile con MCP (nome, `inputSchema`, `outputSchema`), così un sotto agente è usabile anche da
Claude Code o da un IDE senza adattatori.

**Ingresso**

| Campo | Contenuto |
|---|---|
| `agent`, `command` | Quale sotto agente e quale suo comando |
| `input` | Parametri del comando, validati dallo schema |
| `context` | Organizzazione, progetto, pagina, riferimenti ai record; il contesto scelto da Agentico in chat |
| `caller` | `trigger`, `chat` o `user`, con l'identità (persona o "sistema" per i trigger) |
| `options` | Modello ed effort (se il chiamante può sceglierli), `dryRun` |
| `runId` | Identificativo del lancio: lo stesso `runId` non esegue due volte (trigger ripetuti) |

**Uscita**

| Campo | Contenuto |
|---|---|
| `status` | `ok`, `below-threshold`, `needs-approval`, `error` |
| `result` | Il risultato, validato dallo schema di uscita |
| `confidence`, `reason` | Quanto l'agente è sicuro e perché |
| `writes` | Le scritture proposte, quando il tool che scrive aspetta un'approvazione |
| `usage` | Modello usato (e connessione), token, costo, durata, versione dell'agente |

Durante un lavoro lungo il sotto agente emette eventi di avanzamento sullo stesso canale (passi, parziali), e il
lancio si può annullare.

**Il lancio porta un riferimento, non l'agente** (decisione del 2026-12-01). Ogni versione della scheda ha
un'impronta, la versione più l'hash del suo contenuto (`lettore-pratica@4#a1b2…`). Un lancio verso un esecutore (il
runner, un altro server) porta solo il riferimento con l'impronta, l'ingresso e il modello scelto, mai le istruzioni,
le skill o gli schemi dei tools.

### 3.2 La scheda del sotto agente

La scheda è ciò che il sotto agente registra e che le impostazioni di Agentico mostrano: la sua carta d'identità,
scritta nel codice dell'host. "Scheda" è il nome tecnico (il manifest); l'interfaccia non lo usa e parla di valori
"consigliati dall'agente" (§6.4). Campi generici, nessun concetto di un host:

- `id`, `label`, `icon`, `description`, `version`;
- `commands`: per ognuno nome, descrizione, schema di ingresso e di uscita;
- `tools`: i tool che usa;
- `memory`: `none`, `read` o `write` sulla memoria di lavoro; `read` sulle memorie in sola lettura;
- `defaults`: modello ed effort predefiniti, soglia di confidenza, ripiego;
- `triggers`: i trigger del progetto che lo lanciano (dichiarati dall'host, mostrati in sola lettura);
- `pages`: dove è offerto in chat (CR-023).

Le attività di un sotto agente si vedono in Attività, filtrate su di lui (§4.2).

Decisione del 2026-12-01: la scheda non ha un campo `runtime` e l'interfaccia non mostra limiti di esecuzione. Oggi
il manifest di Agentico (`SubagentManifest`) non lo prevede e tutti i sotto agenti girano nell'app, usando il runner
solo come connessione ai modelli; un agente che giri come sessione da terminale dentro il runner non esiste. Se un
giorno servirà (per esempio un agente che usa il DOM e quindi non può partire da un trigger), il limite si mostrerà
solo dove ha effetto, non come colonna.

### 3.3 Registro nel browser e sul server

Oggi il registro (`registerSubagents`) vive nel browser. Gli agenti che girano solo sul server (i trigger di un CRM)
non vi compaiono. Serve un registro anche in `@llmnative/agentico/server`: l'host vi registra le schede degli agenti
che girano sul server, la chat li chiama via HTTP con il contratto di §3.1, e le impostazioni li elencano insieme a quelli
del browser.

**Il runner è agnostico rispetto agli agenti** (decisione del 2026-12-01). Gli agenti si registrano solo nell'app che
li possiede; sul runner non si installa né si registra nulla, e cambiare il runner di un progetto non chiede di
registrarli di nuovo.

- **Cache per impronta**: quando un lancio arriva con un'impronta che il runner non ha, il runner scarica una volta
  il pacchetto di quella versione da Agentico (istruzioni, skill, elenco dei tools concessi, indirizzo MCP) e lo tiene
  in cache. I lanci successivi della stessa versione usano la cache; una versione nuova ha un'impronta nuova. È lo
  schema delle immagini dei container: si tira giù al primo uso, non si spinge a ogni lancio.
- **I tools restano nell'app**: il runner li raggiunge via MCP. Nel pacchetto ci sono solo l'indirizzo e i tools
  concessi a quell'agente, mai tutti i tools dell'app.
- **Token**: il modello non ha memoria, quindi istruzioni e schemi dei tools li legge a ogni richiesta comunque, che
  arrivino dalla rete o dalla cache; il trasporto non costa token. Il risparmio viene da due cose: il prompt si compone
  in ordine stabile (istruzioni e tools prima, ingresso in fondo) perché la cache dei prompt dei provider fatturi la
  parte ripetuta a una frazione del prezzo; e si carica solo il necessario (le skill mostrano nome e descrizione e
  si leggono per intero quando servono; i tools sono solo quelli dell'agente).
- È lo schema dei grandi del settore: definire una volta e richiamare per riferimento (prompt salvati con id e
  versione, agenti ospitati richiamati per id), contando sulla cache dei prompt per il costo.

Serve una CR sul runner (cache per impronta e scaricamento dal registro di Agentico) e su
`@llmnative/agentico/server` (impronta delle schede e pacchetto scaricabile per versione).

### 3.4 Modello, effort, runner e memoria: a cascata

Decisione del 2026-12-01: modello ed effort si risolvono così, senza un livello organizzazione.

```
agente (default nella scheda) → dove gira il progetto (default, e ripiego) → progetto (scelta per agente)
```

Per la chat di Agentico si aggiungono due livelli personali: `→ il mio default → la scelta in questa chat`.

Decisione del 2026-12-01: un progetto gira **su un runner o sul Cloud**. Su un runner usa gli abbonamenti dell'organizzazione
su quel runner e i modelli Cloud; sul Cloud solo le chiavi API. Il runner e il Cloud hanno ognuno un modello ed effort di default, e il ripiego di un progetto è
quello di dove gira.

- **Agente**: ogni sotto agente dichiara il suo modello ed effort di default.
- **Runner o Cloud**: ha un solo modello ed effort di default (in Connessioni, nel piede della sua card). Vale per la
  chat, e per un agente il cui modello il progetto non può usare: è il ripiego di configurazione, così un agente che
  dichiara un modello non disponibile funziona lo stesso. Il default di un runner può essere anche un modello Cloud.
- **Progetto**: per ogni agente (e per la chat) tiene il default o sceglie un modello ed effort tra quelli che può
  usare: i modelli dei provider sul suo runner e quelli Cloud dell'organizzazione. Una scelta che non è più disponibile
  (il progetto è passato al Cloud) vale come non fatta.
- **Chat**: ognuno sceglie in autonomia dove gira la sua chat e con quale modello ed effort, tra tutte le connessioni
  dell'organizzazione e i suoi abbonamenti (§6.9). Il suo default (Workspace → Chat) è il modello
  già scelto nel menu; la scelta in una chat vale solo per quella. Mai per i sotto agenti e i trigger.
- **Nell'interfaccia** (decisione del 2026-12-01) ci sono solo due stati: **Default** (segue l'agente, o il default di
  dove gira quando il modello dell'agente lì non c'è) o **scelto** dal progetto. La parola "ripiego" non compare:
  l'origine dice "default dell'agente" o "default di runner-a", e il motivo (il modello dell'agente qui non c'è) sta
  nel suggerimento al passaggio del mouse, senza colori di avviso.
  Le etichette mostrano sempre il valore risolto: il modello e l'effort che valgono davvero, mai "Del modello" (l'effort
  di default di ogni modello è noto). Un valore preimpostato, che nessuno ha scelto, porta il badge **Default**.
- **Effort**: segue il modello. Con il modello dell'agente vale l'effort dell'agente; con il ripiego, quello del
  runner; con un modello scelto dal progetto, quello scelto dal progetto o quello del modello.
- **Runner**: esplicito per progetto (un runner o il Cloud). Nessun passaggio automatico a un altro
  runner: ogni runner ha i suoi account; un ripiego su un altro runner solo se il progetto lo configura.
- **Memoria**: quella di lavoro e quelle in sola lettura, per progetto.

Le impostazioni mostrano il **valore effettivo e la sua origine** ("Claude Sonnet, default dell'agente"; "default
del runner: Mistral Large non è disponibile"; "scelto dal progetto"). Sotto il modello scelto c'è l'ordine delle connessioni usato
quando una finisce il credito.

### 3.5 Il pacchetto verticale di un progetto

Ogni progetto dichiara in un unico punto, nel suo codice, la sua verticale: sotto agenti, tool, regole di
pagina, trigger, valori predefiniti, prompt e testi. Le modifiche fatte dalle persone stanno nel database dell'host,
per organizzazione e progetto, e si fondono con i predefiniti (`mergeAgenticoRouting`, `diffAgenticoRouting`). Il
nucleo non contiene codice di nessun progetto.

## 4. Cose che il modello deve coprire

### 4.1 Permessi e approvazione

- Per ruolo: chi può lanciare quale sotto agente, dalla chat e a mano.
- Tool di scrittura: in chat chiedono conferma (meccanismo esistente, CR-008, `src/domain/approval.ts`); dai
  trigger seguono una regola del progetto (applica, oppure metti in coda di revisione).
- I trigger girano come identità "sistema", e ogni loro scrittura è tracciata.

### 4.2 Registro dei lanci

Ogni invocazione, da trigger o da chat, scrive una riga: chiamante, ingresso, esito, risultato, modello e
connessione usati, token, costo, durata, versione dell'agente. Da qui: la cronologia nella scheda dell'agente, i
costi e i budget. Il CRM ha già un registro degli agenti: è il punto di partenza.

Budget (decisione del 2026-12-01, oggi non esiste né in Agentico né nel runner): un **limite mensile in € per chiave**
API (arrivata al limite la chiave si salta fino al mese dopo e si passa alla successiva nell'ordine); per un
**abbonamento** nessun budget, costo fisso, solo l'uso delle finestre del provider in lettura; un **budget mensile per
progetto** (arrivato al tetto i trigger si fermano e la chat chiede conferma prima di ogni lancio). Serve che il
registro dei lanci tenga anche la connessione che ha pagato.

### 4.3 Coda di revisione

I risultati `below-threshold` e `needs-approval` dei trigger finiscono in una coda per progetto, che una persona
approva, corregge o scarta.

### 4.4 Correzioni che insegnano

Una correzione umana (dalla coda o dalla chat) è salvata con il lancio che corregge e torna all'agente: come esempio
nel prompt o nella memoria di lavoro. Il CRM lo fa già per i suoi agenti: va reso generale.

### 4.5 Versioni

Ogni scheda ha una `version`; cambia quando cambiano prompt o schemi. Il registro dei lanci la riporta, così si sa
quale versione ha prodotto un risultato.

### 4.6 Dati personali

Un punto, prima della chiamata al modello, dove l'host anonimizza ciò che esce (e ricompone ciò che torna). Il CRM ne
ha uno suo: diventa un aggancio di Agentico.

### 4.7 Lavori lunghi

Stato, annullamento, ripresa dopo un errore; il `runId` impedisce di rieseguire un trigger già andato a buon fine.

### 4.8 Profondità dell'orchestrazione

Orchestra solo Agentico: un sotto agente non chiama altri sotto agenti. Il grafo resta piatto, il registro dei lanci
leggibile, i costi prevedibili.

### 4.9 Abbonamenti e termini d'uso

Gli abbonamenti Claude (Pro, Max, Team) su un runner servono il lavoro delle persone. Per agenti che servono i clienti
di un prodotto vanno verificati i termini d'uso di Anthropic; per quei carichi la strada sicura sono le chiavi API.

## 5. Pulizia del nucleo

- **Concetti di un host dentro la scheda**: `SubagentManifest` ha `indexPath`, `destinationIds` e
  `autoApplyDestinationIds`, nati dalla pagina Strumenti del CMS; diversi commenti citano tool e agenti di quel
  progetto (`read_sitemap`, `redirects`, `theme`). Vanno resi generici (una destinazione è un'uscita qualsiasi
  dell'agente; l'indice è un collegamento facoltativo) o portati nell'host.
- **Commenti e contratti in due lingue**: `agentDefinition.ts` si presenta come "contratto di ogni agente AI del
  CMS". Il dominio va descritto per quello che è, in una lingua.
- **Impostazioni**: `AgenticoSettings` ha un solo `defaultModel` e un solo `reasoning` per la chat; diventano il
  default del runner e le scelte del progetto di §3.4, con una voce per sotto agente.
- **Registro sul server** (§3.3) accanto a quello del browser, con la stessa scheda.

## 6. UI di controllo

### 6.1 Oggi

Il modale delle impostazioni (`AgenticoSettingsModal`) ha fino a sette schede sullo stesso piano, più quelle
dell'host:

```
Chat · Sotto agenti · Strumenti · Pagine · Connessioni · Memoria · Progetti · [schede dell'host]
```

Mescolano tre livelli: la persona (Chat), il progetto (Sotto agenti, Strumenti, Pagine) e l'organizzazione
(Connessioni, Memoria, Progetti). Non si vede mai che cosa è **effettivo** per il progetto corrente: quale runner, con
quanti account, quale memoria, quale modello. È così che nasce un equivoco come "il progetto è collegato agli
abbonamenti" quando gli abbonamenti sono di un altro tenant (oggi il runner li tiene per progetto, §2.1).

### 6.2 Proposta: le schede seguono la gerarchia

Lo stesso modale a destra, con schede verticali in quattro gruppi (il componente `Tab` del framework le supporta già).
Ogni gruppo compare solo a chi può usarlo.

```
┌ Agentico ──────────────────────────────────────────────────────────────┐
│   Panoramica              │   (contenuto della scheda)                 │
│   Attività                │                                            │
│   Da rivedere (3)         │                                            │
│ WORKSPACE · acme          │                                            │
│   Connessioni             │                                            │
│   Memoria                 │                                            │
│   Progetti                │                                            │
│   Chat                    │                                            │
│ APP                       │                                            │
│   Sotto agenti            │                                            │
│   Tools                   │                                            │
│   Pagine                  │                                            │
│   MCP                     │                                            │
│ [schede dell'host]        │                                            │
└───────────────────────────┴────────────────────────────────────────────┘
```

| Gruppo | Chi lo vede | Chi lo modifica |
|---|---|---|
| Progetto | Tutti i membri del progetto | Gli admin del progetto |
| Attività | Admin del progetto; un membro vede solo i lanci partiti dalle sue chat | Admin del progetto (approva, correggi, scarta) |
| App | Tutti | Agenti e tools nessuno (li definisce il codice dell'app); MCP l'admin di Agentico |
| Workspace | Tutti: Connessioni (i propri abbonamenti) e Chat; Memoria e Progetti solo gli admin dell'organizzazione | Ognuno la sua Chat e i suoi abbonamenti; il resto gli admin dell'organizzazione |

Decisione del 2026-12-01, ordine e nomi dei gruppi: in cima **Panoramica** (del progetto corrente), senza intestazione; poi **Attività**,
**Workspace** e in fondo **App**. *Workspace* è il gruppo dell'organizzazione quando l'app ha
organizzazioni ("Workspace · Acme Consulting"); quando non le ha è lo spazio unico dell'app ("Workspace", namespace
della memoria solo `progetto`): così Connessioni, Memoria, Progetti e Chat hanno sempre un'intestazione valida. *App*
raccoglie ciò che è dell'app ed è uguale per ogni workspace e progetto: Sotto agenti, Tools, Pagine, MCP. Le
Pagine sono dell'app perché lo sono i percorsi: le regole valgono per tutti i workspace e i progetti, e le modifica
l'admin di Agentico.

Decisione del 2026-12-01: non c'è un gruppo Personale. Chat (modello ed effort predefiniti delle mie chat, comportamento)
è l'ultima scheda del gruppo Organizzazione, perché vale in ogni progetto dell'organizzazione. Gli abbonamenti personali
sono la prima sezione di Connessioni; chi non è admin dell'organizzazione vede lì solo i suoi.

Decisione del 2026-12-01: sotto agenti e tools sono **codice dell'app** (§1). L'app è l'elemento fisico; organizzazione
e progetto sono elementi logici, la configurazione attorno all'app. Agenti e tools esistono a prescindere da
organizzazioni e progetti, quindi stanno in un gruppo a sé, **App**, in sola lettura: sono quelli dell'app in cui
il pannello è aperto. Di
logico restano: la scelta di modello ed effort per progetto (Workspace → Progetti) e quali agenti la chat offre
(Workspace → Chat). Anche le Pagine (quali agenti offrire su quali percorsi) sono dell'app, ma si modificano: le
cambia l'admin di Agentico.

Il gruppo Progetto si apre sul progetto corrente; un admin dell'organizzazione ci arriva anche dalla scheda
Workspace → Progetti. L'host può mostrare lo stesso pannello di progetto nelle sue pagine: Agentico esporta il
componente, l'host non lo ridisegna.

### 6.3 Panoramica

Decisione del 2026-12-01: la panoramica mostra il **workspace selezionato** (l'organizzazione, o il workspace unico
dell'app senza organizzazioni) con tutti i suoi progetti; un membro vede i suoi. Se chi guarda vede più workspace (è
admin di più organizzazioni), in alto nel pannello c'è lo **switch del workspace**: cambia la Panoramica e il gruppo
Workspace (Connessioni, Memoria, Progetti, Chat). Si legge e basta; ogni riga porta dove si agisce.

- **Totali del mese** del workspace, tre riquadri: attività a 30 giorni (con quanti progetti), da rivedere, spesa sul
  budget complessivo con la barra.
- **Da fare**, solo se c'è qualcosa, una riga per progetto e motivo: risultati da rivedere ("Rivedi"), budget oltre
  l'80% o raggiunto ("Budget"), un runner senza account Claude Code ("Connessioni").
- **Progetti**: una tabella con progetto (quello corrente con "qui"), dove gira, attività, da rivedere, spesa sul
  budget. Il clic su un progetto apre la sua modifica.

Niente ultime attività e niente dettaglio di un progetto: quello sta nella modifica del progetto.

"Lanci" si chiama **Attività** ("Le mie attività" per un membro). Panoramica, Attività e Da rivedere stanno in cima al
menu, senza intestazione.

### 6.4 Il campo del modello

Modello ed effort (§3.4) usano lo stesso campo, che si legge in una riga: la tendina e, sotto, una sola riga piccola che
dice da dove viene. Senza una scelta del progetto la tendina mostra "Default: <valore>"; le altre voci sono solo i
modelli che il progetto può usare. Con una scelta, il valore e "Torna al default".

```
Modello   [ Default: Claude Sonnet ▾ ]                      Effort  [ Default: Medio ▾ ]
            default del runner: Mistral Large non è disponibile        default del runner
```

La riga sotto dice una cosa sola: "default dell'agente", "default del runner" (in arancione quando è un ripiego perché
il modello dell'agente non è disponibile), "scelto dal progetto".

### 6.5 Progetto → Modelli (tolta)

Decisione del 2026-12-01: la scheda Modelli non c'è più. Quello che serviva è altrove: il modello ed effort della chat
del progetto e di ogni sotto agente in Workspace → Progetti (§6.8) e in Sotto agenti (§6.6); i modelli che il
progetto può usare nel selettore stesso, che mostra solo quelli; il default personale della chat in Workspace → Chat
(§6.9). L'ordine delle connessioni tra provider diversi cade: una scelta è sempre di un provider su una fonte, e quando
non risponde la chat si ferma e propone un'alternativa (§6.9). Dentro un provider, le chiavi e gli account si usano
nell'ordine della loro lista in Connessioni.

### 6.6 App → Sotto agenti e Tools

In sola lettura, per tutti: sono quelli dell'app, li definisce il suo codice.

- **Sotto agenti**: una riga per agente con nome, versione e descrizione, modello ed effort consigliati, accesso alla
  memoria, se è raggiungibile via MCP (pubblico, quante chiavi), come i tools. Niente statistiche: stanno in
  Attività. La scheda (clic sulla riga) mostra:
  - la descrizione;
  - **consigliato dall'agente**: modello ed effort, soglia di confidenza, memoria (lettura o lettura e scrittura,
    senza namespace: l'agente non lo conosce, glielo passa il progetto al lancio), trigger;
  - per ogni comando, ingresso e uscita;
  - i **tools** che usa (cliccabili);
  - **nei progetti**: con che modello gira in ognuno, in lettura, e "Cambia" che apre la modifica del progetto;
  - **su MCP**: se è pubblico e quali chiavi lo aprono, con "Apri MCP" per l'admin, come nella scheda di un tool;
  - "Vedi le sue attività", che apre Attività filtrata su quell'agente.

  Niente interruttori, niente zona pericolosa: quali agenti la chat offre si sceglie in Workspace → Chat.
- **Tools**: in cima una ricerca (nome e descrizione) e il filtro Tutti / Lettura / Scrittura; una riga per tool con
  nome e descrizione, effetto (lettura o scrittura), i sotto agenti che lo usano ("tutti" per i tools comuni) e se è
  raggiungibile via MCP (pubblico, quante chiavi).
  - descrizione ed effetto;
  - per un tool che scrive, l'avviso: ogni chiamata chiede un'approvazione prima di cambiare i dati;
  - **parametri** e **risultato**, come li dichiara il codice;
  - **usato da**: i sotto agenti, cliccabili;
  - **su MCP**: se è pubblico e quali chiavi lo aprono, con "Apri MCP" per l'admin.

### 6.6.1 App → Pagine

- In alto **Prova un percorso**: si scrive un percorso e si vede subito quale regola vale (evidenziata nella griglia) e
  il contesto che il modello riceve, con i valori catturati già sostituiti.
- **Regole**: una griglia, una riga per regola con nome ed espressione regolare sul percorso, contesto e sotto agenti
  offerti in chat (quelli spenti in Workspace → Chat lo dicono). Vale la prima che corrisponde: l'ordine si
  cambia trascinando le righe. "+ Regola" nell'intestazione.
- In fondo, fissa, **Tutte le altre pagine**: contesto e sotto agenti quando nessuna regola corrisponde; non si sposta
  e non si elimina.
- La modifica di una regola (clic sulla riga): nome, espressione regolare (i gruppi con nome, come `(?<id>…)`,
  diventano `{id}` nel contesto), contesto, una prova con il contesto risultante, i sotto agenti con l'`Autocomplete`,
  e in fondo la zona pericolosa per eliminarla.

### 6.6.2 App → MCP

Decisione del 2026-12-01: ogni app ha **un solo server MCP, per tutte le sue organizzazioni**, come il catalogo. Espone
i sotto agenti e i tools dell'app (il contratto di §3.1 è già compatibile con MCP, quindi un agente è un tool MCP);
chi si collega li chiama con lo stesso contratto: la chat di Agentico, un runner, l'IDE di uno sviluppatore, un'altra
app. Le chiamate vanno sempre all'app che li possiede, che decide su quali dati lavorare; Agentico decide **chi vede e
chiama cosa** e tiene il registro dei lanci, non esegue codice.

I permessi sono del server, non di un'organizzazione, e si combinano:
- **Accesso pubblico**: chiunque conosca l'indirizzo interroga il server senza chiave, ma vede e chiama solo gli
  agenti e i tools scelti per il pubblico. Nella pagina è una riga della tabella degli accessi ("Chiunque, senza
  chiave", con stato e riepilogo), come le chiavi; il clic apre la modifica, con l'interruttore "Attivo" e le stesse
  due liste delle chiavi. Possono essere pubblici solo quelli che leggono: le righe di chi scrive sono spente e
  bloccate ("scrive: non può essere pubblico"), e "Tutti" le salta.
- **Chiavi API**, quante servono: ognuna apre il suo insieme di agenti e tools e chi si collega con quella chiave vede
  e chiama solo quelli. Nella modifica, due liste (Sotto agenti e Tools) con un interruttore per riga, il badge
  "scrive" dove serve, e nell'intestazione di ogni lista il conteggio ("8 su 9") e un interruttore "Tutti". "+ Chiave" chiede nome, tipo (runner, IDE o
  tool, app), insieme e scadenza e mostra la chiave **una sola volta** (Agentico ne tiene solo l'impronta); la
  modifica di una chiave ha in fondo la zona pericolosa per revocarla. La chat di Agentico compare come chiave interna.
- Un tool che scrive chiede sempre un'approvazione, qualunque chiave lo chiami.
- Le chiavi sono la frontiera esterna: valgono solo per l'accesso diretto via MCP. Il funzionamento interno non passa da
  loro, e un agente usa i tools che gli servono anche se una chiave li esclude; il runner riceve un accesso interno del
  lancio, non una chiave MCP (§3.3).

La scheda sta nel gruppo App e la vedono tutti; la modifica l'admin di Agentico (nel prototipo, l'admin
dell'organizzazione ne fa le veci). Decisione del 2 dicembre 2026: una chiave è slegata dall'organizzazione, chi la possiede la usa. È un JWT che porta
dentro quali agenti e tools si possono chiamare e la scadenza; la revoca tiene l'elenco degli id revocati.

I provider accettano i tools in due modi: come definizioni nella richiesta (function calling: nome, descrizione,
schema) o come indirizzo di un server MCP remoto, che il provider interroga da sé. Il server MCP di Agentico serve
entrambi.

### 6.7 Attività → Lanci e Da rivedere

Decisione del 2026-12-01: come la Panoramica, **Attività** (ex Lanci) e **Da rivedere** mostrano tutto il workspace
selezionato, non il solo progetto corrente. Attività ha una colonna Progetto e un filtro "Tutti i progetti" accanto a
quelli per agente, chiamante ed esito; Da rivedere ha lo stesso filtro, con il conteggio per progetto, e ogni
elemento dice di quale progetto è. Il numero accanto a "Da rivedere" nel menu conta tutto il workspace. Da fare nella
Panoramica porta a Da rivedere già filtrato sul progetto. Un membro continua a vedere solo le attività delle sue
chat.

**Lanci**: una tabella con filtri per sotto agente, chiamante, esito, periodo.

```
Quando        Agente               Chiamante      Esito          Modello       Costo   Durata
10:42         Classificatore lead  trigger        ok 0,93        Gemini Flash  0,002   1,2 s
10:40         Lettore pratica      chat · Anna    da approvare   Claude Sonnet 0,031   8,4 s
```

Il clic apre il dettaglio: ingresso, contesto passato, risultato, scritture proposte o fatte, uso. Azioni: Rilancia
(con lo stesso ingresso, eventualmente un altro modello), Correggi.

**Da rivedere**: i lanci `below-threshold` e `needs-approval`, uno per box, con Approva, Correggi, Scarta. Correggi
apre un modulo costruito dallo schema di uscita dell'agente, precompilato con il risultato; la correzione salvata
diventa un esempio per l'agente (§4.4). Il numero da rivedere compare sulla scheda del gruppo.

### 6.8 Organizzazione

- **Connessioni**: una card per gruppo: i miei abbonamenti, il Cloud e una per runner. Ogni card ha
  - nell'intestazione il titolo (per un runner anche indirizzo, progetti che ci girano, stato e versione) e "+ Provider";
  - nel corpo un box per provider con il numero di connessioni; compaiono solo i provider con almeno una connessione, e
    "+ Provider" sceglie il provider e chiede subito la prima;
  - per i miei abbonamenti, nel piede, un rimando a Workspace → Chat, dove si sceglie il default delle mie chat.

  Il titolo della card di un runner apre la sua **scheda**: stato e versione (con "Aggiorna" quando ce n'è una nuova),
  nome, indirizzo, il **modello ed effort di default** (§3.4)
  con lo stesso selettore della chat (§6.9), limitato a quel runner e al Cloud, e in fondo la zona pericolosa per
  **scollegarlo** dal workspace, bloccata finché un progetto ci gira. Il titolo della card Cloud apre la scheda del
  Cloud, con il default. Si salva con Salva. Il piede di ogni card mostra il default ("Default · Claude Sonnet · Medio")
  solo in lettura; harness e provider non si ripetono nelle schede, sono già nella card.

  Decisione del 2026-12-01: sul runner si parla di **harness**, non di provider: Claude Code e opencode sono harness
  (gli abbonamenti, o le chiavi API che usano). "+ Harness" sulla card del runner; "+ Provider" resta per il Cloud.
  Niente testo introduttivo nella pagina; le liste di una connessione hanno un sottotitolo breve ("Abbonamenti ·
  runner-a", "Chiavi API · Cloud").

  Sotto le card, il box "Aggiungi runner" con le strade di `AddRunner` (installalo tu, guidami, è già installato) più
  Coolify, da portare nel pacchetto del runner con una CR. Tutto è dell'organizzazione, tranne la card personale. Ogni
  chiave API ha nella sua modifica il limite mensile e la spesa del mese; ogni account di un abbonamento, l'uso delle
  finestre del provider (§4.2).
- **Memoria**: il server di memoria collegato dall'app e i namespace (§1), senza testo introduttivo.
  - **Server**: nome e stato ("collegata", con "Verifica" che ne misura la risposta), indirizzo MCP e API, chiave con
    "Copia la chiave" e "Sostituisci" (la nuova si controlla col server prima di salvarla). Si salva con "Salva" nel
    piede del pannello.
  - **Namespace**: una griglia in sola lettura con documenti, memorie e chi lo usa (badge "scrive" e "legge" per
    progetto). Non si aggiungono né si eliminano: il nome lo dà il progetto (`organizzazione/progetto`) e i progetti li
    passa l'app ad Agentico.
- **Progetti**: una griglia, una riga per progetto con dove gira (runner o Cloud, con il ripiego e quanti sotto agenti
  ci finiscono), memoria di lavoro e quelle in lettura, budget del mese (spesa su tetto, barra, "Al tetto") e lanci e
  da rivedere a 30 giorni. I progetti sono quelli dell'organizzazione nell'app: Agentico li riceve dall'app, quindi non c'è "+ Progetto". Il clic
  sulla riga apre la modifica:
  - **Dove gira**: una card per runner e una per il Cloud, con i provider e il ripiego. Scegliendone un'altra, un
    avviso dice cosa cambia prima di salvare: modelli persi e guadagnati, sotto agenti che passano al default di dove gira.
  - **Modelli del progetto**: una tabella con una riga per la chat e una per ogni sotto agente, ognuna con un'etichetta
    cliccabile "modello · effort" (evidenziata se il progetto ha scelto). Il clic apre lo stesso selettore della chat
    (§6.9), che imposta modello ed effort in un colpo solo: in cima "Default: <modello>" (dell'agente, o il ripiego),
    poi solo i modelli di dove gira il progetto, cioè il suo runner e il Cloud (o solo il Cloud), con le intestazioni
    fisse per fonte e provider, e l'effort nel piede con "Default (<effort>)". Sotto il nome, da dove viene il
    valore; cambiando dove gira, la tabella si aggiorna subito: una scelta che lì non c'è torna al default (in
    arancione), un sotto agente che chiede il runner sul Cloud è fermo. È lo stesso livello progetto di Sotto agenti
    (§6.6), modificabile da qui per l'admin dell'organizzazione.
  - **Memoria di lavoro**: il namespace del progetto (`organizzazione/progetto`), in sola lettura; **in sola lettura**,
    le memorie che consulta (con l'`Autocomplete` del framework).
  - **Budget mensile**, con la spesa del mese e cosa succede al tetto.
  - In fondo la zona pericolosa: **ripristinare le impostazioni** ai default (dove gira, modelli ed effort, memorie in
    lettura, budget). Il progetto non si toglie da qui: lo passa l'app.

Non c'è una scheda Predefiniti: il livello organizzazione di modello ed effort non esiste più, lo sostituisce il
default del runner o del Cloud.

### 6.9 Nella chat

- **Intestazione**: il record a cui la chat è legata (la pratica, il sito).
- **Barra del messaggio**, essenziale: i file allegati come chip sopra il testo (si tolgono con la x); sotto, solo
  icone: "+" allega un file, "/" apre i sotto agenti della pagina (o si scrive `/`), poi la pillola del modello con
  l'effort in tono più chiaro ("Claude Sonnet  Medio"; passando sopra, anche runner e provider e da dove viene), che
  apre il menu verso l'alto, e a destra Invia come icona. Il menu ha un gruppo per fonte e provider, con i suoi modelli sotto:
  "runner-a · Claude Code", "runner-a · opencode Go", "Cloud · Vertex AI", "Cloud · OpenAI", "runner-b · Claude Code",
  "Tuo · Claude Code" (§2.1). Prima i gruppi di dove gira il progetto, poi il Cloud, gli altri runner e i tuoi
  abbonamenti. Due intestazioni fisse in alto mentre si scorre: la fonte (runner, Cloud, i tuoi abbonamenti) e sotto il
  provider, così ogni modello dice sempre dove va. L'effort è un piede sempre visibile, con "Torna al default"; nessun
  testo introduttivo. Un modello scelto è sempre di un provider su una fonte precisa
  (`<runner|cloud|mine>:<provider>:<modello>`): la richiesta va a quel runner (o al Cloud, o al tuo abbonamento) con
  quel provider. Così ognuno sceglie in autonomia runner, Cloud o i suoi abbonamenti, il modello
  e l'effort. La scelta vale per la chat di Agentico; i sotto agenti che chiama restano sul loro modello. Costi e
  budget restano del progetto, qualunque fonte paghi.
- **Workspace → Chat**, due blocchi separati per chi decide:
  - **Le tue chat** (solo per te, in ogni progetto): modello ed effort già selezionati quando apri una chat (la pillola
    con il badge Default e lo stesso selettore della chat: in cima "Default: <modello> del progetto", poi tutte le
    fonti, anche i tuoi abbonamenti); titoli scritti dal modello; eventi degli altri agenti tra i messaggi.
  - **Sotto agenti in chat** (per tutto il workspace, li sceglie l'admin): un interruttore per agente, con sotto le
    pagine dove è offerto, e "Tutti" nell'intestazione con il conteggio ("7 su 8 offerti"). Uno spento non compare in
    chat né con `/` né scelto da Agentico; i trigger lo lanciano comunque.

  Le modifiche aspettano **Salva**, nel piede del pannello: finché non si salva il piede dice "Modifiche non salvate"
  e offre Annulla; dopo il salvataggio, "Salvato". Cambiando scheda o chiudendo, le modifiche non salvate si perdono.
- **Fonte scelta che non risponde** (decisione del 2026-12-01): se la fonte scelta per la chat non risponde o finisce il
  credito, la chat si ferma e non passa ad altro da sola. Un avviso dice quale fonte non risponde e offre un bottone
  "Passa a <modello · runner / provider>", la prima disponibile nell'ordine del menu, più "Scegli un altro". Senza una
  scelta nella chat vale invece l'ordine delle connessioni del progetto.
- **Scelta del sotto agente**: quando Agentico chiama un sotto agente, la chat mostra un passo con nome, modello e stato
  ("Classificatore lead · Gemini Flash · in corso"), che si apre sul dettaglio del lancio.
- **Chiamata diretta**: `/` elenca i sotto agenti offerti in questa pagina e i loro comandi (CR-006), per chiamarne uno
  senza passare dalla scelta del modello.
- **Approvazione**: la domanda Approva/Rifiuta (CR-008) mostra le scritture proposte, campo per campo, prima di
  applicarle.
- **Storico**: le chat del record corrente prima delle altre.

### 6.10 Liste e modifica

La regola di tutte le schermate di base: una lista non ha icone di modifica o cancellazione sulla riga. Il clic sulla
riga apre la modifica del record (un `Modal` sovrapposto): prima i campi propri di quel record, poi in fondo la
`DangerZone` del framework (CR-142) con le azioni distruttive, ognuna con cosa fa e la sua conferma (sì/no, o il nome
da riscrivere per ciò che non si annulla). Il pulsante di aggiunta sta nell'intestazione della lista o della sezione,
e aggiungere chiede subito i dati del primo elemento: niente record vuoti.

### 6.11 Componenti

Tutto con i componenti pubblici di `@llmnative/react` (`Tab` verticale, `Card`, `Modal` sovrapposto, `Table`, `Form`,
`Badge`). Due cose da verificare prima della fase che le usa, ed eventualmente da proporre al framework con una CR:

- un modulo generato da uno schema (per Correggi, §6.7);
- la resa leggibile di uno schema di ingresso e uscita (per la Panoramica, §6.6).

## 7. Piano

| Fase | Contenuto | Dove |
|---|---|---|
| 1 | Contratto di invocazione (§3.1), scheda generalizzata (§3.2), pulizia della scheda (§5); modale a gruppi (§6.2) con le schede di oggi spostate | CR Agentico |
| 2 | Registro sul server e chiamata dalla chat via HTTP (§3.3); box e scheda completa dei sotto agenti (§6.6) | CR Agentico |
| 3 | Modello ed effort agente → runner → progetto, runner e memorie, con origine visibile (§3.4); campo del modello, Panoramica, Modelli, default del runner (§6.3–6.5, §6.8); budget (§4.2) | CR Agentico e runner, poi host |
| 4 | Permessi, registro dei lanci, coda di revisione, correzioni, versioni (§4.1–4.5); Attività (§6.7) e chat (§6.9) | CR Agentico, a partire dal CRM |
| 5 | Aggancio per i dati personali, lavori lunghi (§4.6–4.7) | CR Agentico |
| 6 | Migrazione degli host: prima il CRM (agenti sul server, il caso più completo), poi il CMS, poi Playbook | Host |

Ogni fase è rilasciata da sola, con il flusso di `docs/directives/maintainers/llm-rule-change-release.md`; gli host
passano alla nuova versione quando la fase che li riguarda è pubblicata.
