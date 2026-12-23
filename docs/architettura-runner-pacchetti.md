# Runner a pacchetti: sotto agenti, tools e workflow installabili

Stato: proposta (11 dicembre 2026), da rivedere prima delle CR. Prima parte: come lavora il runner e come le app lo
usano attraverso Agentico. Le app citate (un CMS, Playbook) sono esempi: né il runner né Agentico conoscono un'app.

## 1. Obiettivo e principi

Il runner è il nostro server di esecuzione. Oggi nasce già specializzato: un'app che vuole lavoro in background ne
costruisce un'immagine con il suo modulo (`FROM llmnative-runner`, `RUNNER_MODULES`), come il workflow di Playbook.
Per cambiare un agente bisogna ricostruire l'immagine.

Principi (decisioni dell'utente, 11/12/2026):

1. **Il runner nasce vuoto.** È un'immagine Docker con l'harness (Claude Code, opencode), i tenant, le chiavi e i
   container. Tutto ciò che sa fare lo riceve come **pacchetti** salvati sul suo volume persistente.
2. **Tre tipi di pacchetto**, in cartelle separate e richiamabili da soli: **sotto agenti**, **tools**, **workflow**.
3. **Una sola versione per pacchetto.** Un aggiornamento sostituisce quella installata.
4. **Agenti e tools sono agnostici sui dati.** Sono unità funzionali: ricevono i dati nell'ingresso e restituiscono
   dati nell'uscita. Non leggono né scrivono i dati di un'app per conto loro (§3.1).
5. **Il runner non è obbligatorio.** Un'app fa girare i suoi agenti e tools da sé (browser, il suo server, le sue
   cloud function), come oggi. Il runner serve quando l'app usa pacchetti di altre app, quando il lavoro va fatto in
   background (eventi, orari, workflow) o quando l'app sceglie di mandarlo in differita (§3.3).
6. **Le app definiscono i loro agenti e tools con le interfacce di Agentico** e li registrano in Agentico come
   proprietarie (`<app>/<nome>`). Se c'è un runner collegato, Agentico li registra anche lì, alla connessione e a ogni
   deploy (§5).
7. **Catalogo condiviso, abilitazione per organizzazione.** Un'app vede i suoi pacchetti e quelli del runner; ogni
   organizzazione attiva quelli che vuole. Quelli dell'app nascono attivi (§6).
8. **Il workflow è deterministico.** Il dispatcher legge i workflow e lancia gli agenti secondo regole, senza un
   modello che decide il passaggio (§8).
9. **Scollegare un runner toglie i pacchetti di cui l'app è proprietaria** (§5.3).
10. **Le sessioni le tiene Agentico.** Il runner esegue i lanci; chi parla, i messaggi, le decisioni e i costi di una
    sessione restano in Agentico (§7.6).

## 2. I pezzi

| Pezzo | Dove | Che cosa fa |
|---|---|---|
| Immagine del runner | Docker | API, console, harness, avvio dei container. Uguale per tutti. |
| Volume | `/data` (oggi `runner-data:/data`) | Pacchetti, tenant, segreti, lanci. Sopravvive agli aggiornamenti dell'immagine. |
| API dei pacchetti | runner | Registrare, aggiornare, togliere pacchetti; attivarli per un tenant. |
| Dispatcher | runner | Riceve gli eventi (webhook, orari, lanci), legge i workflow, mette in coda, lancia, rispetta i limiti. |
| Esecutore | runner | Esegue un tool in un container isolato, un agente con un modello o nell'harness. |
| MCP interno | runner | Dice cosa il runner sa fare, per tenant; dà agli agenti i loro tools dentro i container. |
| Agentico | in ogni app | Dà le interfacce per definire agenti e tools, li esegue nell'app o li manda al runner, registra i pacchetti dell'app, mostra il catalogo con gli switch, tiene le sessioni, applica i risultati, tiene chiavi MCP, coda Da rivedere e registro. È anche la porta MCP verso l'esterno (CR-053). |

## 3. Il pacchetto

### 3.1 Agnostico sui dati

Un agente o un tool non conosce il database, l'API o i file di un'app. Riceve nell'ingresso tutto ciò su cui
lavora, e restituisce nell'uscita ciò che ha prodotto:

- **leggere** i dati dell'app è compito di chi lancia: l'app (Agentico) o il workflow mettono nell'ingresso il testo
  dell'email, l'HTML della pagina, l'issue, il CSV;
- **scrivere** è compito di chi lancia: l'uscita di un agente è una proposta (i redirect da creare, il tema estratto,
  la classificazione). L'app la applica, dopo l'approvazione se serve. Sul runner non c'è un tool che scrive i dati di
  un'app;
- un tool può raggiungere **fonti esterne** che non sono dati di un'app (una URL pubblica, una sitemap). Se gli serve
  una credenziale (es. una casella di posta), la riceve dalla configurazione del tenant (§4), non dal codice.

Conseguenze: un pacchetto si presta a qualunque app senza rischi sui dati; il runner non tiene credenziali delle app;
il concetto di "tool remoto" non serve. L'effetto `write` resta, per i tools che cambiano qualcosa fuori (inviare
un'email), e passa sempre da un'approvazione.

### 3.2 Struttura e manifest

```text
<nome>/
  agentico.json        # il manifest (obbligatorio)
  README.md            # cosa fa, per chi lo attiva
  bin/…                # tool: l'eseguibile, con le sue dipendenze dentro (un bundle)
  prompts/…            # agente: le istruzioni dei comandi
  skills/<nome>/SKILL.md   # agente: skill caricate a richiesta dall'harness
  hooks/…              # workflow: il codice specifico (es. leggere le etichette di GitHub)
```

Tool:

```json
{
  "kind": "tool",
  "name": "read_sitemap",
  "version": "1.2.0",
  "description": "Legge la sitemap di un sito e ne dà i percorsi.",
  "runtime": "node24",
  "command": ["node", "bin/read-sitemap.mjs"],
  "inputSchema": { "type": "object", "required": ["url"], "properties": { "url": { "type": "string" } } },
  "outputSchema": { "type": "object", "properties": { "paths": { "type": "array", "items": { "type": "string" } } } },
  "effect": "read",
  "network": ["*"],
  "config": [],
  "timeoutSeconds": 60
}
```

Sotto agente:

```json
{
  "kind": "agent",
  "name": "email-classifier",
  "version": "0.3.0",
  "label": "Classificatore di email",
  "description": "Dice di che tipo è un'email e a chi va.",
  "execution": "model",
  "defaults": { "model": "…", "effort": "low", "threshold": 0.8 },
  "commands": [{
    "name": "classify",
    "summary": "Classifica un'email",
    "instruction": "prompts/classify.md",
    "inputSchema": { "type": "object", "required": ["from", "subject", "body"], "properties": { "…": {} } },
    "outputSchema": { "type": "object", "required": ["kind"], "properties": { "kind": { "enum": ["lead", "support", "spam"] } } }
  }],
  "tools": ["read_sitemap"]
}
```

- `runtime` (tool): `node24` o `python3`. Il runner ha un'immagine leggera per ciascuno. Un tool Python gira solo dove
  c'è Python: sul runner, o sul server dell'app se lo ha; nel browser mai.
- `execution`: `model` per un agente che risponde con una chiamata al modello (nessun container: veloce e leggero, come
  gli agenti dichiarativi del server di Agentico oggi); `harness` per un agente che lavora con tools, skill e file
  nell'harness, in un container.
- `tools`: i tools che usa, per nome. L'agente vede solo quelli; se uno non c'è o non è attivo, l'agente non parte.
- `config` (tool): i valori che il tenant deve dare per usarlo (es. `mailbox`, `password`), segreti o no.
- CR-095 (runner 2.24), solo per un tool:
  - `approval: "person"` (con `effect: "write"`): in una chat d'agente aspetta la persona (CR-094);
  - `connections: ["github", "memory"]` (con `network`): riceve un token GitHub dell'installazione del tenant, limitato
    al repository del progetto e ai permessi di `github` (`{ "issues": "write" }`), e l'indirizzo e la chiave della
    memoria del tenant;
  - `project: true`: riceve la configurazione del progetto della sua chat o run (§5.4);
  - `display: "card"`: il suo risultato va in chat come card.

  Agentico li controlla come il runner. Non installa un tool che li usa su un runner prima della 2.24, che lo farebbe
  girare senza: lo dice nel report della sync.
- Il nome completo di un pacchetto è `<proprietario>/<nome>` (es. `cms/read_sitemap`): due app non si pestano i piedi.

### 3.3 Dove gira un agente

Un agente o un tool dell'app ha una sola definizione, scritta con le interfacce di Agentico. Agentico la può eseguire
in due posti:

| Dove | Quando | Esempi |
|---|---|---|
| **Nell'app** (browser, server dell'app, cloud function) | Gli agenti e i tools dell'app, usati mentre si lavora nell'app. È il caso di oggi e resta il default. | Estrarre il tema della pagina aperta, proporre i redirect in chat |
| **Sul runner** | Un pacchetto di un'altra app (l'app non ha il suo codice, quindi può solo chiederlo al runner). | Il CMS usa il classificatore di email di un'altra app |
| | Lavoro in background, fuori dalla vista dell'app: eventi, orari, workflow. | I workflow di Playbook in ascolto su GitHub; ogni notte riesaminare i lead |
| | L'app sceglie di mandare un lavoro in differita (lungo, pesante, o da finire anche a pagina chiusa). | Rigenerare le schede di mille prodotti |

In entrambi i casi la divisione dei compiti è la stessa:

- **la parte che ragiona** (istruzioni, ingresso, uscita, i tools che usa) è il pacchetto;
- **raccogliere i dati e applicare il risultato** resta nell'app: Agentico mette nell'ingresso l'HTML, gli allegati, il
  contesto della pagina, e una **destinazione** dell'app applica l'uscita all'editor o al record (oggi
  `resultDestination`).

Perché funziona: un pacchetto agnostico sui dati (§3.1) dà lo stesso risultato ovunque giri. Un'app senza runner
lavora come oggi, con i suoi agenti e le sue chiavi Cloud; una logica che l'app fa già girare nelle sue cloud function
senza runner resta lì. Un agente semplice sul runner non costa un container (`execution: "model"`).

## 4. Il volume

```text
/data                                   # volume persistente
├── admin-token                         # c'è già: token dell'admin del runner
├── keys.json                           # c'è già: chiavi del runner (piattaforme, progetti, tenant)
├── registry.json                       # c'è già
├── update.json                         # c'è già: aggiornamento dell'immagine
│
├── packages/                           # NUOVO: cosa il runner sa fare, una versione per pacchetto
│   ├── index.json                      #   tipo, nome, proprietario, versione, impronta, dipendenze, stato
│   ├── agents/<proprietario>/<nome>/   #   agentico.json, prompts/, skills/
│   ├── tools/<proprietario>/<nome>/    #   agentico.json, bin/
│   └── workflows/<proprietario>/<nome>/  # agentico.json, hooks/
│
├── tenants/<tenant>/                   # c'è già: un'organizzazione per cartella
│   ├── keys.json, claude.json, accounts/, defaults.json, credit.json   # c'è già
│   ├── packages.json                   #   NUOVO: i pacchetti attivi per il tenant
│   ├── config/<proprietario>/<nome>.json  # NUOVO: la configurazione di un tool per il tenant (segreti 0600)
│   ├── data/<proprietario>/<nome>/     #   NUOVO: lo stato di un workflow per il tenant (cursori, claim)
│   ├── schedules.json                  #   NUOVO: gli orari programmati del tenant
│   ├── workspaces/<sessione>/          #   NUOVO: l'area di lavoro di una sessione harness aperta (§7.6)
│   └── runs/                           #   NUOVO: i lanci del tenant
│       ├── queue.json                  #     in coda e in corso
│       └── <runId>.json                #     esito, costi, scritture in attesa di approvazione
│
└── modules/<nome>/                     # c'è già: i moduli (Playbook oggi), finché non diventano pacchetti
```

- **Sostituzione atomica**: un pacchetto nuovo o aggiornato si scrive in una cartella temporanea dello stesso volume,
  si verifica (manifest, impronta, dipendenze), poi si rinomina al posto di quello vecchio. Un'installazione a metà non
  è mai visibile.
- **Una sola versione**: un lancio già partito finisce con la versione con cui è partito (il runner tiene la cartella
  vecchia finché quei lanci non sono finiti, poi la cancella). Tornare indietro vuol dire registrare di nuovo la
  versione precedente.
- **Impronta**: sha256 del contenuto canonico; il runner la ricalcola e rifiuta il pacchetto se non coincide con quella
  dichiarata.

## 5. Registrazione: le app portano i loro pacchetti

### 5.1 Alla connessione e a ogni deploy

1. L'app dichiara nel suo codice i suoi agenti, tools e workflow (come oggi i sotto agenti e i tools di Agentico).
   La build li impacchetta.
2. Quando l'app collega un runner, Agentico gli manda tutti i suoi pacchetti.
3. A ogni deploy dell'app, Agentico confronta le impronte con quelle del runner e manda solo quelli cambiati; toglie
   quelli che l'app non dichiara più.

Il "sistema di aggiornamento" dei pacchetti di un'app è quindi il deploy dell'app. La compatibilità la garantisce
l'app, che registra sempre un insieme coerente (i suoi agenti con i suoi tools).

### 5.2 Proprietà

> CR-093 (runner 2.23): un pacchetto ha un'identità sua, `<gruppo>/<nome>`, non quella dell'app. Senza `group` resta
> `<app>/<nome>` come prima. Il runner tiene chi lo ha installato (`installedBy`, app e versione): ogni app che porta la
> stessa identità lo installa, e la versione più nuova resta (una più vecchia è rifiutata con `newer-installed`, che
> Agentico mette tra gli avvisi della sync). Un'app toglie solo sé stessa; i file se ne vanno quando nessuna app lo ha
> più. `formerly` porta un pacchetto al nome nuovo: scelte delle organizzazioni, pacchetti tenuti fuori e agent chat
> lo seguono una volta, prima della prima sync. Il pacchetto di un'organizzazione (CR-078) sta nel suo tenant
> (`tenants/<t>/packages/`), comune con `tenant` su un runner più vecchio. Quello che segue descrive il modello di
> prima, che vale ancora per i pacchetti senza gruppo.

- Ogni pacchetto ha un proprietario: l'app che lo ha registrato (dalla chiave di piattaforma con cui lo manda).
- Solo il proprietario aggiorna o toglie un suo pacchetto. Le altre app lo usano e basta.
- Un agente può usare tools di un altro proprietario; se il proprietario li toglie, l'agente non parte più finché
  non ci sono di nuovo (la pagina lo segnala).

### 5.3 Scollegare un runner

Scollegando un runner, Agentico toglie dal runner **tutti i pacchetti di cui l'app è proprietaria**, anche se altre
app li usano: quelle app li vedono sparire dal catalogo, e i loro agenti che ne dipendevano non partono più.
Da CR-093 l'app toglie solo sé stessa: un pacchetto che anche un'altra app ha installato resta.

### 5.4 API

Tutte sotto `/v1`, con le chiavi che il runner ha già e due permessi nuovi.

| Permesso | Chi lo ha | Cosa apre |
|---|---|---|
| `packages` | la chiave di piattaforma di un'app (Agentico) | registrare, aggiornare, togliere i **suoi** pacchetti; leggere il catalogo |
| `run` | la chiave di un tenant | lanciare i pacchetti attivi per quel tenant; attivarli e configurarli |

| Metodo e percorso | Cosa fa |
|---|---|
| `PUT /v1/packages/<tipo>/<nome>` | Corpo: l'archivio (`application/gzip`), impronta in `X-Package-Digest`. Registra o sostituisce un pacchetto del chiamante. `201` nuovo, `200` sostituito o già uguale, `403` di un altro proprietario, `422` manifest o dipendenze non valide (con i problemi). |
| `DELETE /v1/packages/<tipo>/<nome>` | Toglie un pacchetto del chiamante. |
| `DELETE /v1/packages?owner=<app>` | Toglie tutti i pacchetti dell'app (scollegamento). |
| `GET /v1/packages` | Il catalogo: tipo, nome, proprietario, versione, impronta, dipendenze, manifest, stato (`ready` o `broken` con il motivo). |
| `GET \| PUT \| DELETE /v1/tenant/projects/<progetto>` | CR-095 (runner 2.24): la configurazione di un progetto del tenant (chiave del tenant, `packages:tenant`), per i tools con `project: true`. Agentico la scrive dall'app (`packages(app).projects`), senza segreti, e ne tiene una copia che riscrive sul runner nuovo quando l'organizzazione si sposta. |

## 6. Attivo per un'organizzazione

### 6.1 La regola

Il catalogo è condiviso: le pagine **Sotto agenti** e **Tools** di un'app elencano i suoi pacchetti e quelli del
runner collegato, con un badge del proprietario. Ognuno ha un interruttore **Attivo** per l'organizzazione in cui si lavora:

- nel dettaglio del sotto agente o del tool, con Salva solo se cambia; lo cambia l'admin dell'organizzazione;
- la tabella mostra lo stato (una colonna o un badge "non attivo");
- **attivo per default** i pacchetti dell'app (anche per un'organizzazione nuova); **non attivo** quelli di altre app;
- attivare un agente attiva i tools che usa; disattivare un tool usato da un agente attivo chiede conferma e disattiva
  anche l'agente;
- un tool che chiede una configurazione (`config`) si attiva solo dopo averla data, nel suo dettaglio.

Lo stato lo tiene Agentico, per organizzazione: vale anche senza runner, per gli agenti che girano nell'app. Se c'è
un runner, Agentico gliene manda una copia (`tenants/<t>/packages.json`, con la chiave del tenant), perché il runner
lo faccia rispettare ai lanci che parte da sé (workflow, orari).

### 6.2 Che cosa vuol dire "non attivo"

Un sotto agente o un tool non attivo per un'organizzazione, per quell'organizzazione:

- resta nell'elenco, con lo switch spento;
- non compare nella chat né nelle Pagine;
- non si chiama via MCP con una chiave legata a quell'organizzazione;
- non lo lancia nessun workflow né orario di quell'organizzazione.

Per le altre organizzazioni non cambia nulla.

### 6.3 La pagina MCP

Resta dell'app (chiavi, accesso pubblico). Una chiave legata a un'organizzazione vede l'intersezione tra il suo
insieme e ciò che l'organizzazione ha attivo. Una chiave senza organizzazione e l'accesso pubblico vedono solo i
pacchetti dell'app.

## 7. Come esegue

### 7.1 Un tool

1. Controlla l'ingresso contro `inputSchema`.
2. Avvia un container leggero del `runtime`, con il pacchetto montato in sola lettura, la configurazione del tenant,
   la rete dichiarata e limiti di memoria, CPU e tempo.
3. Passa l'ingresso su stdin, legge l'uscita su stdout, la controlla contro `outputSchema`.

Un tool non gira mai nel processo del runner: un pacchetto è codice.

### 7.2 Un sotto agente

- `execution: "model"`: il runner compone le istruzioni del comando, l'ingresso e il contratto di uscita, chiama il
  modello del tenant (account e chiavi che già tiene), controlla l'uscita. Nessun container.
- `execution: "harness"`: avvia il container dell'harness come oggi per le chat, con il pacchetto montato e le skill
  dove l'harness le cerca. I tools gli arrivano dall'MCP interno del container (oggi `agent/tools-mcp.mjs`), solo
  quelli che dichiara; il runner li esegue come al §7.1.

L'esito ha lo stesso contratto di oggi (`AgentRun`: `ok`, `below-threshold`, `needs-approval`, `error`, con usage e
costi).

Il risultato di un sotto agente dell'app sul runner arriva dove arriva quello del browser (CR-058):
- **Stesso nome, stesso agente.** Un pacchetto dell'app e il sotto agente del browser con il suo nome sono lo stesso
  agente (`cms/theme` ↔ `theme`).
- **Componenti aperti.** Il risultato raggiunge i componenti aperti del sotto agente (l'elenco che apre un tema già
  compilato, l'editor che si riempie).
- **Orchestratore.** L'orchestratore offre il pacchetto dove offre il sotto agente.
- **Run in background.** La card di una run in background offre, a risultato arrivato, le destinazioni del pacchetto,
  i componenti aperti e JSON.

### 7.3 Lanciare

| Metodo e percorso | Cosa fa |
|---|---|
| `POST /v1/run` | `{ kind, name, command?, input, context?, options? }` per il tenant della chiave. Subito `{ runId, status: "queued" }`, o l'esito con `?wait=<secondi>`. |
| `GET /v1/runs/<runId>` | Stato ed esito. |
| `GET /v1/runs/<runId>/events` | Gli eventi del lancio in stream (passi, chiamate ai tools). |
| `POST /v1/runs/<runId>/approve` | Fa partire le azioni tenute in attesa (§7.4). |

### 7.4 Le azioni che cambiano qualcosa

Poiché agenti e tools non scrivono i dati delle app, ciò che "scrive" è di due tipi:

- **l'uscita di un agente** che l'app applica (una destinazione): l'app decide se chiedere l'approvazione prima di
  applicarla (oggi: la persona in chat, o la coda Da rivedere per i lanci in background);
- **un tool con effetto `write`** su qualcosa di esterno (inviare un'email): nei lanci in background e via MCP non
  parte, il lancio finisce `needs-approval` e parte con `approve`.

> CR-094 (runner 2.24): in una chat d'agente un tool che scrive può partire, ma con `approval: "person"` aspetta la
> persona. Il runner manda `approval` e Agentico la chiede in chat con la domanda delle approvazioni (CR-008):
> Approva / Rifiuta, con le parole dell'app (`agentChat.describeApproval`). La risposta va al runner da chi è nella
> sessione, se l'app lo permette (`authorize` con `approve`); decisa altrove o scaduta, la domanda si chiude. Il
> runner aspetta al massimo fino a `until` (14 minuti meno il tempo del tool). Ogni messaggio porta chi l'ha scritto,
> e il tool sa chi l'ha chiesto e chi l'ha approvato. Il risultato di un tool `display: "card"` diventa una card
> dell'app (`agentChat.cardOf`). Nel turno restano le approvazioni e come sono finite, mai l'ingresso del tool.

### 7.5 Limiti

Quelli di oggi (`MAX_CHATS`, `MAX_CHATS_PER_TENANT`, memoria e CPU per container, credito degli account), più una
coda: un lancio oltre il limite resta `queued` e parte quando c'è posto.

### 7.6 Le sessioni

Le tiene Agentico: chi parla, i messaggi, le decisioni, le approvazioni, i costi, il registro. Il runner riceve lanci
e non sa che fanno parte di una conversazione:

- **agente `model`**: ogni turno è un lancio con la storia nell'ingresso; il runner non tiene nulla tra un turno e
  l'altro;
- **agente `harness`** con file da tenere tra i turni (una sessione di progettazione): il lancio porta l'id della
  sessione di Agentico e il runner tiene solo l'**area di lavoro** di quella sessione
  (`tenants/<t>/workspaces/<sessione>/`), riusata al turno dopo e cancellata quando Agentico chiude la sessione o
  quando scade;
- **workflow in background**: la "sessione" è l'oggetto su cui lavora (l'issue, l'email), con il suo stato negli
  `hooks` e in `tenants/<t>/data/`; Agentico vede i lanci nel registro e le approvazioni nella coda Da rivedere.

## 8. Il dispatcher e i workflow

### 8.1 Deterministico

Il workflow di Playbook oggi è una macchina a stati letta da `.playbook/dispatch.json`: ogni issue ha un'etichetta
`needs:<agente>` e una `status:<stato>`; l'agente, alla fine del suo turno, decide il passaggio e cambia le etichette;
il dispatcher vede l'evento della GitHub App e lancia l'agente nominato. Nessun modello decide il passaggio: costa zero
token, è prevedibile, si legge nella storia dell'issue. Il dispatcher del runner lavora allo stesso modo.

### 8.2 Il pacchetto workflow

Dichiara:

- **trigger**: gli eventi su cui parte (§8.3);
- **routing**: dallo stato dell'oggetto (le etichette di un'issue) all'agente e al comando da lanciare;
- **ingresso**: come costruirlo dall'evento (i dati: l'issue, il repository, l'email), perché gli agenti sono
  agnostici sui dati (§3.1);
- **passaggio**: il campo dell'uscita dell'agente che dice il prossimo (`handoff: { to, status }`);
- **applicazione**: cosa fare dell'uscita (scrivere le etichette, un commento, aprire una pull request), nei suoi
  `hooks`;
- **regole**: claim, priorità, limiti, dove va il lavoro interrotto o bloccato;
- **gli agenti e i tools che usa**.

Il motore che lo esegue è del runner, generico: eventi, routing, coda, claim, lancio, passaggio, limiti. Il codice
specifico di una fonte (le etichette di GitHub, la CI) è negli `hooks` del pacchetto. Gli `hooks` sono l'unico punto
che legge e scrive dati esterni, con la configurazione del tenant (es. la GitHub App dell'organizzazione).

Dal runner 2.10 (fase R4, CR-059) un workflow ha anche un hook **`prepare`**: gira subito prima dell'agente di un
oggetto e dà al suo container un repository (clonato nell'area di lavoro, il token letto da una variabile) e delle
variabili, con i segreti mascherati in tutto ciò che la run dice. L'agente lavora come uno sviluppatore, con i suoi
comandi. Le regole aggiungono i **gruppi** (`maxPerGroup`: per esempio una sola pull request aperta per repository),
i **fallimenti di fila** prima di `onError` (`failuresToError`: sotto la soglia l'oggetto riprova al prossimo evento,
e nel registro è un nuovo tentativo, non un esito) e la **durata** di una run (`runMinutes`). Ogni oggetto può
avere il suo modello (`options`).

### 8.3 Trigger

| Tipo | Come arriva | Esempio |
|---|---|---|
| `webhook` | `POST /hooks/<tenant>/<proprietario>/<workflow>/<nome>` pubblico; la firma la controllano gli hooks del workflow | evento di una GitHub App, email in arrivo |
| `schedule` | un orario cron del tenant, nel runner | ogni notte riesamina i lead del giorno |
| `run` | un lancio esplicito | da Agentico, da un altro workflow |

### 8.4 Lo stesso agente, usato in tre modi

Lo stesso `email-classifier` può essere un passo di un workflow, essere chiamato via MCP da una chat o da un IDE, o
girare da un orario con un altro comando. Cambia chi lo lancia e con quale ingresso; il contratto è lo stesso.

## 9. L'MCP

- **MCP interno del runner**: dice cosa il runner sa fare per un tenant (i pacchetti attivi) e dà agli agenti i loro
  tools nei container. Non è esposto all'esterno.
- **MCP dell'app** (CR-053, su Agentico): la porta verso l'esterno, con chiavi, accesso pubblico, coda Da rivedere e
  registro. Costruisce il catalogo dai pacchetti dell'app e da quelli attivi sul runner (§6.3); una chiamata
  autorizzata gira sul server dell'app se il pacchetto è suo e può girarci, altrimenti diventa un `POST /v1/run`. Registri o togli un pacchetto, lo attivi o lo disattivi, e l'elenco MCP cambia da sé.

## 10. Playbook a pacchetti

| Oggi (nel modulo) | Domani |
|---|---|
| Il motore del dispatcher (eventi, claim, limiti, coda, priorità) | Il dispatcher generico del runner (§8) |
| Le regole di `dispatch.json` e le operazioni su GitHub | Pacchetto workflow `playbook`: routing dichiarativo, hooks per GitHub (etichette, commenti, pull request, CI) |
| I ruoli (analista, architetto, sviluppatore, …) | Un pacchetto agente per ruolo, `execution: "harness"`, con il repository nell'ingresso (montato dagli hooks) e l'uscita applicata dagli hooks |
| Le operazioni sulla memoria | Pacchetti tool, con l'indirizzo e la chiave della memoria nella configurazione del tenant |
| Le sessioni di progettazione con i kit | Sessione tenuta da Agentico, pacchetti agente `designer-<kit>` (`harness`) con l'area di lavoro della sessione sul runner (§7.6) |
| Backup della memoria, immagini, stato della macchina | Restano del runner: non sono lavoro di agenti |

- **Il lavoro di ogni turno non si alleggerisce**: un turno resta un container dell'harness con un modello.
- **Il sistema sì**: una sola immagine del runner, un ruolo si aggiorna con un deploy dei pacchetti, ogni runner ha
  solo ciò che usa, gli agenti si riusano fuori dal workflow, il motore serve anche altri casi.
- **Stesso risultato di oggi** se il dispatcher generico copre tutto quello che fa il dispatcher di Playbook. Per
  questo Playbook si sposta per ultimo; fino ad allora il suo modulo resta com'è.
- **Verificato (M-Playbook, 12/12/2026)**: gli agenti di Playbook lavorano sul repository e pubblicano da soli
  (commit, push, il CLI del repository): non si esprimono come "repository in ingresso, pubblicazione negli hooks".
  Strada A scelta dall'utente: l'hook `prepare` del workflow prepara il container dell'agente (runner 2.10, CR-059),
  il CLI del repository resta com'è (`playbook/docs/m-playbook-analisi.md`).

## 11. Sicurezza

- Un pacchetto è codice: mai nel processo del runner, sempre in un container con limiti, rete e configurazione
  dichiarate.
- La configurazione e i segreti sono del tenant del lancio; un pacchetto attivo per due tenant non vede mai quelli
  dell'uno lavorando per l'altro.
- Una chiave di piattaforma registra e toglie solo i pacchetti della sua app; una chiave di tenant attiva e lancia
  solo per il suo tenant.
- Ogni registrazione, attivazione e lancio va nel log del runner, senza ingressi né segreti.
- **Eccezione dichiarata (CR-059, runner 2.10):** un workflow con `prepare` dà al container del suo agente un token
  (con i permessi che il workflow gli dà, a scadenza) e delle variabili. La risposta di `prepare` non è mai salvata,
  i valori segreti sono mascherati negli eventi, nel risultato, in `apply` e nei log. Agentico lo dice nella scheda
  del workflow e chiede conferma per accenderlo. Con i suoi comandi l'agente vede anche l'ambiente di Claude Code:
  rischio noto, lo stesso del dispatcher di oggi.

## 12. Decisioni precedenti che cambiano

- 2026-12-01, "sul runner non si installa nulla; il runner scarica il pacchetto della versione e lo tiene in cache":
  i pacchetti si registrano esplicitamente, una versione per pacchetto.
- 2026-12-01, "gli agenti si registrano solo nell'app che li possiede; i tools restano nell'app, raggiunti via MCP":
  agenti e tools si registrano sul runner dall'app proprietaria; i tools non leggono i dati dell'app, li ricevono.
- CR-023/CR-050 (sotto agenti del browser): restano, e la stessa definizione diventa anche un pacchetto che il runner
  può eseguire (§3.3).
- CR-052/CR-053: la pagina MCP e l'endpoint costruiscono il catalogo dai pacchetti dell'app e da quelli attivi sul
  runner.

## 13. Decise l'11/12/2026

- Il runner non è obbligatorio; serve per pacchetti di altre app, background e lavoro in differita (§3.3).
- Le app definiscono agenti e tools con le interfacce di Agentico e li registrano in Agentico come proprietarie
  (`<app>/<nome>`); Agentico li porta sul runner.
- Runtime dei tools: Node e Python.
- Le sessioni le tiene Agentico; il runner tiene solo l'area di lavoro di una sessione harness (§7.6).
- Registrazione: l'app dichiara agenti e tools nel suo codice e li invia al runner quando lo collega e a ogni deploy,
  dal suo server (che ha la chiave); per un'app che li definisce nel browser, la build ne produce i pacchetti.
- Dove gira un agente dell'app: dove dice il progetto (Cloud o runner). Per un caso specifico l'app può mandare un
  singolo lancio su un runner (`where` sul lancio), ad esempio un lavoro lungo o in background.

- Ordine dei lavori (decisione dell'utente): si implementa tutto prima di provare. Prima il sistema di base (R1, A1,
  R2, A2, R3, A3), poi la migrazione di tutte le app (CMS, Playbook, CRM); solo alla fine si ricollegano i runner, così
  ogni app installa e registra i suoi pacchetti con il flusso reale. Poi, app per app, si accendono e si usano gli agenti
  e i tools delle altre app: prima dalla chat di Agentico, poi in background chiedendolo in chat. Nessuna prova
  parziale prima.

## 14. Domande aperte

1. Un tool Python di un'app senza runner: si può solo dichiarare, non eseguire. Va segnalato nella pagina.

## 15. Piano

Prima il sistema di base, poi la migrazione delle app, poi le prove (§13).

| Fase | Dove | Cosa | Stato |
|---|---|---|---|
| R1 | runner | Pacchetti agente (`model`) e tool (Node e Python): volume, `PUT/GET/DELETE /v1/packages`, proprietario, attivazione e configurazione per tenant, `POST /v1/run` sincrono, tool isolato in container. | rilasciata (2.7.0) |
| A1 | Agentico | Interfacce per definire agenti e tools come pacchetti; registrazione alla connessione e al deploy, scollegamento; Sotto agenti e Tools con i pacchetti dell'app e del runner e lo switch Attivo; lancio nell'app o sul runner; MCP dal catalogo; i pacchetti di altre app in chat. | rilasciata (0.64.0, 0.65.0) |
| R2 | runner | Agenti `harness` che usano i loro tools; lanci asincroni con stato ed eventi; azioni in attesa e `approve`; coda e limiti. | rilasciata (runner 2.8.0) |
| A2 | Agentico | Pacchetti agente con tools; "fallo in background" dalla chat: il lancio parte sul runner, la chat ne segue lo stato e mostra l'esito anche dopo aver chiuso la pagina; approvazioni delle azioni in attesa. | rilasciata (0.66.0) |
| R3 | runner | Dispatcher: trigger `webhook` e `schedule`, workflow deterministici con hooks. | rilasciata (runner 2.9.0) |
| R4 | runner | Hook `prepare` (repository e variabili nel container dell'agente), gruppi, fallimenti di fila, durata, modello per oggetto (issue #7). | rilasciata (runner 2.10.0) |
| A3 | Agentico | Workflow e trigger come pacchetti dell'app; la loro attivazione per organizzazione; esiti nel registro. | rilasciata (0.67.0, CR-057) |
| A4 | Agentico | `prepare` e le nuove regole nei pacchetti workflow; l'eccezione detta e confermata nella scheda; i tentativi nel registro (CR-059). | rilasciata (0.69.0, CR-059) |
| M-CMS | CMS | Tutti i sotto agenti (tema, html-to-liquid, redirects) e i tools di raccolta come pacchetti, prodotti dalla build; destinazioni del CMS per le uscite (issue #3 del CMS); i risultati arrivano ai componenti del CMS e dalla card delle run in background (CR-058 di Agentico). | fatta nel CMS (branch `feat/agentico-pannello`); CR-058 rilasciata (0.68.0) |
| R5 | runner | Più modelli per agente in ordine (`options.models`), il primo con credito; un workflow senza credito attende, non fallisce (issue #8). | rilasciata (runner 2.11.0) |
| M-Playbook | Playbook | Ruoli e tools in pacchetti, workflow `playbook` sul dispatcher (i workflow che ascoltano GitHub); il modulo di oggi resta finché il nuovo percorso non fa tutto. | fatta (Playbook `7b36c5a`, `4d04dea`; Agentico 0.69.1) |
| M-CRM | CRM | I suoi agenti e tools come pacchetti; destinazioni del CRM per le uscite. | fatta nel CRM (PR #446 verso develop; Agentico 0.69.2) |
| Prove | tutte | Ricollegare i runner (registrazione reale); app per app accendere e usare agenti e tools delle altre app dalla chat, poi in background chiesto in chat, poi con trigger e workflow. | da fare |
