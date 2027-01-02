# Change Requests

> Ogni CR rappresenta un'unità di lavoro autonoma con motivazione, scope e checklist.
> Stato: `⬜ todo` · `🔄 in progress` · `✅ done` · `🚫 cancelled`

---

## Indice

| CR | Titolo | Priorità | Dipende da | Stato |
|----|--------|----------|-----------|-------|
| [CR-001](#cr-001--estrazione-di-agentico-come-pacchetto) | Estrazione di Agentico come pacchetto `@llmnative/agentico` | Alta | — | ✅ |
| [CR-002](#cr-002--ui-solo-con-componenti-del-framework) | UI di Agentico solo con componenti del framework | Media | CR-001 | ⬜ |
| [CR-003](#cr-003--subagent-remoti-avvio-diretto-chat-per-entità-azioni-del-pannello) | Subagent remoti, avvio diretto, chat per entità, azioni del pannello | Alta | CR-001 | ✅ |
| [CR-004](#cr-004--messaggi-a-parti-testo-ragionamento-passi-domande) | Messaggi a parti: testo, ragionamento, passi, domande | Alta | CR-109 (framework) | ✅ |
| [CR-005](#cr-005--pannello-ridimensionabile-e-domande-ancorate-in-fondo) | Pannello ridimensionabile e domande ancorate in fondo alla chat | Alta | CR-004 | ✅ |
| [CR-006](#cr-006--comandi-slash-del-subagent-nel-prompt) | Comandi slash del subagent nel prompt | Alta | CR-003 | ✅ |
| [CR-007](#cr-007--subagent-conversazionali) | Subagent conversazionali: la risposta è un messaggio della chat | Alta | CR-004 | ✅ |
| [CR-008](#cr-008--approvazione-della-persona-per-i-tool-rischiosi) | Approvazione della persona per i tool rischiosi | Alta | CR-005 | ✅ |
| [CR-009](#cr-009--esecutore-accanto-al-catalogo-ai) | Esecutore accanto al catalogo AI: un subagente sceglie per turno dove gira | Alta | CR-003, CR-121 (framework) | ✅ |
| [CR-010](#cr-010--data-dinizio-di-una-chat-e-catalogo-ai-limitato-per-chat) | Data d'inizio di una chat, e catalogo AI limitato per chat | Alta | CR-003, CR-009 | ✅ |
| [CR-011](#cr-011--titoli-delle-chat-scritti-dal-modello-modificabili) | Titoli delle chat scritti dal modello, modificabili; chat vuote non tenute | Alta | CR-010 | ✅ |
| [CR-012](#cr-012--livello-di-ragionamento-dei-turni-sul-catalogo-ai) | Livello di ragionamento dei turni sul catalogo AI | Alta | CR-010, CR-122 (framework) | ✅ |
| [CR-013](#cr-013--chat-salvate-tenute-anche-dallhost) | Chat salvate tenute anche dall'host (backend dello store) | Alta | CR-003 | ✅ |
| [CR-014](#cr-014--card-nei-messaggi-della-chat) | Card nei messaggi della chat, con le azioni dell'host | Alta | CR-004 | ✅ |
| [CR-015](#cr-015--continua-senza-ai-solo-se-lagente-ha-un-risultato-senza-modello) | Continua senza AI solo se l'agente ha un risultato senza modello | Media | — | ✅ |
| [CR-016](#cr-016--riprova-e-modifica-di-un-messaggio-della-persona) | Riprova e modifica di un messaggio della persona | Alta | CR-003, CR-009 | ✅ |
| [CR-017](#cr-017--allegati-per-lesecutore) | Allegati per l'esecutore | Alta | CR-003, CR-124 (framework) | ✅ |
| [CR-018](#cr-018--sessioni-di-una-chat-e-chi-parla) | Sessioni di una chat e chi parla (avatar) | Alta | CR-010, CR-013 | ✅ |
| [CR-019](#cr-019--attività-degli-altri-agenti-nella-chat) | Attività degli altri agenti nella chat (eventi dell'host) | Alta | CR-018 | ✅ |
| [CR-020](#cr-020--immagini-in-vista-ed-eventi-in-corso) | Immagini in vista ed eventi in corso | Media | CR-017, CR-019 | ✅ |
| [CR-021](#cr-021--azioni-sulle-card-degli-eventi-e-testo-precompilato) | Azioni sulle card degli eventi e testo precompilato nella chat | Alta | CR-019 | ✅ |
| [CR-022](#cr-022--impostazioni-di-agentico-in-una-sua-modale-con-i-connettori-ai) | Impostazioni di Agentico in una sua modale, con i connettori AI | Alta | CR-132, CR-134 (framework) | ✅ |
| [CR-023](#cr-023--routing-sottoagenti-strumenti-e-contesto-per-pagina) | Routing: sottoagenti, strumenti e contesto per pagina | Alta | — | ✅ |
| [CR-024](#cr-024--harness-dellhost-modelli-che-girano-col-loro-ciclo-di-strumenti-per-ogni-agente) | Harness dell'host: modelli col loro ciclo di strumenti, per ogni agente | Alta | CR-009, CR-016, CR-022 | ✅ |
| [CR-025](#cr-025--pacchetto-server-llmnativeagenticoserver) | Pacchetto server: connessioni, runner, memoria, progetti | Alta | CR-024, runner 1.2 | ✅ |
| [CR-026](#cr-026--impostazioni-connessioni-memoria-progetti) | Impostazioni: Connessioni, Memoria, Progetti sul backend dell'host | Alta | CR-025 | ✅ |
| [CR-027](#cr-027--memorie-di-proprietà-dei-namespace) | Memorie di proprietà dei namespace: ogni tenant amministra le sue | Alta | CR-025 | ✅ |
| [CR-028](#cr-028--runner-di-proprietà-dei-namespace) | Runner di proprietà dei namespace, e `tenantOwned` dell'host | Alta | CR-027 | ✅ |
| [CR-031](#cr-031--tre-livelli-app-organizzazione-progetto-namespace-organizzazioneprogetto) | Tre livelli: app, organizzazione, progetto; namespace `organizzazione/progetto` | Alta | CR-025, CR-027, CR-028, runner | ✅ |
| [CR-032](#cr-032--harness-del-runner-chat-riaperta-modello-scelto-tenuto-modelli-aggiornati) | Harness del runner: chat riaperta, modello scelto tenuto, modelli aggiornati | Alta | CR-024, CR-026, CR-031 | ✅ |
| [CR-033](#cr-033--una-sessione-che-segue-la-pagina-contesto-e-strumenti-a-ogni-messaggio-storico-delle-sessioni) | Una sessione che segue la pagina: contesto e strumenti a ogni messaggio, storico delle sessioni | Alta | CR-011, CR-018, CR-023, CR-032, runner 2.1.0 | ✅ |
| [CR-034](#cr-034--runner-agnostico-esito-strutturato-contesto-del-lancio-system-prompt-aggiornamento-e-coolify) | Runner agnostico: esito strutturato, contesto del lancio, system prompt, aggiornamento e Coolify | Alta | CR-031, CR-033, runner 2.1.0 | ✅ |
| [CR-035](#cr-035--scheda-del-sotto-agente-registro-sul-server-e-contratto-unico) | Scheda del sotto agente, registro sul server e contratto unico | Alta | CR-031, CR-034 | 🔄 |
| [CR-036](#cr-036--registro-delle-attività-costi-e-budget-revisione-correzioni-e-revisore) | Registro delle attività, costi e budget, revisione, correzioni e Revisore | Alta | CR-035 | 🔄 |
| [CR-037](#cr-037--pannello-nuovo-gruppi-panoramica-attività-da-rivedere-e-budget-nelle-impostazioni) | Pannello nuovo: gruppi, Panoramica, Attività, Da rivedere e budget nelle impostazioni | Alta | CR-036, framework 3.24.0 | 🔄 |
| [CR-038](#cr-038--sorgente-unica-sul-server-di-agentico-chiavi-del-cloud-modelli-del-progetto-chat-e-pagine) | Sorgente unica sul server di Agentico: chiavi del Cloud, modelli del progetto, chat e pagine | Alta | CR-037 | 🔄 |
| [CR-039](#cr-039--pannello-come-il-prototipo-intestazione-menu-con-icone-panoramica-e-connessioni) | Pannello come il prototipo: intestazione, menu con icone, Panoramica e Connessioni | Alta | CR-037, CR-038 | ✅ rilasciata (0.47.0) |
| [CR-040](#cr-040--connessioni-con-una-sola-esperienza-i-miei-abbonamenti-cloud-e-runner) | Connessioni con una sola esperienza: I miei abbonamenti, Cloud e runner | Alta | CR-039 | ✅ rilasciata (0.48.0) |
| [CR-041](#cr-041--progetti-la-riga-apre-il-progetto-budget-e-modelli-in-una-finestra) | Progetti: la riga apre il progetto, budget e modelli in una finestra | Media | CR-037, CR-038 | ✅ rilasciata (0.49.0) |
| [CR-042](#cr-042--connessioni-come-il-prototipo-schede-di-runner-e-cloud-default-modelloeffort--provider-a-icona) | Connessioni come il prototipo: schede di runner e Cloud, default modello+effort, + Provider a icona | Alta | CR-040, CR-041 | ✅ rilasciata (0.50.0) |
| [CR-043](#cr-043--runner-senza-predefinito-né-svuotamento-un-workspace-senza-runner-ha-un-errore-esplicito) | Runner senza predefinito né svuotamento: un workspace senza runner ha un errore esplicito | Media | CR-042 | 🔄 |
| [CR-044](#cr-044--scollegare-un-runner-anche-con-workspace-sopra) | Scollegare un runner anche con workspace sopra | Media | CR-043 | 🔄 |
| [CR-045](#cr-045--il-nome-del-runner-segue-lindirizzo-finché-non-lo-scegli) | Il nome del runner segue l'indirizzo finché non lo scegli | Bassa | CR-042 | 🔄 |
| [CR-047](#cr-047--progetti-come-il-prototipo-dove-gira-memorie-budget-e-soglie-per-progetto-via-la-pagina-budget) | Progetti come il prototipo: dove gira, memorie, budget e soglie per progetto; via la pagina Budget | Alta | CR-041, CR-043, CR-046 | 🔄 |
| [CR-048](#cr-048--il-contratto-di-un-comando-è-ingresso-e-uscita-outputschema-obbligatorio) | Il contratto di un comando è ingresso e uscita: `outputSchema` obbligatorio | Alta | CR-035 | ✅ |
| [CR-049](#cr-049--un-tool-è-una-cli-ingresso-uscita-ed-effetto-dichiarati) | Un tool è una CLI: ingresso, uscita ed effetto dichiarati | Alta | CR-048 | ✅ |
| [CR-050](#cr-050--le-regole-di-pagina-offrono-i-sotto-agenti-e-tutte-le-altre-pagine) | Le regole di pagina offrono i sotto agenti, e "Tutte le altre pagine" | Alta | CR-023 | ✅ |
| [CR-051](#cr-051--una-pagina-ha-più-percorsi) | Una pagina ha più percorsi | Alta | CR-050 | ✅ |
| [CR-052](#cr-052--pagina-mcp-accesso-pubblico-e-chiavi-del-server-mcp-dellapp) | Pagina MCP: accesso pubblico e chiavi del server MCP dell'app | Alta | CR-049, CR-050 | ✅ |
| [CR-053](#cr-053--endpoint-mcp-dellapp) | Endpoint MCP dell'app | Alta | CR-052 | 🔄 |
| [CR-054](#cr-054--pacchetti-sul-runner-registrazione-catalogo-con-lo-switch-attivo-lancio-sul-runner) | Pacchetti sul runner: registrazione, catalogo con lo switch Attivo, lancio sul runner | Alta | runner 2.7.0, CR-053 | 🔄 |
| [CR-055](#cr-055--i-pacchetti-di-altre-app-nella-chat) | I pacchetti di altre app nella chat | Alta | CR-054 | 🔄 |
| [CR-056](#cr-056--agenti-con-tools-sul-runner-lanci-in-background-dalla-chat-approvazioni) | Agenti con tools sul runner, lanci in background dalla chat, approvazioni | Alta | CR-055, runner 2.8.0 | 🔄 |
| [CR-057](#cr-057--workflow-e-trigger-come-pacchetti-dellapp-attivazione-per-organizzazione-esiti-nel-registro) | Workflow e trigger come pacchetti dell'app, attivazione per organizzazione, esiti nel registro | Alta | CR-056, runner 2.9.0 | 🔄 |
| [CR-058](#cr-058--i-risultati-dei-pacchetti-dellapp-arrivano-dove-arrivano-quelli-del-browser) | I risultati dei pacchetti dell'app arrivano dove arrivano quelli del browser | Alta | CR-055, CR-056, CR-057 | 🔄 |
| [CR-059](#cr-059--workflow-che-preparano-il-container-dellagente-gruppi-fallimenti-consecutivi) | Workflow che preparano il container dell'agente, gruppi, fallimenti consecutivi | Alta | CR-057, runner 2.10.0 | ✅ rilasciata (0.69.0) |
| [CR-060](#cr-060--sotto-agenti-in-linea-nella-chat-e-menu-con-) | Sotto agenti in linea nella chat e menu con "/" | Alta | CR-033, CR-056, CR-006 | 🔄 |
| [CR-061](#cr-061--il-sotto-agente-con-cui-parte-una-chat-nuova) | Il sotto agente con cui parte una chat nuova | Alta | CR-060, CR-006 | ✅ rilasciata (0.75.1) |
| [CR-062](#cr-062--copia-la-chiave-di-una-memoria) | "Copia la chiave" di una memoria | Media | CR-027 | ✅ rilasciata (0.76.0) |
| [CR-063](#cr-063--linee-guida-e-proposte-nel-pannello) | Linee guida e proposte nel pannello | Media | CR-036, CR-037 | ✅ rilasciata (0.77.0) |
| [CR-064](#cr-064--il-progetto-e-il-ruolo-delle-run-di-workflow-nellattività) | Il progetto e il ruolo delle run di workflow nell'Attività | Alta | CR-057, runner 2.17.0 | ✅ |
| [CR-067](#cr-067--gli-agenti-di-un-workflow-nella-chat-mentre-lavorano) | Gli agenti di un workflow nella chat, mentre lavorano | Media | CR-057, CR-064 | ✅ rilasciata (0.81.0) |
| [CR-068](#cr-068--gli-agenti-di-un-workflow-nella-chat-in-tempo-reale-e-in-diretta) | Gli agenti di un workflow nella chat, in tempo reale e in diretta | Media | CR-067, CR-056, CR-057 | ✅ rilasciata (0.82.0) |
| [CR-069](https://github.com/sherpadvisorylab/llmnative-agentico/issues/53) | Costi reali e costi non reali (abbonamenti) separati | Media | CR-036, CR-068 | ✅ |
| [CR-066](#cr-066--gli-aggiornamenti-disponibili-nellintestazione-delle-impostazioni) | Gli aggiornamenti disponibili nell'intestazione delle impostazioni | Media | runner 2.5 (aggiornamento da sé) | ✅ |
| [CR-065](#cr-065--la-select-dei-modelli-raggruppata-esportata-per-le-app) | La select dei modelli raggruppata, esportata per le app | Media | CR-042 | ✅ |
| [CR-070](https://github.com/sherpadvisorylab/llmnative-agentico/issues/54) | Lo sforzo risolto al posto di "Default" nel selettore modello e sforzo | Media | CR-042, CR-047, CR-065 | ✅ rilasciata (0.87.0) |
| [CR-071](https://github.com/sherpadvisorylab/llmnative-agentico/issues/56) | Il modello consigliato di un sotto agente dell'app | Media | CR-047, CR-060, CR-070 | ✅ rilasciata (0.88.0) |
| [CR-072](https://github.com/sherpadvisorylab/llmnative-agentico/issues/58) | Le linee guida come pulsante di Da rivedere | Media | CR-036, CR-037, CR-063 | ✅ rilasciata (0.89.0) |
| [CR-073](https://github.com/sherpadvisorylab/llmnative-agentico/issues/60) | La scheda del workflow: Controlla ora, eccezione come informazione, nuovo indirizzo seguito dall'app | Media | CR-057, CR-059 | ✅ rilasciata (0.90.0) |
| [CR-074](https://github.com/sherpadvisorylab/llmnative-agentico/issues/62) | L'organizzazione sceglie dove si lavora: runner del background e della chat, modello e sforzo di default | Alta | CR-047, CR-057, CR-070 | ✅ rilasciata (0.91.0) |
| [CR-075](https://github.com/sherpadvisorylab/llmnative-agentico/issues/64) | Il runner come contenitore: cosa è installato, installa e disinstalla, "installato su" | Alta | CR-054, CR-057, CR-074 | ✅ rilasciata (0.92.0) |
| [CR-076](https://github.com/sherpadvisorylab/llmnative-agentico/issues/66) | Workflow con identità e interruttore, una tabella e una scheda per i sotto agenti, tool leggibili | Alta | CR-054, CR-057, CR-075 | ✅ rilasciata (0.93.0) |
| [CR-077](https://github.com/sherpadvisorylab/llmnative-agentico/issues/68) | Regole del workflow dal workflow, in sola lettura in Agentico, "Aggiorna" dalla scheda | Alta | CR-057, CR-075, CR-076 | ✅ rilasciata (0.94.0) |
| [CR-078](https://github.com/sherpadvisorylab/llmnative-agentico/issues/70) | Il workflow su issue di GitHub in Agentico: pacchetti per organizzazione, interruttore, connessioni, migrazione | Alta | CR-073, CR-075, CR-076, CR-077 | ✅ rilasciata (0.95.0) |
| [CR-079](https://github.com/sherpadvisorylab/llmnative-agentico/issues/72) | Ritocchi dalle prove su un runner vero: scheda del workflow, accensione in un clic, avvisi del contratto, disinstallazione, sincronizzazione | Media | CR-075, CR-076, CR-077, CR-078 | ✅ rilasciata (0.96.0) |
| [CR-080](https://github.com/sherpadvisorylab/llmnative-agentico/issues/74) | I worker di un'organizzazione in tempo reale: stream, hook e componente | Media | CR-068, CR-078 | ✅ rilasciata (0.97.0) |
| [CR-081](https://github.com/sherpadvisorylab/llmnative-agentico/issues/77) | Una riga dell'activity chiusa che resta in coda e occupa un worker | Media | CR-056, CR-080 | ✅ rilasciata (0.97.2) |
| [CR-082](https://github.com/sherpadvisorylab/llmnative-agentico/issues/79) | Un link alla scheda di un workflow, un solo Salva nella scheda del runner e le icone dell'indirizzo del webhook | Bassa | CR-037, CR-075, CR-076, CR-078 | ✅ rilasciata (0.98.0) |
| [CR-083](https://github.com/sherpadvisorylab/llmnative-agentico/issues/81) | Gli avvisi del riquadro GitHub issues: la migrazione fatta in una riga, gli eventi non smistati già visti | Bassa | CR-078, CR-079, CR-082 | ✅ rilasciata (0.99.0) |
| [CR-084](https://github.com/sherpadvisorylab/llmnative-agentico/issues/83) | I kit di Playbook come agenti delle sessioni: skill di più file e chat d'agente dal server | Alta | CR-056, CR-060, CR-074 | ✅ rilasciata (0.100.0) |
| [CR-085](https://github.com/sherpadvisorylab/llmnative-agentico/issues/85) | Gli agenti remoti con il modello e l'effort della chat: i modelli del runner, il default del progetto, l'effort nel turno | Media | CR-003, CR-047, CR-061, CR-065, CR-084 | ✅ rilasciata (0.101.0) |
| [CR-086](https://github.com/sherpadvisorylab/llmnative-agentico/issues/87) | Agenti avviati dalla chat con i parametri dell'app: il menu /, una chat nuova con l'agente scelto, il modello del runner | Media | CR-003, CR-060, CR-061, CR-085 | ✅ rilasciata (0.102.0) |
| [CR-091](https://github.com/sherpadvisorylab/llmnative-agentico/issues/99) | Le agent chat di un pacchetto come chat standard di Agentico | Alta | CR-084, CR-085, CR-088, CR-089 | ✅ rilasciata (0.107.0) |
| [CR-095](https://github.com/sherpadvisorylab/llmnative-agentico/issues/108) | Gli strumenti del runner 2.24 e la configurazione dei progetti | Alta | CR-074, CR-093, CR-094, runner #36 (2.24.0) | ✅ rilasciata (0.110.0) |
| [CR-100](https://github.com/sherpadvisorylab/llmnative-agentico/issues/118) | Nomi e versioni dei modelli in Progetti → modelli | Bassa | CR-098, CR-099 | ✅ rilasciata (0.114.0, 0.114.1, 0.114.2, 0.114.3) |
| [CR-101](https://github.com/sherpadvisorylab/llmnative-agentico/issues/123) | Il modello usato davvero nella scheda tecnica di un turno | Bassa | CR-100, runner #51 | ✅ rilasciata (0.115.0) |
| [CR-102](https://github.com/sherpadvisorylab/llmnative-agentico/issues/125) | Un abbonamento i cui modelli non si leggono dal provider lo dice nel menu | Bassa | runner #53 | ✅ rilasciata (0.116.0) |
| [CR-103](https://github.com/sherpadvisorylab/llmnative-agentico/issues/128) | I modelli letti freschi dal provider quando si apre il menu | Bassa | CR-102, runner #55, framework CR-177 | ✅ rilasciata (0.117.0) |
| [CR-104](https://github.com/sherpadvisorylab/llmnative-agentico/issues/130) | I modelli in ordine di nome nel menu; la lettura fresca com'è, errori del Cloud compresi | Bassa | CR-103, framework CR-178 | ✅ rilasciata (0.118.1) |
| [CR-107](https://github.com/sherpadvisorylab/llmnative-agentico/issues/139) | Il composer di una chat d'agente parte dal default del manifest prima di quello del runner | Media | CR-071, CR-086 | ✅ rilasciata (0.119.3–0.119.5) |
| [CR-106](https://github.com/sherpadvisorylab/llmnative-agentico/issues/137) | Una chat d'agente che l'app apre da sola parte senza testo | Alta | CR-091, CR-016 | ✅ rilasciata (0.119.2) |
| [CR-105](https://github.com/sherpadvisorylab/llmnative-agentico/issues/133) | Un modello scelto chiude il menu; l'effort lo lascia aperto | Bassa | CR-065 | ✅ rilasciata (0.119.0) |
| [CR-099](https://github.com/sherpadvisorylab/llmnative-agentico/issues/116) | La versione dei modelli del runner nel composer | Media | CR-098, runner #45 (2.27.0) | ✅ rilasciata (0.113.0) |
| [CR-098](https://github.com/sherpadvisorylab/llmnative-agentico/issues/114) | I modelli col nome di models.dev nel composer | Media | framework CR-175 | ✅ rilasciata (0.112.0) |
| [CR-097](https://github.com/sherpadvisorylab/llmnative-agentico/issues/111) | La chat continua quando la persona sceglie un altro agente con "/" | Alta | CR-086, CR-096 | ✅ rilasciata (0.111.0) |
| [CR-096](https://github.com/sherpadvisorylab/llmnative-agentico/issues/110) | Chi parla, sempre: icona, nome (tipo) e scheda del turno su ogni risposta | Alta | CR-018, CR-068 | ✅ rilasciata (0.111.0) |
| [CR-094](https://github.com/sherpadvisorylab/llmnative-agentico/issues/106) | Le approvazioni della persona nelle chat d'agente | Alta | CR-008, CR-091, CR-092, runner #36 (2.24.0) | ✅ rilasciata (0.109.0) |
| [CR-093](https://github.com/sherpadvisorylab/llmnative-agentico/issues/103) | Le risorse dell'app sul runner per identità, non per app | Alta | CR-078, runner #33 (2.23.0) | ✅ rilasciata (0.108.0, 0.108.1) |
| [CR-092](https://github.com/sherpadvisorylab/llmnative-agentico/issues/101) | Il turno di una agent chat non si ferma se il browser si scollega | Alta | CR-091 | ✅ rilasciata (0.107.1) |
| [CR-090](https://github.com/sherpadvisorylab/llmnative-agentico/issues/97) | La tabella dei Subagenti per workflow, con il suo orchestratore in testa | Media | CR-076, CR-084, CR-086 | ✅ rilasciata (0.106.0) |
| [CR-087](https://github.com/sherpadvisorylab/llmnative-agentico/issues/89) | Il nome della memoria nei Progetti come nella scheda Memoria: solo il namespace | Bassa | CR-047, framework CR-173 | ✅ rilasciata (0.105.0) |
| [CR-088](https://github.com/sherpadvisorylab/llmnative-agentico/issues/90) | Uscire dalle domande: rispondere a parole proprie dal campo di testo | Media | CR-004, CR-005 | ✅ rilasciata (0.103.0) |
| [CR-089](https://github.com/sherpadvisorylab/llmnative-agentico/issues/92) | Il modello scelto resta con la chat; "Skip" accanto a Next nelle domande | Media | CR-065, CR-085, CR-088, framework CR-172 | ✅ rilasciata (0.104.0) |

---

## CR-107 — Il composer di una chat d'agente parte dal default del manifest prima di quello del runner

**Stato:** ✅ rilasciata il 02/01/2027 (0.119.3, 0.119.4, 0.119.5) · Issue #139
**Origine:** la chat di progetto di playbook dà come `defaults` il primo modello dell'orchestratore del workflow
(Opus), ma un progetto senza una scelta salvata apriva la chat con il default del runner (Sonnet): il composer
(`useAgentModelChoice`) passava dalla scelta del progetto a `harness.defaultModel()`.

- Ordine del modello: quello scelto dalla persona, quello del progetto, `manifest.defaults.model`, il default del
  runner. L'effort: la persona, il progetto, `manifest.defaults.effort`.
- Il default dell'app vale solo se è tra i `models()` dell'harness, com'è o salvato come `provider::model`
  (`AgenticoHarness.modelFor`, dal runner `runnerModelFor`); altrimenti il default del runner, come prima.
- Lo stesso nell'esecutore sull'harness (`createHarnessExecutor`, `HarnessExecutorOptions.defaults`, da `useAgent` col
  manifest dell'agente). `appDefault(harness, defaults)` esportata.
- 0.119.4: un modello salvato con la sua versione (`claude-code::claude-opus-5-6`, come playbook scrive le scelte e i
  default) è l'alias del runner che gira come quella versione (`opus`, da `resolved` del runner 2.27): `runnerAliases`
  in `projectChoice`, `runnerModelFor` e nell'harness del runner. Prima non era tra i modelli offerti e la chat partiva
  dal default del runner, anche con la scelta del progetto.
- 0.119.5: il default dell'app viene subito dopo la scelta del progetto e prima del modello usato per ultimo dalla
  persona in qualunque chat (`rememberedModel` di `useAgent`): l'esecutore sull'harness lo dà come `projectModel` e
  `projectReasoning`, e i suoi turni mandano il suo effort. Verificato nello studio: la chat di progetto aperta
  dall'app partiva con `sonnet`, il modello ricordato nel browser.
- Test: `tests/unit/slashStart.test.tsx`, `tests/unit/harness.test.tsx`, `tests/unit/backendHarness.test.tsx`.

---

## CR-106 — Una chat d'agente che l'app apre da sola parte senza testo

**Stato:** ✅ rilasciata il 02/01/2027 (0.119.2) · Issue #137
**Origine:** la chat di progetto di playbook si apre da sola (l'orchestratore legge il progetto), senza un messaggio
della persona. Il client mandava il primo turno con il testo vuoto e `start`, e la rotta lo rifiutava
(`text is required`): ogni nuova chat di progetto si apriva con un errore. Riprova, senza un messaggio della persona da
rimandare, mandava "Retry." (CR-016), e l'agente rispondeva di non sapere cosa riprovare.

- `readSendBody` accetta un `start` senza testo; dopo `prepare`, una chat nuova parte se ha qualcosa da dire: la skill
  dell'agente (`startSkillOf`) o il `firstMessage` dell'app. Una chat che esiste già, o ripresa sul runner, vuole il
  messaggio della persona (`text is required`, come prima).
- `agentChatFirstMessage` senza argomento: `Start with the skill \`<skill>\`.` invece di "on this topic: " vuoto.
- Riprova resta com'è (CR-016): su una chat nuova il messaggio porta comunque il contesto che l'app prepara.
- Test: `tests/server/packages.test.ts` (CR-091), `tests/unit/agentChatExecutor.test.ts`.

---

## CR-105 — Un modello scelto chiude il menu; l'effort lo lascia aperto

**Stato:** ✅ rilasciata il 30/12/2026 (0.119.0) · Issue #133
**Origine:** nel menu dei modelli con l'effort un clic su un modello lasciava il menu aperto (CR-065, `closeOnSelect`
solo senza effort): chi sceglie un modello doveva chiuderlo a mano.

- `ModelEffortPicker`: un modello scelto chiude il menu, come una select; un effort in fondo al menu lo lascia aperto;
  con `multiple` resta aperto per il modello successivo.
- La riga di un gruppo senza modelli (`unavailable`) non si sceglie: `onSelect` rifiuta e il menu resta aperto.
- Test: `tests/unit/modelEffortPicker.test.tsx`.

---

## CR-104 — I modelli in ordine di nome nel menu; la lettura fresca com'è, errori del Cloud compresi

**Stato:** ✅ rilasciata il 30/12/2026 (0.118.1; la 0.118.0 non è stata pubblicata) · Issue #130
**Origine:** dopo CR-103 il menu sembrava fermo su OpenCode: i modelli nuovi c'erano, ma Zen li elenca in fondo
(Opus 5.6 alla posizione 116 di 119) e il menu seguiva l'ordine del provider. La verifica ha trovato due difetti di
CR-103: dopo una lettura fresca il menu rileggeva la copia del browser (una lettura fallita mostrava la lista vecchia),
ed entro il minuto il limite del framework restituiva la copia.

- `chatModelGroups`: i modelli di ogni gruppo per nome, in ordine naturale (`Intl.Collator` numeric).
- `freshenCatalog` passa il catalogo letto; `useAIModelCatalog` lo usa così com'è (modelli, oppure nessun modello e
  l'errore). Entro il minuto riusa l'ultima lettura fresca di ogni provider, mai la copia.
- `noteCatalog` / `useCatalogUnavailable`: un provider del Cloud non letto (framework CR-176 `modelsError`) è la riga
  "Modelli non letti dal provider" nel suo gruppo, come gli abbonamenti del runner (CR-102). Il selettore resta
  visibile anche con sole righe d'errore.
- `@llmnative/react` ^3.38.0 (framework CR-178). Test: `tests/unit/freshCatalog.test.tsx`.

---

## CR-103 — I modelli letti freschi dal provider quando si apre il menu

**Stato:** ✅ rilasciata il 30/12/2026 (0.117.0) · Issue #128
**Origine:** il runner tiene i modelli dei provider per 6 ore e il catalogo del browser per 24: un modello nuovo
arrivava tardi nel menu. L'elenco aggiornato serve solo quando la persona apre il menu per scegliere.

- `ModelEffortPicker.onOpen`: il menu si è aperto. `ChatModelPicker` chiama `harness.freshen()` e `freshenCatalog`
  (i provider del Cloud ammessi dalle impostazioni, `getAIModelCatalog(registry, { fresh: true })` di CR-177).
- `AgenticoHarness.freshen?()`: `BackendHarness` rilegge il runner con `refresh({ fresh: true })` →
  `GET /v1/models?fresh=1` (runner 2.30) al più una volta al minuto (`HARNESS_FRESH_MS`), e offre i modelli e le righe
  d'errore (CR-102) che legge. Intanto il menu mostra quelli che ha.
- `onCatalogFreshened`: `useAIModelCatalog` rilegge il catalogo dopo una lettura fresca, anche fallita (la riga
  d'errore di CR-176).
- Gli altri usi (nomi nelle schede, default, progetti) restano sulla lettura normale.
- `@llmnative/runner` ^2.30.0, `@llmnative/react` ^3.37.0. Test: `tests/unit/freshModels.test.tsx`.

---

## CR-102 — Un abbonamento i cui modelli non si leggono dal provider lo dice nel menu

**Stato:** ✅ rilasciata il 30/12/2026 (0.116.0) · Issue #125
**Origine:** runner 2.29 (#53) legge i modelli degli abbonamenti dal provider, senza liste né riserve; se l'elenco non
si legge `GET /v1/models` dice `error: models-unavailable` e il gruppo del provider spariva dal menu senza un perché.

- `unavailableModels` (runner harness): gli abbonamenti della persona (suoi o del tenant) con quell'errore;
  `AgenticoHarness.unavailable()` li espone, `createRunnerHarness` li rilegge a ogni `refresh`.
- `ChatModelPicker`: nel gruppo del provider la riga "Modelli non letti dal provider" con il badge "Errore"
  (`chatModelGroups(options, priceMissing, unavailable, badge)`); `ModelEffortModel.unavailable`: riga attenuata, mai scelta.
- Nessun modello al suo posto. Limite: se nessun abbonamento ha modelli l'harness non c'è (come prima) e il menu mostra
  solo il catalogo.
- `@llmnative/runner` ^2.29.0. Test: `tests/unit/modelsUnavailable.test.tsx`.

---

## CR-101 — Il modello usato davvero nella scheda tecnica di un turno

**Stato:** ✅ rilasciata il 30/12/2026 (0.115.0) · Issue #123
**Origine:** dopo CR-100 la scheda tecnica di un turno (il popup sul nome dell'agente) mostrava ancora l'alias scelto
(`opus`); l'alias si sposta (era 5.5, ora 5.6) e la scheda deve dire quale versione ha risposto in quel turno.

- Runner 2.28 (#51): `resolvedModel` nel risultato di un turno e di un lancio, per un alias di Claude Code.
- Agentico lo tiene: `AgentRunOutcome.resolvedModel` (turni delle chat: `runnerHarness`, `agentChatExecutor`),
  `AgentRunUsage.resolvedModel` (lanci sul runner, `packages.ts`), `ObjectRun.resolvedModel`, il risultato di un
  sotto agente di un pacchetto.
- La scheda mostra il nome di models.dev ("Claude Opus 5.6") con l'alias piccolo accanto (`modelValue`); senza nome,
  l'id con l'alias; un turno di prima, senza `resolvedModel`, resta con l'alias: mai una versione indovinata.
- `@llmnative/runner` ^2.28.0. Test: `tests/unit/turnSheetModel.test.tsx`.

---

## CR-100 — Nomi e versioni dei modelli in Progetti → modelli

**Stato:** ✅ rilasciata il 30/12/2026 (0.114.0; 0.114.1: il default di un agente col nome del modello) · Issue #118 · PR #119
**Origine:** dopo la verifica di CR-098 e CR-099 (29/12/2026) il composer mostra nomi e versioni, Progetti → modelli
ancora alias e id.

- Modelli del runner: `runnerModelLabel` (estratto da `harnessModels`) con i nomi di `runnerModelNames`; anche
  l'etichetta del default del runner.
- Modelli del Cloud: `withModelsDevNames` sui modelli dello store, `cloudModelOption` (nome e id come `detail`); il
  menu degli agenti tiene il `detail`.
- I valori salvati non cambiano. Fuori: i gruppi del Cloud nelle impostazioni delle connessioni.
- Test: `tests/unit/projectModelNames.test.ts`.

---

## CR-099 — La versione dei modelli del runner nel composer

**Stato:** ✅ rilasciata il 29/12/2026 (0.113.0), verificata in Playbook lo stesso giorno · Issue #116 · PR #117
**Origine:** nel composer i modelli di Claude Code in abbonamento erano `haiku`, `sonnet`, `opus`, senza versione. Il
runner 2.27.0 (#45) dice in `GET /v1/models` a quale id corrisponde ogni alias (`resolved`); il framework 3.35.0
(CR-175) dà il nome di models.dev di un id.

- `harnessModels(models, texts, names)`: un alias con versione nota ha come etichetta il nome della versione e l'alias
  come `detail`; senza nome, l'alias con la versione come `detail`; senza versione, come prima.
- `runnerModelNames(models)`: i nomi delle versioni con `withModelsDevNames`, al refresh dei modelli del runner; se
  models.dev non risponde, nessun nome.
- `AgentExecutorModel.detail`, passato al composer e al menu di una chat nuova (`AgenticoChats`, l'etichetta non è più
  ricavata dal valore).
- Il valore salvato resta l'alias. `@llmnative/runner` ^2.27.0.
- Fuori: Progetti → modelli (`AgenticoProjects`).
- Test: `tests/unit/runnerModelVersions.test.ts`.

---

## CR-098 — I modelli col nome di models.dev nel composer

**Stato:** ✅ rilasciata il 29/12/2026 (0.112.0), verificata in Playbook lo stesso giorno · Issue #114 · PR #115
**Origine:** il menu dei modelli del composer mostrava l'id tecnico (`claude-opus-5-5`); con il framework 3.35.0
(CR-175) ogni modello ha il nome di models.dev, uguale su ogni provider ("Claude Opus 5.5").

- Il composer (`flattenModelOptions`) e il menu di una chat nuova (`AgenticoChats`) usano `describeAIModel`: il nome
  come etichetta, l'id come `detail`. Un modello senza nome mostra l'id come prima.
- `ModelEffortModel.detail`: in piccolo accanto al nome nella riga, e cercato; `chatModelGroups` lo passa.
- Il valore salvato non cambia (`provider/model`). `@llmnative/react` ^3.35.0.
- Fuori: i modelli del runner (`haiku`/`sonnet`/`opus`), che avranno nome e versione con runner#45; i gruppi del
  Cloud nelle impostazioni (`cloudModelGroups`).
- Test: `tests/unit/chatModelPicker.test.tsx` (CR-098).

---

## CR-097 — La chat continua quando la persona sceglie un altro agente con "/"

**Stato:** ✅ rilasciata il 28/12/2026 (0.111.0) · Issue #111 · PR #112
**Origine:** Playbook #96 passo 5, prova reale del 28/12/2026: la persona parla con Agentico, sceglie Anna con "/" e la
conversazione sparisce; Anna non sa cosa si è detto. Decisione dello stesso giorno: la chat continua e il nuovo agente
riceve il contesto; sotto, ogni agente tiene la sua sessione (non una chat unica condivisa).

- Un agente con `slashStart` scelto in una chat dove la persona ha scritto: `startSubagent` riceve `precedingActivity`
  (i messaggi di prima, ogni risposta col suo autore: `joinedActivity`) e `note` (`prompts.agentJoined`, con
  `{agents}` = `joinedAgents` e `{transcript}`). I messaggi restano sopra e si salvano con la chat nuova; la nota va al
  modello col primo messaggio (`run(params, { note })`), la persona vede solo ciò che ha scritto.
- Una chat nuova senza messaggi parte come prima, senza nota.
- `NewChatStart.slashLabel` e `slashGroup`: nome e titolo della riga in "/" mentre `slashStart` risponde (l'orchestratore
  del progetto aperto in Playbook, `Jonny (orchestrator)` sotto il suo workflow).
- Test: `tests/unit/slashStart.test.tsx` (CR-097), `tests/unit/speakerAlways.test.tsx`.

---

## CR-096 — Chi parla, sempre: icona, nome (tipo) e scheda del turno su ogni risposta

**Stato:** ✅ rilasciata il 28/12/2026 (0.111.0) · Issue #110 · PR #112
**Origine:** Playbook #96 passo 5: un agente del workflow senza `speaker` rispondeva senza nome, senza scheda del
turno e senza la barra sopra il composer. Decisione del 28/12/2026: la chat di Agentico è multi-agente e
multi-persona, ogni risposta dice sempre chi l'ha scritta; nessuna impostazione la nasconde.

- `speakerOf(manifest, params)`: `speaker`, altrimenti `author`, altrimenti `{ name: label }`. La usano la chat di un
  subagente (e quindi la sua barra, che resta dopo il primo messaggio) e le sessioni precedenti.
- L'orchestratore si firma sempre "Agentico", anche in una chat nuova: le sue risposte hanno icona, nome e scheda.
- L'intestazione di una risposta mostra `name (role)` come la barra (`authorLabel`); il nome apre la scheda (CR-068).
- Con un agente che parla sempre, anche i messaggi delle persone mostrano icona e nome (default di `showAuthors`).
- Test: `tests/unit/speakerAlways.test.tsx`.

---

## CR-095 — Gli strumenti del runner 2.24 e la configurazione dei progetti

**Stato:** ✅ rilasciata il 24/12/2026 (0.110.0) · Issue #108 · PR #109 · dipende da runner #36 (2.24.0)
**Origine:** gli strumenti dell'orchestratore di Playbook sul runner (#96, passo 4; decisione del 23/12/2026: prima
questa CR, poi Playbook).

- `ToolPackage`: `approval`, `connections`, `github`, `project`, `display`, controllati come il runner (stessi
  messaggi) e scritti nel manifest.
- Un runner prima della 2.24 li ignorerebbe e farebbe girare il tool senza approvazione o senza token: Agentico ne
  legge la versione (`platform.status()`) e non lo installa (`refused` nella sync, `409 refused` dalla scheda).
- `packages(app).projects` (`get`, `set`, `remove`): la configurazione di un progetto sul runner del background
  dell'organizzazione, con la chiave del suo tenant (`packages:tenant`). Nel testo della issue era la chiave di
  piattaforma con `X-Runner-Tenant`: la chiave del tenant è quella che il runner chiede per questa route e non
  può toccare un altro tenant.
- Controllata prima del runner: nessun campo con nome da segreto a qualunque profondità (anche `secretName`: il
  nome del secret del deploy va in un campo come `variable`), `repository` `owner/name`, 64 KB.
- Una copia in `agentico_project_configs`, riscritta sul runner nuovo quando l'organizzazione si sposta (`moved`).
- Nei log solo il nome del progetto.
- Test: `tests/server/packages.test.ts` (CR-095).

---

## CR-094 — Le approvazioni della persona nelle chat d'agente

**Stato:** ✅ rilasciata il 23/12/2026 (0.109.0) · Issue #106 · PR #107 · dipende da runner #36 (2.24.0)
**Origine:** gli strumenti di un progetto (#96, passo 4) scrivono dalle chat d'agente (aprire un'issue, scrivere un
file del repository): con l'approvazione della persona, come le approvazioni della chat (CR-008).

- Il runner manda `approval`: Agentico la chiede con la domanda delle approvazioni (Approva / Rifiuta e un motivo a
  parole proprie), con le parole dell'app (`agentChat.describeApproval`), senza le quali il tool e il suo ingresso.
  Il turno va avanti mentre aspetta.
- La risposta va a `POST …/agent-chats/:id/approvals/:call`: `authorize` con l'azione `approve` (decisione 2 della
  issue: un'azione a parte), chi decide dalla sessione, mai dal corpo; un runner prima della 2.24 risponde
  `404 no-approval`.
- `approval-decided` chiude la domanda (decisa qui, in un altro browser o scaduta) con un passo che dice come è
  finita. Una risposta data a turno finito non manda nulla.
- Ogni messaggio porta chi l'ha scritto (`by`, dalla sessione): il tool sa chi l'ha chiesto e chi l'ha approvato.
- `tool-result` di un tool `display: "card"` è una card dell'app (`agentChat.cardOf`, decisione 3: nel manifest del
  subagente).
- `onTurn` riceve `approvals` (mai l'ingresso) e `toolResults`; il log del turno le conta.
- Test: `tests/server/packages.test.ts` (CR-094), `tests/unit/agentChatExecutor.test.ts` (CR-094).

---

## CR-093 — Le risorse dell'app sul runner per identità, non per app

**Stato:** ✅ rilasciata il 23/12/2026 (0.108.0) · Issue #103 · PR #104 · dipende da runner #33 (2.23.0)
**Origine:** il contratto degli agenti di Playbook (#96, §9): ogni agente è un nucleo portabile, le sue risorse sul
runner stanno nella cartella della sua identità, senza l'app nel percorso.

- `group` sul pacchetto: sul runner è `<gruppo>/<nome>` (senza, `<app>/<nome>`); resta dell'app (`own`, attivo per
  default). I suoi agenti nominano i tools `<nome>` dello stesso gruppo o `<gruppo>/<nome>`.
- Più app installano la stessa identità: `installedBy` nelle viste e nella scheda del runner ("Installato da").
  Un'app toglie solo sé stessa (sync, disinstalla, scollega).
- Una versione più nuova installata da un'altra app resta: `newer` nel report della sync, non "da aggiornare",
  l'installazione dalla scheda è `refused` (decisione 2 della issue: rifiutata, 409 `newer-installed`).
- `formerly`: scelte, pacchetti tenuti fuori e agent chat dell'app seguono il nome nuovo, una volta.
- Il pacchetto di un'organizzazione nel suo tenant (runner 2.23, chiave di piattaforma + `X-Runner-Tenant`); su un
  runner più vecchio resta comune con `tenant`, come CR-078.
- Limiti: due organizzazioni non possono ancora avere copie con la stessa identità; le chat d'agente sul runner già
  aperte con il nome di prima lo tengono.
- 0.108.1 (PR #105): una chat d'agente parte anche con l'identità `<gruppo>/<nome>` (prima `invalid agent`); nella
  tabella dei Subagenti un subagente con `package: '<gruppo>/<nome>'` è una riga col suo pacchetto.
- Test: `tests/server/packages.test.ts` (CR-093), `tests/unit/packagesSection.test.tsx` (CR-093).

---

## CR-092 — Il turno di una agent chat non si ferma se il browser si scollega

**Stato:** ✅ rilasciata il 23/12/2026 (0.107.1) · Issue #101 · PR #102
**Origine:** la prova dei kit di Playbook su un runner vero (Playbook #96): ricaricando la pagina l'agente si fermava a
metà turno, perché la route passava al runner il segnale della richiesta del browser e il runner, vista la connessione
chiusa, fermava l'agente.

- Il turno gira con un segnale del server: chi se ne va smette solo di seguirlo; `onTurn` riceve il turno completo.
- Lo stop è esplicito (`POST …/stop`, chiamato dall'executor quando la persona ferma il turno): il turno arriva a
  `onTurn` con `stopped: true`. Un turno alla volta per chat: un altro messaggio intanto è `409 busy`.
- `GET …/:id` (`{ busy }`) e `GET …/:id/events` (gli eventi del turno in corso, poi i prossimi fino alla fine), con
  `authorize` in lettura; il pannello riaperto segue il turno in corso (`AgentExecutor.busy`/`follow`, in
  `useAgent.resume`).
- Test: `tests/server/packages.test.ts` (CR-092), `tests/unit/agentChatExecutor.test.ts`, `tests/unit/followTurn.test.tsx`.

---

## CR-091 — Le agent chat di un pacchetto come chat standard di Agentico

**Stato:** ✅ rilasciata il 23/12/2026 (0.107.0) · Issue #99 · PR #100
**Origine:** Playbook #96 (il contratto degli agenti, §4 e §6): i kit di progettazione conversavano passando dal server
di Playbook, che inoltrava ogni turno.

- `SubagentManifest.agentChat: { package }`: il subagente risponde sulla agent chat del pacchetto; l'esecutore è di
  Agentico (`createAgentChatExecutor`, `useSubagentDefinition` nel pannello), con i modelli del runner, gli allegati,
  lo streaming degli eventi, le domande con le risposte al messaggio dopo, la ripresa dopo un reload (`start` al primo
  messaggio di ogni browser).
- Il server: le route `agents/-/agent-chats/:id` (`messages` in NDJSON, `stop`, `files`, `DELETE`) e gli hook
  `agents.agentChats`: `authorize` obbligatorio, `prepare` (repository, token, variabili, contesto del primo messaggio:
  restano sul server, `again` alla ripresa), `onTurn` (ogni turno finito, per chi tiene la conversazione).
- Il primo messaggio di una chat nuova: la skill del pacchetto (il suo comando) sul tema, poi il contesto dell'app, poi
  i file dati (`agentChatFirstMessage`).
- Test: `tests/server/packages.test.ts` (CR-091), `tests/unit/agentChatExecutor.test.ts`, `tests/unit/slashStart.test.tsx`.

---

## CR-090 — La tabella dei Subagenti per workflow, con il suo orchestratore in testa

**Stato:** ✅ rilasciata il 23/12/2026 (0.106.0) · Issue #97 · PR #98
**Origine:** Playbook #96 (il contratto degli agenti): Matt, BMAD e Galileo comparivano due volte, la colonna "Dove"
non si capiva, l'orchestratore del workflow non si riconosceva.

- `AppWorkflow.orchestrator?: { id, label }`: il sub agente che guida il workflow (in Playbook: Jonny per Software
  delivery), prima riga del gruppo del workflow col nome che gli dà il workflow e il badge "Orchestratore".
- `SubagentManifest.package?`: il pacchetto del runner che fa il suo lavoro; sub agente e pacchetto sono una riga.
- `SubagentManifest.group?`: il gruppo fuori dai workflow (es. `Designers`); i gruppi dell'app nell'ordine in cui
  compaiono, poi le altre app.
- La colonna "Dove" diventa "Uso": Chat, In background, entrambi, Chat · dalla sua pagina, Spento, Non offerto. Le
  regole che lo offrono restano nella sua scheda.
- Test: `tests/unit/packagesSection.test.tsx` (CR-090), `tests/unit/routingSettings.test.tsx`.

---

## CR-087 — Il nome della memoria nei Progetti come nella scheda Memoria: solo il namespace

**Stato:** ✅ rilasciata il 22/12/2026 (0.105.0) · Issue #89 · PR #96
**Origine:** Playbook #88: il progetto mostrava `sherpalab-vps-llmnative · sherpalab:testt`, la scheda Memoria `sherpalab`.

- Un server di memoria si nomina come nella scheda Memoria: il nome breve del suo indirizzo (`nameOfHost(apiUrl)`), mai
  `memory.name`. Nei Progetti: le intestazioni della tendina della memoria di lavoro e della sola lettura.
- Come valore solo il namespace: il valore scelto (`selectedLabel`, framework CR-173, 3.34.0), le memorie in sola
  lettura, la colonna Memoria della tabella dei progetti. Il nome breve del server si aggiunge solo quando lo stesso
  namespace è su due memorie: `shared:docs (acme)`.
- Un helper unico, `src/presentation/memoryLabel.ts` (`memoryServerName`, `memoryPlaceLabel`).
- Test: `tests/unit/projectMemoryLabel.test.tsx`.

---

## CR-089 — Il modello scelto resta con la chat; "Skip" accanto a Next nelle domande

**Stato:** ✅ rilasciata il 22/12/2026 (0.104.0, correzioni 0.104.1 e 0.104.2) · Issue #92 · PR #93, #94, #95
**Origine:** Playbook #93: nelle sessioni il modello cambiato nella select tornava quello del progetto alla riapertura
della chat; il link per uscire dalle domande andava accanto a Next.

- Il modello scelto in una chat (`setSelectedModel`) è della chat: `snapshot().model`, salvato come `reasoning`
  (`EntityChatSnapshot.model`) da tutti i runner. Alla ripresa viene prima del progetto, se è ancora offerto
  (`offerRemoteModels(params, seed.model)`; un modello del catalogo con `setSelectedModel`); se non lo è, vale il solito
  ordine. Senza una scelta della persona la chat non salva un modello.
- "Skip" / "Salta" / "Überspringen" nelle domande ancorate, a sinistra di Next, con `footerActions` di `ChatQuestions`
  (framework CR-172, 3.33.0); sostituisce il link sotto le domande della CR-088. Esc resta.
- `@llmnative/react` ^3.33.0.
- 0.104.1: una chat riaperta prima che arrivino i modelli del runner tiene il suo modello al loro arrivo; la chat si
  salva appena cambiano modello o effort.
- 0.104.2: una chat nuova parte sul modello scelto nel composer che l'ha avviata, non su quello del progetto; una chat
  riaperta mentre il runner risponde offre i suoi modelli e tiene il suo modello.

---

## CR-088 — Uscire dalle domande: rispondere a parole proprie dal campo di testo

**Stato:** ✅ rilasciata il 22/12/2026 (0.103.0) · Issue #90 · PR #91
**Origine:** Playbook #86: nelle sessioni di progettazione BMAD apre tre o quattro domande di fila e la persona vuole rispondere a parole sue, o chiedere altro prima.

- Sotto le domande ancorate un link "Scrivi a parole tue" (anche Esc dalle domande) toglie l'ancoraggio e rimette il campo di
  testo con il fuoco. Le domande restano nel messaggio dell'agente e si rispondono ancora con un clic finché sono aperte.
- Sopra il campo di testo, finché le domande sono aperte e non c'è testo, "Torna alle domande" le ancora di nuovo.
- Un messaggio inviato con domande aperte (`useAgent.sendMessage`): il turno che aspetta quelle risposte si ferma come con
  Stop, le domande si chiudono (`AgentQuestionsPart.skipped`: si vedono, non si rispondono più) e il messaggio parte come il
  successivo della chat. Per gli agenti di Agentico porta davanti la nota per il modello (`skippedQuestionsNote`); per un
  subagent remoto va com'è. Il campo di testo invia anche mentre il turno aspetta le risposte.
- `ChatQuestions` del framework resta com'è: l'uscita la decide il pannello.

---

## CR-086 — Agenti avviati dalla chat con i parametri dell'app

**Stato:** ✅ rilasciata il 22/12/2026 (0.102.0) · Issue #87 · PR #88
**Origine:** Playbook #86: gli agenti di design (un agente per kit) come agenti della chat, dal menu `/` e dalla finestra dei kit.

- `SubagentManifest.slashStart?: () => NewChatStart | null` (la forma di `newChat`, con `project?` in più): l'agente è nel
  menu `/` sotto il suo `slashGroup` finché risponde, anche se `onlyWhenAnchored`; scelto, è la fascia del campo di testo e il
  primo messaggio lo avvia con `startSubagent` (parametri di `start`, allegati, modello, effort), mai tramite l'orchestratore.
  `slashStartOf(id)` esportato; `newChatChanged()` ricostruisce il menu.
- Nella chat di un subagent `/` offre solo questi agenti (`useSlashSubagents(_, { onlyStarts: true })`); scelto uno, il
  messaggio successivo lo avvia in una chat nuova (quella di prima resta nella cronologia). Scostamento dalla issue: la
  scelta mostra la fascia nella chat aperta e la chat nuova parte al primo messaggio, non alla scelta.
- `useAgentico().openNewChat(id)`: chiude la chat aperta e apre il pannello su una chat nuova con l'agente scelto, senza turni.
- Con un agente `executor.modelChoice` scelto, il selettore offre i modelli del runner con modello ed effort del progetto per
  l'agente (`resolveFor(project, id)`, `project` di `NewChatStart` o `modelProject` dei parametri di `start('')`, letto una
  volta per agente); il primo turno li riceve. Gli allegati: per un esecutore remoto solo con `executor.attachments`.

---

## CR-085 — Gli agenti remoti con il modello e l'effort della chat

**Stato:** ✅ rilasciata il 22/12/2026 (0.101.0) · Issue #85 · PR #86
**Origine:** Playbook #86: le sessioni di progettazione come agenti della chat, con modello ed effort del progetto.

- `executor.modelChoice: true`: un agente remoto (la sessione resta dell'app) offre i modelli del runner delle chat,
  con il modello e l'effort che il progetto ha scelto per l'agente come default, come un agente sul runner. Agentico
  costruisce accanto l'esecutore del runner solo per la scelta (`models`, `defaultModel`, `projectModel`, `prepare`);
  ogni turno resta all'esecutore dell'app.
- `AgentExecutorTurn.reasoning`: l'effort scelto nella chat, altrimenti quello del progetto (`projectReasoning`). Il
  selettore della chat mostrava già l'effort: ora arriva anche agli esecutori remoti.
- Gli agenti nelle scelte del progetto: le righe di Agentico → Progetti nascono dai subagent registrati dall'app, quindi
  un agente di design registrato da Playbook vi compare senza modifiche ad Agentico.

---

## CR-084 — I kit di Playbook come agenti delle sessioni: skill di più file e chat d'agente dal server

**Stato:** ✅ rilasciata il 22/12/2026 (0.100.0) · Issue #83 · PR #84
**Origine:** Playbook #74, secondo tempo: una sessione di progettazione diventa una chat d'agente del runner (2.20).

- Skill come cartelle di file (`SKILL.md` obbligatorio, script, template, binari) e `skillsFiles` per i file accanto
  alle skill (licenza, fonte). Percorsi controllati come li prende il runner; 2000 file e 20 MB al massimo.
- `session: true`: nel manifest diventa `chat: false` (runner 2.21.1 apre in una chat d'agente anche un agente
  `chat: false`), quindi nessuna chat di Agentico né workflow lo offre; nella pagina Agenti "Solo nelle sessioni dell'app".
- `server.packages(app).agentChats`: sul runner del lavoro in background dell'organizzazione, con la sua chiave e senza
  persona; il pacchetto installato lì se manca (`no-package`), gli interruttori ridati una volta (`not-active`).
  Nessuna route per il browser: chi vede una chat lo decide l'app.
- Una chat resta sul suo runner (`agentico_agent_chats`): cambiato il runner, `agents.onAgentChatsMoved` dice all'app
  quelle rimaste su quello di prima, che le chiude lì (con la PR se c'è lavoro).
- Il `context` di lancio non è mandato: le chat d'agente del runner lo ignorano.

---

## CR-083 — Gli avvisi del riquadro GitHub issues: la migrazione fatta in una riga, gli eventi visti

**Stato:** ✅ rilasciata il 21/12/2026 (0.99.0) · Issue #81 · PR #82
**Origine:** a migrazione finita per tutte le organizzazioni (Playbook #59) il riquadro resta pieno di avvisi che non chiedono più niente.

- I conteggi visti stanno nel record delle migrazioni dell'organizzazione (`agentico_github_issues_moves`, campo
  `seen`), uguali per tutti quelli che vedono la scheda. La pagina mostra solo gli eventi oltre quelli visti; un
  conteggio minore di quello visto è il runner che riparte da zero, e vale tutto come nuovo.
- La riga unica della migrazione è solo della pagina: una migrazione `done` che non è girata o finita in questa
  apertura del pannello. Nessun dato nuovo sul server.
- L'avviso del contratto (CR-079) resta com'è: ha una cosa da fare e sparisce da solo.

---

## CR-082 — Un link alla scheda di un workflow, un solo Salva nella scheda del runner, le icone del webhook

**Stato:** ✅ rilasciata il 21/12/2026 (0.98.0) · Issue #79 · PR #80
**Origine:** prove di Playbook #59: il tab Impostazioni del workflow nello studio porta al punto dove si accende.

- `#agentico/workflows/<id>`: il modale passa il target ad `AgenticoWorkflowsSettings` (`openWorkflow`), che apre
  la scheda appena i workflow sono letti; un id che non c'è apre solo il tab e il target è dimenticato.
- Scheda del runner: `AgenticoRunnerWorkers` non salva più, dice i suoi campi (`onChange`: cambiati, validi, la
  patch) e il Save della scheda li manda per primi, sull'indirizzo di adesso. "Torna all'ambiente" svuota i campi.
- L'errore sotto il campo sta nel `feedback`: il `validator` del framework si vede solo al submit di un `Form`, e
  questi campi li salva la scheda. Una validazione dal vivo dei campi sarebbe una CR del framework.
- Copy e New address: icone sulla riga dell'indirizzo, `ariaLabel` e `title` col testo.

---

## CR-081 — Una riga dell'activity chiusa che resta in coda

**Stato:** ✅ rilasciata il 21/12/2026 (0.97.2) · Issue #77 · PR #78
**Origine:** prove di Playbook #59: `AgenticoWorkers` mostrava "architect testt #50" in coda a turno finito.

- Causa (log dello studio su Windows): `agent activity not updated … EPERM: operation not permitted, rename
  records.json.tmp -> records.json`. La riga non era scritta, il record della run sì (`ok`, `settled`): alla
  lettura dopo lo stato era lo stesso e `settle` non riscriveva la riga. Le ipotesi dell'issue (letture sovrapposte,
  una riga rifatta da zero) non erano la causa; la lettura una alla volta resta come protezione.
- `fileStores`: la rinomina riprova fino a 8 volte (15 ms × tentativo) su `EPERM`, `EACCES`, `EBUSY`.
- `PackageLaunch.rowPending`: la riga non scritta resta da scrivere; `settle` la riscrive anche a stato uguale.
- `repairRows` a ogni lettura del runner: una volta dall'avvio segna le righe `queued`/`running` di run chiuse;
  poi scrive le segnate (al più 20 per lettura) da `getRun`, o con lo stato tenuto da Agentico se il runner risponde
  404; una riga che non c'è più è dimenticata.
- `activity.update` non riporta in coda una riga con un esito (`ok`, `below-threshold`, `error`, `cancelled`).
- `resync` una lettura alla volta per organizzazione: chi chiede intanto aspetta quella.
- Il punto 5 dell'issue (lo stream che scarta i turni con la run chiusa) non serve: le righe si correggono e lo
  stream riceve la riga corretta come ogni altra.

---

## CR-080 — I worker di un'organizzazione in tempo reale

**Stato:** ✅ rilasciata il 21/12/2026 (0.97.0) · Issue #74 · PR #75
**Origine:** prove di Playbook #59: la pagina Activity di Playbook leggeva ogni 10 s il workflow del motore di prima.

- `GET agents/-/workers/stream` (SSE, sotto la sessione come gli altri stream, non `/<namespace>/workers/events`
  dell'issue): evento `state` con i runner dell'organizzazione (`slots` = `maxRuns` del runner) e i turni in corso
  delle ultime 6 ore, poi un evento `turn` per ogni riga del log scritta. Solo le righe che chi guarda vede in
  Activity (`activity.sees`): mai i turni di un'altra organizzazione dello stesso runner.
- Mentre uno stream è aperto il server rilegge il runner ogni 3 s (`liveResync` di CR-068, una lettura per
  organizzazione); nessuna lettura senza stream.
- Una riconnessione riparte dallo stato (niente `Last-Event-ID`: lo stato è piccolo e dice già tutto).
- Un turno in attesa di approvazione non occupa un worker (l'agente ha finito): esce dai box.
- `useAgenticoWorkers` apre lo stream solo con il componente montato e la pagina visibile; `<AgenticoWorkers>`
  con `objectLabel`, `objectHref`, `onSelect`, `onChange`. Titolo del workflow e dell'oggetto: li dà l'app.
- Il ruolo arriva quando il pacchetto del workflow dice la scelta dell'agente (`origin.choice`, runner 2.16+);
  senza, il box mostra il nome dell'agente. Nessuna CR del runner.

---

## CR-079 — Ritocchi dalle prove su un runner vero

**Stato:** ✅ rilasciata il 19/12/2026 (0.96.0) · Issue #72 · PR #73
**Piano:** Playbook #33, step 12 (prove di sherpadvisorylab/llmnative-playbook#50 sul runner dell'organizzazione di prova)

Scope e criteri di accettazione nell'issue #72: "Installed on" dopo il passaggio, regole di processo nella scheda,
`outdated` fuori dalla scheda, accensione in un clic con l'avviso prima, "Installed on" dei sotto agenti, avvisi del
contratto, disinstallazione bloccata e con nomi, sincronizzazione documentata.

- Accensione: la scheda calcola cosa porta l'accensione con la stessa regola del server (`switchOnEffects`) e la dice
  sotto l'interruttore; Save manda `confirm: true` solo con l'avviso a vista. Una conferma non prevista resta il
  riquadro di prima ("Confirm and switch on"). Lo spegnimento che spegne altri workflow chiede ancora.
- Contratto: `GitHubIssuesState.repositoriesToUpdate` dall'ultimo giro del runner (`githubIssues.contract` dei workflow
  dell'organizzazione): nessun dato nuovo dal runner.
- Disinstallazione: `RunnerPackageItem.blocked` calcolato con le stesse regole del rifiuto; i pacchetti di
  organizzazioni che chi guarda non vede sono solo contati.
- Sincronizzazione: nessun "Sincronizza ora"; un'app che cambia un workflow mentre gira chiama
  `server.packages(app).syncAll()` (scritto in `llms.txt`).
- Verifiche: typecheck, 510 test in 78 file, build, `npm pack --dry-run`; Playbook contro la build locale: typecheck e
  818 test in 105 file.

---

## CR-078 — Il workflow su issue di GitHub in Agentico: pacchetti per organizzazione, interruttore, connessioni, migrazione

**Stato:** ✅ rilasciata il 18/12/2026 (0.95.0) · Issue #70 · PR #71
**Piano:** Playbook #33, step 12 (documento sherpadvisorylab/llmnative-playbook#50; runner 2.19, sherpadvisorylab/llmnative-runner#14)

- Pacchetti di un'organizzazione (`agents.workflows.packages`, tipo `github-issues`): con `tenant`, solo sul runner del
  suo lavoro in background, visibili solo a lei. Se l'app non riesce a dirli, quelli sul runner restano.
- `AppWorkflow.package`: l'interruttore è il pacchetto, niente `offField`. L'agente del runner non si installa né si accende.
- Connessioni `github` e `memory` scritte dal server dell'app (`setConnection`), mai nei log; `GET packages/github-issues`
  per l'admin con i campi dati, l'indirizzo della GitHub App, gli eventi non presi; "Nuovo indirizzo" seguito dall'app.
- Migrazione `POST packages/github-issues/migrate` in sei passi, mostrati nella pagina Workflows; si ferma al primo che
  fallisce; rifiuta un motore che fa girare anche workflow senza pacchetto (`engine-runs-others`).
- Scelta: il pannello sta nella pagina Workflows dell'organizzazione, non nella scheda del runner. Non ancora provata su
  un runner vero.

---

## CR-077 — Regole del workflow dal workflow, in sola lettura in Agentico, "Aggiorna" dalla scheda

**Stato:** ✅ rilasciata il 18/12/2026 (0.94.0) · Issue #68
**Piano:** Playbook #33, step 11 (la parte di Playbook è sherpadvisorylab/llmnative-playbook#48)

- Regole e orari di un workflow sono quelli del pacchetto, uguali su ogni runner: la scheda li mostra in sola lettura,
  l'organizzazione sceglie solo il fuso. `PUT …/rules` e un orario in `…/schedules` rispondono 409
  `rules-of-the-package`; `null` rimette quelli del pacchetto.
- Quelli che un'organizzazione aveva cambiato tornano al pacchetto quando i suoi pacchetti sono ridati al runner
  (un interruttore, una sincronizzazione).
- `PackageView.latest`: la versione che l'app ha di un suo pacchetto quando il runner ne ha un'altra; la scheda lo dice e
  "Aggiorna" la installa sui runner che la persona amministra.
- Le regole di processo (quante modifiche aperte per repository, quanti turni falliti prima di una persona) sono del
  workflow e le decide lo studio che lo genera (Playbook #48).

---

## CR-076 — Workflow con identità e interruttore, una tabella e una scheda per i sotto agenti, tool leggibili

**Stato:** ✅ rilasciata il 17/12/2026 (0.93.0) · Issue #66

- L'app dichiara i workflow che un suo pacchetto (il motore) fa girare: `agents.workflows: { list, offField }`. Ognuno è una
  riga della pagina Workflows con agenti, progetti, esecuzioni, "Controlla ora" e il suo interruttore.
- Le scelte sono dell'organizzazione (`agentico_workflow_switches`, vuoto = tutti accesi). Il motore riceve quelli spenti
  come JSON nel campo `offField` e li salta; primo acceso → motore acceso, ultimo spento → motore spento.
- Sotto agenti in una tabella raggruppata e una scheda con le stesse sezioni per tutti; tool in una tabella sola, con
  `ToolPackage.label`, aperti dalla scheda di un agente.
- Fuori: regole tecniche in sola lettura (step 11), motore nel runner (step 12), cambio del runner del background in un passo.

---

## CR-075 — Il runner come contenitore: cosa è installato, installa e disinstalla con le dipendenze, "installato su"

**Stato:** ✅ rilasciata il 17/12/2026 (0.92.0) · Issue #64
**Priorità:** Alta
**Dipende da:** CR-054, CR-056, CR-057, CR-074
**Piano:** Playbook #33, step 9

### Motivazione
Da Agentico non si vedeva cosa c'è su un runner, né si poteva togliere: a ogni avvio l'app riporta tutti i suoi pacchetti.

### Decisioni
- Si installano e disinstallano solo i pacchetti dell'app: il runner li accetta solo dall'app che li possiede.
- Lo fa chi amministra il runner in Connessioni.
- Con un pacchetto se ne va ciò che non serve più a nessuno, mai un sotto agente offerto nella chat: lo si usa anche
  senza il workflow.
- La scelta è salvata per runner prima di toccarlo: se il runner si ferma a metà, la completa la sincronizzazione dopo.
- Una versione nuova che ha bisogno di un pacchetto tolto lo riporta: lasciarlo fuori la romperebbe.
- Un'app non sa cosa le organizzazioni hanno acceso in un'altra app: blocca solo ciò che i pacchetti installati dichiarano.
- Scegliendo il runner dell'organizzazione si guardano anche i workflow spenti per poter cambiare runner.
- Il cambio del runner del background in un passo solo, con i workflow accesi, è una CR a parte.

### Checklist
- [x] Dominio, server, client, pagine, i18n (en, it, de), `llms.txt`, CHANGELOG
- [x] Test
- [ ] Prova nello studio
- [x] Rilascio 0.92.0

---

## CR-074 — L'organizzazione sceglie dove si lavora: runner del background e della chat, modello e sforzo di default

**Stato:** ✅ rilasciata il 17/12/2026 (0.91.0) · Issue #62
**Priorità:** Alta
**Dipende da:** CR-047, CR-057, CR-070
**Piano:** Playbook #33, step 7

### Motivazione
Il runner si sceglieva progetto per progetto, mentre workflow, chiavi e abbonamenti sono dell'organizzazione: la
pagina poteva mostrare un modello e il workflow usarne un altro.

### Scope
- Progetti raccolti nella scheda dell'organizzazione; il titolo apre le impostazioni con i due posti e i due default.
- Background: un runner, mai il Cloud. Chat: come il background, un altro runner o il Cloud.
- Via il `where` del progetto, con migrazione dei valori salvati.

### Decisioni
- Il default del background non ha un campo suo: è quello dell'organizzazione sul runner (`/v1/defaults`), l'unico che
  un workflow legge quando parte. Impostarlo toglie il modello agli altri abbonamenti, perché vale il primo che ne ha uno.
- Cambiare il runner del background con un workflow acceso è rifiutato: configurazione e indirizzi sono sul runner di
  partenza. La chiave sul vecchio runner resta per le chat già iniziate.
- Un progetto sul Cloud non porta la chat dell'organizzazione sul Cloud: la sua chat girava comunque sul runner, e
  spostarla avrebbe speso chiavi API. Finisce tra le scelte da confermare.
- La migrazione parte alla prima richiesta di un admin, che vede tutti i progetti; è ripetibile.
- I workflow vanno solo sul runner del background. Sul runner delle chat vanno agenti e strumenti, ma la
  configurazione degli strumenti (chiavi) va data lì a parte.
- Un sotto agente con `modelProject` ha il modello del background. Gira sul runner delle chat, o su quello del
  background se le chat sono sul Cloud; un modello che il runner delle chat non offre lascia il posto al default di lì.

### Checklist
- [x] Dominio, server, client, pagina, chat, i18n (en, it, de), `llms.txt`, CHANGELOG
- [x] Test (Agentico e Playbook con la build locale)
- [ ] Prova nello studio
- [x] Rilascio 0.91.0

## CR-073 — La scheda del workflow: Controlla ora, eccezione come informazione, nuovo indirizzo seguito dall'app

**Stato:** ✅ rilasciata il 17/12/2026 (0.90.0) · Issue #60
**Priorità:** Media
**Dipende da:** CR-057, CR-059
**Piano:** Playbook #33, step 5

### Motivazione
Nella scheda del workflow l'eccezione dichiarata (prepara il contenitore) era un avviso giallo; "Avvia ora" chiedeva
un evento in JSON che nessuno sa scrivere; "Nuovo indirizzo" cambiava l'indirizzo sul runner ma la sorgente degli
eventi (la GitHub App di Playbook) restava su quello vecchio, e gli eventi si perdevano.

### Scope
- L'eccezione è un'informazione (`Alert` info).
- "Controlla ora" al posto di "Avvia ora": il giro del trigger `run` su ogni oggetto (`{}`), con l'esito o "niente da avviare".
- `agents.onWebhookRotated` del server: dopo "Nuovo indirizzo" l'app sposta la sorgente; la risposta (`followed`) dice
  se l'ha seguita, la scheda lo mostra (avviso se no). Un errore lì non annulla il nuovo indirizzo.

### Criteri di accettazione
- La scheda non ha più campi JSON; "Controlla ora" lancia il trigger `run` e dice cosa è partito.
- Con `onWebhookRotated` la rotazione risponde `followed`; un'eccezione diventa `{ ok: false, detail }`.
- Senza il gancio tutto come prima.

### Checklist
- [x] Server, client, scheda, i18n (en, it, de), `llms.txt`, CHANGELOG
- [x] Test (460 verdi in Agentico; in Playbook il gancio sulla GitHub App, 789 verdi)
- [x] Prova nello studio (Playbook, build locale)
- [x] Rilascio 0.90.0

## CR-072 — Le linee guida come pulsante di Da rivedere

**Stato:** ✅ rilasciata il 17/12/2026 (0.89.0) · Issue #58
**Priorità:** Media
**Dipende da:** CR-036, CR-037, CR-063
**Piano:** Playbook #33, step 4

### Motivazione
Le linee guida sono il ciclo di apprendimento degli agenti del server (nascono dalle correzioni in Da rivedere): una
voce di menu a parte non serviva e in un'app senza agenti del server (Playbook) mostrava solo "Nessun agente".

### Scope
- Via la voce Linee guida; pulsante in alto in Da rivedere con il numero delle proposte, solo con agenti del server.
- `open('guidelines')`, `#agentico/guidelines` e la proposta della Panoramica aprono Da rivedere sulle linee guida.
- Da rivedere solo con agenti del server, pacchetti sul runner o revisioni aperte.

### Criteri di accettazione
- Menu senza Linee guida; il pulsante le apre, con il ritorno alla coda.
- Senza agenti del server niente pulsante; Da rivedere resta con i pacchetti.
- `#agentico/guidelines` apre Da rivedere sulle linee guida.

### Checklist
- [x] Pannello, coda, i18n (en, it, de), `llms.txt`, CHANGELOG
- [x] Test (459 verdi)
- [x] Prova nello studio (Playbook, build locale)
- [x] Rilascio 0.89.0

## CR-071 — Il modello consigliato di un sotto agente dell'app

**Stato:** ✅ rilasciata il 17/12/2026 (0.88.0) · Issue #56
**Priorità:** Media
**Dipende da:** CR-047, CR-060, CR-070
**Piano:** Playbook #33, step 3

### Motivazione
Playbook suggerisce per ogni agente del workflow i modelli e lo sforzo della sua skill, e il runner li usa (scelta del
progetto → modelli che il lavoro porta → default dell'organizzazione). Agentico non li conosceva per i sotto agenti
registrati dal browser: in Progetti → modelli ogni agente risultava "default di <organizzazione>", in Agenti
"Consigliato" era "—".

### Scope
- `SubagentManifest.defaults { model?, effort? }` (`provider::model` sul runner, `provider/model` sul Cloud).
- Progetti → modelli: fonte "default dell'agente" per la riga del sotto agente, prima del luogo.
- Agenti: "Consigliato" dalla card del server, altrimenti dal manifest.

### Criteri di accettazione
- Un sotto agente con `defaults` mostra il suo modello e sforzo con fonte "default dell'agente" in un progetto che non
  lo sceglie; senza `defaults` resta sul default del luogo.
- In Agenti "Consigliato" mostra modello e sforzo del `defaults`.

### Checklist
- [x] Manifest, Progetti, Agenti
- [x] `llms.txt`, CHANGELOG
- [x] Test (459 verdi)
- [x] Prova nello studio (Playbook #37, build locale)
- [x] Rilascio 0.88.0

## CR-070 — Lo sforzo risolto al posto di "Default" nel selettore modello e sforzo

**Stato:** ✅ rilasciata il 17/12/2026 (0.87.0) · Issue #54
**Priorità:** Media
**Dipende da:** CR-042, CR-047, CR-065
**Piano:** Playbook #33, step 2

### Motivazione
Il selettore mostrava il modello risolto ma, senza uno sforzo scelto, "Default" ("sonnet · Default") nei Progetti e
nelle Chat: non si sapeva con quanto sforzo lavora l'agente. A runtime, senza sforzo, decideva il modello (diverso per
provider).

### Scope
- `DEFAULT_EFFORT = 'medium'` chiude la catena: `resolveAgentModel` dà sempre uno sforzo a un modello (fonte `default`);
  il harness del runner e i turni del Cloud lo usano quando nessun livello lo dice.
- `ModelEffortPicker` / `ModelEffortPill`: `effortResolved`; nel menu "Default (Medio)".
- Progetti → modelli: sforzo risolto per riga e, sotto, la fonte dello sforzo quando non è quella del modello; i default
  di runner e agenti; Chat (impostazioni e composer) con `AgenticoHarness.effortOf`.

### Criteri di accettazione
- Con un modello, nessuna riga di Progetti → modelli e nessuna pillola delle Chat dice "Default" come sforzo.
- Modello dal progetto e sforzo dal runner: sotto la riga "scelto dal progetto · sforzo: default di <runner>".
- Senza sforzo nella catena una run parte con sforzo medio.

### Checklist
- [x] Dominio, harness, picker, Progetti, Chat
- [x] i18n (en, it, de), `llms.txt`, CHANGELOG
- [x] Test (458 verdi)
- [x] Prova nello studio (Playbook, build locale)
- [x] Rilascio 0.87.0

## CR-069 — Costi reali e costi non reali (abbonamenti) separati

**Stato:** ✅ completata · Issue #53
**Priorità:** Media
**Dipende da:** CR-036, CR-068

### Motivazione
Una run pagata da un abbonamento ha costo 0 nell'Attività e il costo d'uso che il runner calcola non restava da nessuna
parte: le statistiche non dicevano quanto vale il lavoro fatto in abbonamento. Richiesta dopo la prova della CR-068.

### Scope
- `AgentActivity.subscriptionCost`: il costo d'uso delle run in abbonamento (`costUsd` del runner, altrimenti il
  listino), mai nel costo reale; le righe già scritte lo ricavano dai tentativi (`withSubscriptionCost`).
- `monthlySpend` con `subscription { total, keys, projects }` a parte; spesa, budget, limiti e avvisi solo sul reale.
- `GET overview`: `activity.subscriptionCost` e `spend.spend.subscription`.
- Attività (riga e dettaglio), Panoramica, Progetti e account di un provider: il costo non reale a parte.

### Criteri di accettazione
- Una run in abbonamento con `costUsd` 0,42 ha costo reale 0 e non reale 0,42.
- Il totale reale del mese è uguale a prima; quello non reale è a parte.
- Budget e avvisi non cambiano per le run in abbonamento; una run a consumo ha solo il costo reale.

### Checklist
- [x] Dominio, server, API, viste
- [x] i18n (en, it, de), `llms.txt`, CHANGELOG
- [x] Test (4 nuovi, 439 verdi)
- [x] Prova nello studio (Playbook, sherpalab/testt), rilascio 0.84.0

## CR-068 — Gli agenti di un workflow nella chat, in tempo reale e in diretta

**Stato:** ✅ completata · Issue #52
**Priorità:** Media
**Dipende da:** CR-067, CR-056 (le run del runner nella chat), CR-057

### Motivazione
Con CR-067 i turni compaiono sotto la card, ma in ritardo: la chat li legge dall'app a intervalli e da Agentico
al browser non c'è un canale che spinga gli eventi. Il runner sa all'istante quando un agente inizia e finisce e
trasmette in diretta cosa scrive. Visto il 16/12/2026 nella prova della CR-067 (sherpalab/testt #13).

### Scope
- Le notifiche del runner (inizio, approvazione, fine) dal server di Agentico al browser, con i permessi.
- La run abbinata al turno raccontato dall'app (stesso oggetto), con durata e costo.
- La diretta di cosa scrive l'agente e degli strumenti che usa, dentro il suo box.
- Senza indirizzo pubblico: ricontrollo periodico come oggi; la diretta funziona comunque.

### Checklist
- [x] Flusso di eventi verso il browser: `GET agents/-/activity/stream?object=` (SSE), con il runner riletto ogni 3 s
  mentre una chat ascolta (anche senza indirizzo pubblico)
- [x] Abbinamento run ↔ turno (`ThreadEvent.role`), box subito alla partenza (`authorOf`), l'app rilegge (`refresh`)
- [x] Diretta nel box (testo, passi e strumenti della run); durata e costo a fine turno
- [x] i18n, documentazione, test
- [x] Dopo la prova su sherpalab/testt #20 e #22: ruolo corto della run (un solo box per agente), scheda tecnica dal
  nome dell'agente (modello, pagamento abbonamento/consumo, token, durata, costo non reale per l'abbonamento),
  modelli del runner per nome, fumetto della persona con più respiro, niente pulsante "Earlier session"
- [x] Rilascio 0.82.0
- [x] Verifica in Playbook (sherpalab/testt #22, Playbook PR #22)

## CR-067 — Gli agenti di un workflow nella chat, mentre lavorano

**Stato:** ✅ completata · Issue #51 (chiusa)
**Priorità:** Media
**Dipende da:** CR-057 (run dei workflow nell'Attività), CR-064 (progetto e ruolo)

### Motivazione
Aperta una CR dalla chat, la chat dice solo "CR opened: it enters the workflow" e non cambia più, mentre architect,
developer e reviewer la lavorano. Sembra che il pulsante non abbia fatto nulla. Visto nella prova di Playbook #4
(sherpalab/testt #9).

### Scope
- Sotto la card che avvia il lavoro, un box per ogni run di workflow su quell'oggetto: agente e ruolo, loader mentre
  lavora; a fine run esito, riassunto, link, durata e costo; poi il box dell'agente successivo.
- In tempo reale, filtrato per chi può vedere quelle run; persistente alla riapertura della chat.
- Legame card → run: l'oggetto dichiarato dalla card (`origin.object` / `context.refs`).
- i18n, documentazione, test.

### Checklist
- [x] Legame tra la card e le run del suo oggetto: `agenticoWorkflowObject` nei dati della card, messo dall'esito
  dell'azione (`AgentCardOutcome.data`); filtro `object` dell'Attività (`context.refs.object`)
- [x] Flusso delle run verso la chat, con i permessi: la card rilegge l'Attività (gli stessi permessi) ogni 5 s
  mentre qualcosa si muove, ogni minuto altrimenti, solo a chat aperta; nessun canale nuovo
- [x] Box con loader ed esito, catena completa alla riapertura (i box si ricavano dall'Attività, la card salva solo
  l'oggetto); Dettagli apre la run nell'Attività; ruolo breve anche nell'Attività
- [x] i18n, documentazione, test
- [x] Rilascio 0.80.0
- [x] 0.81.0, dopo la prova su sherpalab/testt #13: i turni sotto la card vengono dagli eventi dell'app
  (`ThreadEvent.object`, `completes`, `final`) con icona, nome e skill, attese tra un agente e l'altro; il titolo
  della card apre la CR, niente occhio, i bottoni spariscono dopo l'azione. Il tempo reale e la diretta: CR-068
- [x] Rilascio 0.81.0 (verificata in Playbook su sherpalab/testt #18: attesa, Leo, Fra, Alex col loader e il riassunto, chiusura)
- [x] Verifica in Playbook: una CR aperta dalla chat (sherpalab/testt #18, studio aggiornato con llmnative-playbook#21)

## CR-066 — Gli aggiornamenti disponibili nell'intestazione delle impostazioni

**Stato:** ✅ rilasciata il 16/12/2026 (0.86.0) · Issue #49
**Priorità:** Media
**Dipende da:** l'aggiornamento da sé del runner (runner 2.5), `runnerUpdates`

### Motivazione
Un aggiornamento si scopre solo aprendo la scheda giusta (Connessioni → il runner). Con più runner, e più cose da
aggiornare, passa inosservato. Visto nella prova di Playbook #4, aggiornando il runner di sherpalab alla 2.17.0.

### Scope
- Nell'intestazione delle impostazioni un pulsante **Aggiorna tutto** con menu a tendina e il numero degli
  aggiornamenti, visibile solo se ce n'è almeno uno.
- Il menu: una riga per aggiornamento (cosa, versione attuale → nuova, "Aggiorna", link alla scheda).
- "Aggiorna tutto" uno alla volta, con lo stato di ognuno; un fallito resta in lista con il motivo.
- Fonti: i runner che l'utente può aggiornare; lista estendibile (es. pacchetti).
- Solo ciò che l'utente può aggiornare; i18n; documentazione; test.
- Il pulsante sta nella riga sotto il titolo (`header` del `Modal`), accanto a organizzazione e progetto: il `Modal`
  del framework non ha uno spazio per azioni nella riga del titolo.

### Checklist
- [x] Fonte degli aggiornamenti (runner) e permessi
- [x] Pulsante e menu nell'intestazione
- [x] Aggiorna tutto in sequenza, con gli esiti
- [x] i18n, documentazione, test
- [x] Rilascio 0.86.0
- [ ] Verifica a schermo con un aggiornamento disponibile (alla prossima immagine di playbook-runner)

## CR-065 — La select dei modelli raggruppata, esportata per le app

**Stato:** ✅ rilasciata il 16/12/2026 (0.85.0), verificata in Playbook il 16/12/2026 · Issue #48
**Priorità:** Media
**Dipende da:** CR-042 (`ModelEffortPicker` nel pannello)

### Motivazione
Il pannello sceglie i modelli con `ModelEffortPicker`: raggruppati per dove girano (runner, Cloud) e per provider, sotto
due intestazioni fisse, con lo sforzo in fondo. Il componente non è esportato, e le app che chiedono un modello fuori
dal pannello usano la `Select` del framework con una lista unica "modello · provider". È il caso della finestra
"Nuova sessione di design" di Playbook.

### Scope
- Export di `ModelEffortPicker`, `ModelEffortPill` e dei loro tipi.
- Opzione senza sforzo (`effort={false}`): solo il modello, nel menu e nella pillola.
- Uso come campo di un form del framework (larghezza, errore, etichetta accessibile) o un adattatore documentato.
- I gruppi costruiti dalle connessioni Cloud dell'organizzazione, con i valori `modelsDevKey(provider)/id`.
- Su `AsyncDropdown` del framework (CR-169, #150): ricerca, più modelli in ordine, `required` validato dal `Form`.
- Il menu dei modelli del compositore della chat (`ChatModelPicker`, `Chatbot.modelPicker`) con lo sforzo della chat:
  prima di progetto e impostazioni, salvato e ripreso con la chat.
- README, `llms.txt`, test.

### Checklist
- [x] Export e opzione senza sforzo
- [x] Campo di form (o adattatore) e gruppi del Cloud
- [x] Test e documentazione
- [x] Menu del compositore della chat e sforzo per chat
- [x] Rilascio 0.85.0 (con @llmnative/react 3.30.0, CR-169)
- [x] Playbook lo usa nella finestra di design (e in tutte le scelte dei modelli)

## CR-064 — Il progetto e il ruolo delle run di workflow nell'Attività

**Stato:** ✅ rilasciata il 15/12/2026 (0.78.0), verificata in Playbook il 15/12/2026 (sherpalab/testt#9) · Issue #47
**Priorità:** Alta
**Dipende da:** CR-057 (run dei workflow nell'Attività), llmnative-runner#12 (`origin.choice`, runner 2.17.0)

### Motivazione
Nella prova end to end di Playbook (#4, P1) le righe dei turni del workflow avevano la colonna Progetto vuota e come
agente il pacchetto generico `playbook/playbook-agent`. `trackRun` costruisce la riga dall'origine della run, che non ha
né il progetto né il ruolo. Il runner li conosce (la scelta del modello, 2.16) e con llmnative-runner#12 li mette
nell'origine.

### Scope
- `context.project` da `origin.choice.project` in `trackRun`.
- Il ruolo (`choice.agent`) sulla riga, mostrato accanto al pacchetto e trovato dal filtro degli agenti.
- Run senza `choice`: come oggi.
- `@llmnative/runner` alla 2.17.0; i18n; test.

### Checklist
- [x] Runner 2.17.0 con `origin.choice` (llmnative-runner#12)
- [x] Progetto e ruolo nell'Attività
- [x] Test
- [x] Rilascio (0.78.0)
- [x] Verifica in Playbook: un turno del workflow con il progetto e il ruolo

## CR-063 — Linee guida e proposte nel pannello

**Stato:** ✅ rilasciata il 14/12/2026 (0.77.0); in uso nel CRM al posto del suo Revisore (consuletica/crm#450, in produzione dal 14/12/2026), verificata dall'Admin il 15/12/2026
**Priorità:** Media
**Dipende da:** CR-036 (attività, correzioni, linee guida, Revisore), CR-037 (pannello a gruppi)

### Motivazione
Il CRM toglie il suo Revisore (correzioni, linee guida, proposte, tab in Posta) e usa quello di Agentico. Il componente
`AgenticoGuidelines` esisteva ma il pannello non lo montava: le proposte della panoramica non avevano dove aprirsi.

### Scope
- Tab "Linee guida" nel gruppo in alto, dopo "Da rivedere", per chi amministra (non per un membro): gli agenti del
  server (le schede, senza il Revisore) e, per quello scelto, le linee guida approvate e le proposte da decidere.
- Le proposte della panoramica lo aprono sul loro agente (`onOpenGuidelines`); `open('guidelines')` e
  `#agentico/guidelines` lo aprono.
- `AgenticoGuidelinesTab` esportato.

### Checklist
- [x] Pannello, tipo del tab, icona, export
- [x] Test: admin vede il tab dopo Da rivedere, la proposta e la approva; il membro non lo vede
- [x] Rilascio (0.77.0)
- [x] Il CRM lo usa al posto del tab Revisore in Posta (consuletica/crm#450)

## CR-062 — "Copia la chiave" di una memoria

**Stato:** ✅ rilasciata il 14/12/2026 (0.76.0), per Playbook #9 (Brain → Agentico)
**Priorità:** Media
**Dipende da:** CR-027 (memorie delle organizzazioni)

### Motivazione
Playbook toglie Brain (Playbook #9): le connessioni sono già in Agentico → Connessioni, la memoria dell'organizzazione
nella scheda Memoria di Agentico. A Brain → Memoria restava solo "Copia la chiave", che serve a usare la memoria da un
altro studio o da un tool (eccezione ai segreti nel browser approvata in Playbook). Agentico non la aveva.

### Scope
- Opzione del server `memoryKeyCopy` (assente: nessuna chiave esce dal server, come prima).
- `POST /memories/:id/key` per chi amministra la memoria: `{ key }`, `no-store`, log `memory key copied` senza chiave;
  404 quando l'host non lo permette o la memoria non è sua.
- `/me` dice `memoryKeyCopy`; `backend.memories.key(id)`; pulsante "Copia la chiave" nel riquadro di una memoria
  (`AgenticoMemoryTab keyCopy`), la chiave negli appunti e mai a video.

### Checklist
- [x] Server, backend, scheda, i18n (it/en/de)
- [x] Test: server (permessi, log senza chiave), scheda (pulsante solo con `keyCopy`, chiave negli appunti)
- [x] Rilascio (0.76.0); Playbook la usa (`memoryKeyCopy: true`)

## CR-061 — Il sotto agente con cui parte una chat nuova

**Stato:** ✅ rilasciata il 14/12/2026 (0.75.0, 0.75.1); verificata in Playbook (Jonny su consuletica/crm), issue #46 chiusa
**Priorità:** Alta
**Dipende da:** CR-060 (menu con `/`), CR-006 (comandi slash)
**Issue:** [#46](https://github.com/sherpadvisorylab/llmnative-agentico/issues/46)

### Motivazione

Una chat nuova nel pannello di Agentico parte sempre con l'orchestratore generico (`AgenticoStarterComposer` →
`startOrchestrator`). Un'app verticale ha spesso un sotto agente che è il suo interlocutore naturale: in Playbook è
l'orchestratore del workflow del progetto aperto (la chat del progetto). Oggi la persona lo raggiunge solo da un
pulsante della pagina (`startSubagent`) o scegliendolo con `/`; se scrive nel pannello parla con l'orchestratore
generico, che non conosce il progetto.

### Scope

1. **Opzione dell'app.** `SubagentAppOptions` (secondo argomento di `registerSubagents`) prende
   `newChat?: () => NewChatStart | null`, con `NewChatStart = { label?; start(message) => { params; taskId? } }`.
   L'app dice con quali parametri il sotto agente parte, dal primo messaggio, nella pagina in cui si trova la persona
   (`newChatChanged()` quando cambia pagina); `null`: lì non parte (resta l'orchestratore). Vale il primo sotto agente registrato che
   risponde.
2. **Chat nuova.** Il composer di una chat nuova mostra il sotto agente che partirà (badge con il `label`, o quello del
   manifest), come la scelta fatta con `/`. Inviando, parte quel sotto agente (`startSubagent` con il messaggio come
   apertura, gli allegati e il modello scelto) al posto dell'orchestratore.
3. **La persona sceglie.** Il badge si toglie (la chat parte con l'orchestratore) e `/` sceglie un altro sotto agente,
   come oggi. La scelta vale per quella chat.
4. `startSubagent` accetta anche `attachments` e `model` nelle opzioni, passati al primo turno.
5. **Il modello di un sotto agente di un progetto dell'app.** `AgentDefinition.modelProject(params)` dice per quale
   progetto (id nell'organizzazione) lavora il sotto agente: sul runner il suo modello e il suo effort sono quelli che
   Agentico risolve per quel progetto e quel sotto agente (`projects.resolve`), non quelli del progetto della persona
   (Playbook: un'identità senza progetto, più progetti per organizzazione). `AgenticoHarness.resolveFor`,
   `AgentExecutor.prepare`.
6. **La chat nuova parte vuota** (0.75.1). Una sessione mostra gli eventi dell'host dal proprio inizio; quelli tra due
   sessioni stanno in fondo alla sessione prima (ogni sessione precedente: dal suo inizio all'inizio della successiva).
7. Documentazione, README), i18n (it, en, de), i test.

### Criteri di accettazione

- Con `newChat` che risponde, il primo messaggio di una chat nuova va al sotto agente indicato, con i suoi parametri.
- Con `newChat` che risponde `null`, o senza l'opzione, una chat nuova parte con l'orchestratore come oggi.
- Togliendo il badge o scegliendo con `/` la chat parte con l'orchestratore o con il sotto agente scelto.

### Collegate

- sherpadvisorylab/llmnative-playbook#8 (Playbook fa partire le chat nuove con l'orchestratore del progetto)

---

## CR-060 — Sotto agenti in linea nella chat e menu con "/"

**Stato:** 🔄 rilasciata in 0.70.0 (13/12/2026); da verificare nel CMS e nel CRM
**Priorità:** Alta
**Dipende da:** CR-033 (sessione e passi), CR-055/056/058 (pacchetti in chat, scheda del run, destinazioni), CR-006 (comandi con `/`)
**Issue:** [#43](https://github.com/sherpadvisorylab/llmnative-agentico/issues/43)

### Motivazione

Nelle prove con i runner (registrazione reale) la chat di Agentico chiama un sotto agente e **cambia schermata**: il
sotto agente diventa un passo che prende il pannello (CR-033), con il suo titolo e un pulsante *Torna alla chat*, e la
sessione riprende solo quando il passo finisce. I chatbot principali fanno diversamente: il sotto agente è una
**chiamata a strumento** dentro la conversazione, una scheda in linea mostra cosa fa e il suo esito, e l'esito torna al
modello della chat, che continua a rispondere. Inoltre manca un modo diretto per scegliere un sotto agente: digitare `/`
nella chat principale.

### Scope

1. **Agenti sul runner in linea.** Lo strumento dell'orchestratore di un agente sul runner (un pacchetto: di un'altra
   app o dell'app stessa) **lo esegue** invece di preparare un passaggio:
   - la scheda del run (CR-056/058) compare subito nella chat e lo segue da sola (passi, scritture da approvare,
     esito, destinazioni);
   - l'esito (stato, risultato, motivo o errore) torna al modello come risultato dello strumento, nello stesso turno;
     il modello continua la conversazione;
   - nessun cambio di schermata, nessun *Torna alla chat*.
   Gli strumenti ricevono un secondo argomento `execute(input, { card, signal })`: `card` mostra o aggiorna la scheda
   della chiamata mentre lavora (compatibile: chi non lo usa non cambia).
2. **Menu con `/` nella chat principale.** Digitando `/` il compositore elenca i sotto agenti offerti alla persona
   (dell'app e delle altre app accesi per l'organizzazione), con nome e app. Scelto uno, il messaggio inizia con
   `/<id>` e il resto è la richiesta: l'orchestratore lo carica per la sessione e lo chiama.
3. **I sotto agenti del browser** (con un proprio report o componenti della pagina, e quelli conversazionali, CR-007)
   restano passi della sessione come in CR-033: hanno una propria interfaccia (selezione, editor, componente aperto).

### Fuori scope

- Portare in linea i sotto agenti del browser con report e componenti (CR futura).
- Lanci in background (CR-056): invariati.

### Criteri di accettazione

1. **AC1:** In chat, chiedere un agente sul runner mostra la sua scheda in linea mentre lavora; a fine run la scheda ha
   esito e destinazioni e il modello risponde nello stesso turno usando il risultato. Il pannello resta sulla chat.
2. **AC2:** Un run con scritture da approvare aspetta la decisione sulla scheda; deciso, il turno continua.
3. **AC3:** Un errore o un run annullato tornano al modello come esito dello strumento (nessun passo aperto).
4. **AC4:** `/` nella chat principale apre il menu dei sotto agenti offerti; sceglierne uno e inviare lo chiama.
5. **AC5:** Un sotto agente del browser con report si apre ancora come passo (CR-033).
6. **AC6:** Test unitari (strumento in linea, esito al modello, menu); tsc, build e vitest puliti.

---

## CR-059 — Workflow che preparano il container dell'agente, gruppi, fallimenti consecutivi

**Stato:** ✅ rilasciata il 12/12/2026 (0.69.0); runner 2.10.0 pubblicato
**Priorità:** Alta
**Dipende da:** CR-057 (0.67.0), runner 2.10.0 (fase R4, issue #7 di llmnative-runner)
**Fase:** A4 del runner a pacchetti (`docs/architettura-runner-pacchetti.md` §10 e §15; `playbook/docs/m-playbook-analisi.md`)

### Motivazione

M-Playbook ha mostrato che gli agenti del Playbook non si esprimono come "il repository è l'ingresso, la
pubblicazione la fanno gli hooks" (§10 dell'architettura, punto "da verificare"). Lavorano come uno sviluppatore, nel
repository, con un token con i loro permessi e con il CLI del repository. L'utente ha scelto la strada A: il runner
(R4, 2.10.0) fa preparare a un workflow il container dell'agente, e aggiunge i gruppi, i fallimenti consecutivi, la
durata di una run e le opzioni per oggetto.

Agentico deve saperlo dichiarare, controllare e mostrare: oggi `WorkflowPackage` non ha `hooks.prepare` né quelle
regole, e `checkPackage` non le conosce.

### Scope

1. **Il pacchetto workflow.**
   - `WorkflowPackage.hooks.prepare?: string[]`.
   - `rules.maxPerGroup?`, `rules.failuresToError?` e `rules.runMinutes?`: interi ≥ 1.
   - `packageFiles` le scrive nel manifest come il runner le prende.
   - `checkPackage` rifiuta ciò che il runner rifiuterebbe.
2. **L'eccezione dichiarata.** Un workflow con `prepare` dà all'agente variabili e il repository: nella scheda
   **Workflow** il dettaglio lo dice, con la sua frase:
   - *Prepara il container dell'agente: il repository e le variabili che dà, con i segreti mascherati*;
   - accenderlo chiede conferma, con quella frase, oltre alla conferma degli agenti e dei tool che accende.
3. **Le regole nel dettaglio** del workflow: gruppi (`maxPerGroup`), fallimenti prima dell'errore
   (`failuresToError`), durata di una run (`runMinutes`).
4. **Il registro.** Un lancio saltato perché il gruppo è pieno, e un fallimento sotto la soglia, non sono esiti
   (nessuna riga di errore, nessun Da rivedere). Lo è il fallimento che arriva alla soglia, con il numero di tentativi.
5. **`@llmnative/runner` ^2.10.0**, documenti (README, `llms.txt`, architettura §8 e §10, l'eccezione nella sezione
   sicurezza §11).

### Fuori scope

- Il pacchetto workflow `playbook` e l'agente generico: sono del Playbook (M-Playbook, dopo questa CR).
- Il passaggio di account o modello a credito finito durante una run di un workflow (fuori scope anche in R4).

### Criteri di accettazione

1. **AC1:** `defineWorkflowPackage` con `hooks.prepare` e le tre regole: `packageFiles` scrive il manifest come lo
   prende il runner 2.10, e `checkPackage` rifiuta valori < 1 e un `prepare` vuoto.
2. **AC2:** La scheda Workflow mostra che il workflow prepara il container dell'agente e le tre regole. Accenderlo
   chiede la conferma con la frase dell'eccezione.
3. **AC3:** Nel registro: un salto per gruppo pieno e un fallimento sotto la soglia non sono righe di esito; il
   fallimento alla soglia è una riga di errore con i tentativi.
4. **AC4:** Un workflow senza `prepare` e senza le nuove regole si comporta come in 0.67/0.68.
5. **AC5:** Test unitari di definizione, controllo, scheda e registro; tsc, build e vitest puliti.

### Implementazione (12/12/2026)

- `WorkflowPackage.hooks.prepare`, `rules.maxPerGroup`/`failuresToError`/`runMinutes`; `checkPackage` come il runner
  2.10 (anche `runMinutes` ≤ `claimMinutes`).
- `PackageView.prepares` e `workflowRules` (dal manifest del runner o dal pacchetto dichiarato); nella scheda la frase
  dell'eccezione e le regole; `setActive` chiede conferma (`needs-confirmation` con `prepares: true`) anche quando
  tutto ciò che usa è già acceso.
- Registro: Agentico conta i fallimenti di fila per oggetto come il runner (`agentico_workflow_failures`), a ogni
  run di un workflow che finisce (notifica o rilettura). `AgentRun.workflowFailures { count, of }`; sotto la soglia è
  un nuovo tentativo (`isWorkflowRetry`): badge *Riprova n di m*, fuori da `status=error`; alla soglia errore *dopo n
  tentativi*. Un salto per gruppo pieno e `prepare` fallito non fanno run: nessuna riga.
- Test: `tests/server/packages.test.ts` (AC1–AC4), `tests/unit/packagesSection.test.tsx` (scheda, conferma, tentativo).

---

## CR-058 — I risultati dei pacchetti dell'app arrivano dove arrivano quelli del browser

**Stato:** 🔄 in progress (rilasciata in 0.68.0 il 12/12/2026; da provare con un runner vero)
**Priorità:** Alta
**Dipende da:** CR-055 (destinazioni dei pacchetti), CR-056 (lanci in background, `RunnerRunCard`), CR-057
**Fase:** migrazione delle app al runner a pacchetti (M-CMS, issue #3 del CMS; poi M-Playbook e M-CRM)

### Motivazione

Con M-CMS il CMS dà al runner i suoi tre agenti come pacchetti `harness` (`cms/redirects`, `cms/theme`,
`cms/html-to-liquid`). Ogni agente dà lo stesso risultato del sottoagente del browser con lo stesso nome, con gli
stessi schemi. Due cose però non arrivano dove arrivano nel browser.

1. **Un lancio in background non offre le destinazioni.** Il risultato di un lancio in background arriva più tardi,
   nella card della run (`RunnerRunCard`). La card mostra i campi del risultato, ma non le destinazioni registrate per
   il pacchetto (`registerPackageDestination`). Il mapping dei redirect fatto in background non si può salvare
   sull'host né esportare, e chi lo vuole deve rilanciarlo in primo piano. È il criterio AC4 di M-CMS.
2. **Il risultato non raggiunge i componenti aperti dell'app.** Nel browser il risultato di `theme` e di
   `html-to-liquid` arriva ai componenti aperti che lo aspettano (`useSubagentComponentContext`):
   - un elenco apre un tema o un component nuovo già compilato, passando i dati con lo stato della navigazione;
   - un editor aperto riempie i suoi campi.

   Il sottoagente di un pacchetto ha un altro id (`cms__theme`), quindi `SubagentRunner` non trova componenti
   (filtra per `manifest.id`). Una destinazione non può sostituirli: restituisce solo `{ id?, href? }`, non lo stato
   di una navigazione né il form aperto. Il risultato del runner resta nella card della chat.

### Come funziona oggi

- `subagentAppOptions(manifest)`: per un sottoagente di un pacchetto dà solo
  `destinationIds: packageDestinations[<app>/<nome>]`. `ResultDestinationPicker` le offre alla fine di una run in
  primo piano, con `meta` = i parametri del pacchetto (`{ input, command }`).
- `SubagentRunner`: i componenti che ricevono il risultato sono
  `sidebar.componentAnchors.filter((a) => a.subagentId === manifest.id && a.onResult)`, offerti come destinazione
  "dal vivo" (`buildLiveAnchorDestination`). Il `pinnedEntityId` di un componente arriva a `meta`, così una
  destinazione rifiuta un'entità sbagliata.
- `RunnerRunCard`: a run finita mostra `fieldsText(data.result)` e l'esito; non sa di quale sottoagente sia la run, né
  le sue destinazioni. Nella chat un lancio in background lascia anche il messaggio "the run … ended" per
  l'orchestratore.

### Scope

1. **Destinazioni nella card della run.** Quando una run di un pacchetto agente finisce con un risultato
   (`done`, non `below-threshold` né errore), `RunnerRunCard` offre le stesse destinazioni di una run in primo piano:
   - le destinazioni di `registerPackageDestination` del pacchetto;
   - quella dei componenti aperti (punto 2);
   - `json-export`.

   `meta` è uguale a quello di una run in primo piano: i parametri del lancio (`{ input, command }`) e il
   `pinnedEntityId` del componente aperto. Una destinazione applicata resta segnata nella card, anche quando la chat
   si riapre (lo stato della card lo tiene). Una run di un tool non cambia.
2. **I componenti dell'app ricevono il risultato del suo pacchetto, per nome.** Un pacchetto agente dell'app è lo
   stesso agente del sottoagente del browser che ha il suo nome: `cms/theme` è `theme` del CMS. Agentico li collega
   da solo, senza dichiarazioni, quando:
   - il pacchetto è dell'app (`own`);
   - l'app ha registrato un sottoagente con quel nome.

   Una run del pacchetto, in primo piano o nella card del punto 1, offre come destinazione "dal vivo" i componenti
   aperti di quel sottoagente, come oggi fa `SubagentRunner` per il sottoagente stesso:
   - stesso `onResult(result, meta, taskId)`;
   - `meta` con il `pinnedEntityId` del componente aperto.

   `meta` porta anche i campi di `input` al primo livello, perché i componenti leggono `meta.url` e
   `meta.siteHostname`; i parametri `background` e `resume` restano fuori. Un pacchetto di un'altra app non
   raggiunge mai i componenti di questa, anche con lo stesso nome.
3. **L'agente del runner dove c'è il suo gemello.** Una pagina ancorata a un sottoagente (`scopedSubagentId`) e il
   routing che offre un sottoagente offrono anche il pacchetto collegato. Il contesto della pagina (l'`agenticoHint` e
   il `contextInfo` dei componenti aperti) è già nel prompt dell'orchestratore, qualunque dei due scelga.
4. **Documentazione**: README, `llms` del pacchetto, architettura (`docs/architettura-runner-pacchetti.md`).

### Fuori scope

- Applicare un risultato da solo (`autoApplyDestinationIds`) per i pacchetti: la persona sceglie sempre dalla card.
- I risultati dei workflow (CR-057): restano nel registro, non hanno una card nella chat.
- Scegliere tra l'agente del browser e quello del runner con lo stesso nome: per ora la chat li offre tutti e due.

### Decisioni dell'utente (12/12/2026)

1. Il pacchetto e il sottoagente del browser si collegano per nome (`<app>/<nome>` dell'app ↔ `<nome>`), senza
   dichiarazioni.
2. Se con un runner acceso la chat debba offrire solo l'agente del runner si decide ai test delle app (fase 4), con
   tempi e qualità reali dei due: fino ad allora restano tutti e due.

### Criteri di accettazione

1. **AC1:** Un pacchetto con destinazioni registrate viene lanciato in background dalla chat. A run finita la card
   offre quelle destinazioni e `json-export`. Applicarne una riceve `{ input, command }` del lancio e resta segnata
   dopo aver riaperto la chat.
2. **AC2:** Una run finita in `below-threshold`, in errore o annullata non offre destinazioni; nemmeno una run di un
   tool.
3. **AC3:** Con un elenco di temi aperto, il risultato di `cms/theme` (in primo piano o in
   background) apre un tema nuovo già compilato, come il sottoagente del browser. Con un editor aperto ne riempie i
   campi, e `meta.url` è quello dell'input.
4. **AC4:** Con un editor aperto su un'entità (`pinnedEntityId`), la destinazione riceve quel `pinnedEntityId` anche
   dalla card della run. Il salvataggio dei redirect su un host diverso viene rifiutato.
5. **AC5:** Un pacchetto senza un sottoagente dell'app con il suo nome, e un pacchetto di un'altra app, si
   comportano come in 0.67 (salvo le destinazioni nella card).
6. **AC6:** Test unitari per la card (destinazioni, stati, stato persistito), il collegamento ai componenti e il
   `meta`; tsc, build e vitest puliti.

### Implementazione (0.68.0, 12/12/2026)

- `domain/subagentRegistry.ts`:
  - `setPackageSubagents(manifests, names, own)` riceve anche gli id dei pacchetti dell'app;
  - `packageTwinOf(id)` dà il sotto agente del browser con il nome del pacchetto (solo per un pacchetto dell'app, solo
    se l'app lo ha registrato), `componentSubagentOf(id)` il sotto agente i cui componenti ricevono il risultato;
  - `resultMetaOf(id, params, pinnedEntityId?)` dà i parametri e, per un pacchetto, anche i campi di `input` (senza
    `background` e `resume`) e il `pinnedEntityId`.
- `SubagentRunner`: i componenti, il `pinnedEntityId` e il `meta` di destinazioni e componenti passano da queste
  funzioni. Un sotto agente del browser riceve lo stesso `meta` di prima.
- `agenticoOrchestratorAgent`: il pacchetto è offerto dove è offerto il suo gemello (pagina ancorata, routing).
- `chatPackages`: la card di una run di un agente tiene `input`, `command` e `applied`.
- `RunnerRunCard`: a run finita `ok` con un risultato offre `ResultDestinationPicker` con:
  - le destinazioni del pacchetto;
  - la destinazione dei componenti aperti;
  - JSON.

  Una destinazione applicata viene salvata con la card. La card legge di nuovo i pacchetti quando cambiano.
- Test: `tests/unit/packageResults.test.tsx`:
  - il gemello, solo per l'app;
  - `meta`;
  - l'offerta dell'orchestratore;
  - la card, con le destinazioni, il componente aperto, lo stato salvato e i casi senza destinazioni.

  Il test della card in background (`chatPackages.test.ts`) ora si aspetta input e comando. In tutto 64 file e 374
  test; tsc e build puliti.

---

## CR-057 — Workflow e trigger come pacchetti dell'app, attivazione per organizzazione, esiti nel registro

**Stato:** 🔄 in progress (rilasciata in 0.67.0 il 12/12/2026; da provare con un runner vero)
**Priorità:** Alta
**Dipende da:** CR-056 (0.66.0), runner 2.9.0
**Fase:** A3 del runner a pacchetti (`docs/architettura-runner-pacchetti.md` §15)

### Motivazione

Il runner 2.9.0 (fase R3) esegue i **workflow**: lavoro in background che parte da solo, da un webhook della fonte,
da un orario dell'organizzazione o da un lancio a mano. Il motore è deterministico: gli hooks `verify`, `select` e
`apply` leggono e scrivono la fonte in container, il percorso viene dalla fonte (un `dispatch.json`) o dal routing per
stato, un claim per oggetto evita due lanci insieme. I lanci dei workflow sono non interattivi (`writes: "auto"`) e
l'app ne riceve gli esiti con una notifica firmata.

Agentico non usa ancora niente di tutto questo:

- un'app non può dichiarare un workflow come pacchetto (`PackageKind` è `agent | tool`);
- un'organizzazione non può accenderlo, dargli la configurazione (il segreto del webhook, l'accesso alla fonte), vedere
  l'indirizzo del webhook o cambiarne gli orari;
- gli esiti dei lanci dei workflow non arrivano nel registro, né in Da rivedere;
- Agentico manda al runner solo `{ agents, tools }`: con il runner 2.9 questo spegne i workflow dell'organizzazione;
- un lancio in background chiesto dalla chat parte in `hold` (default del runner in background): si ferma alla prima
  scrittura, mentre la decisione dell'11/12 è che finisca il suo lavoro (`writes: "auto"`).

### Come funziona oggi

- `defineToolPackage` / `defineAgentPackage` dichiarano tools e agenti; `server/packing.ts` li impacchetta, `syncAll`
  li registra sul runner (`registerPackage`), il catalogo (Sotto agenti, Tools) mostra lo switch Attivo per
  organizzazione; `giveActive` manda al runner la lista accesa (`setTenantPackages({ agents, tools })`); la
  configurazione di un tool si dà dal catalogo (`toolConfig` / `setToolConfig`, mai i valori al browser).
- I **trigger** di oggi sono dell'app: le card degli agenti dichiarano `triggers` (`cron`, `event`, `webhook`,
  descrittivi) e l'app li esegue sul suo server con il contratto unico (CR-035, `caller.kind: "trigger"`); il registro
  li segna come lanci di un trigger e la coda Da rivedere riceve i loro `below-threshold` e `needs-approval`.
- I lanci sul runner (CR-056) sono tenuti in `agentico_package_runs` e il loro esito entra nel registro dallo stream
  o alla prima lettura; ogni `needs-approval` del runner entra in Da rivedere e la decisione va al runner.
- Il server di Agentico non ha oggi una route pubblica chiamata da un runner: il runner risponde solo a chi lo chiama.

### Scope

1. **Workflow come pacchetti.** `defineWorkflowPackage({ name, version, label, description, runtime, hooks: { verify?,
   select, apply? }, files, network?, config?, timeoutSeconds?, triggers, routing?, handoff?, rules?, agents, tools? })`:
   gli hooks sono comandi nei `files` del pacchetto (il bundle che il build dell'app produce, come per i tools);
   `agents` e `tools` sono pacchetti dell'app (`<nome>`) o di altre app (`<app>/<nome>`). `PackageKind` aggiunge
   `workflow`; `packageFiles` / `checkPackage` scrivono e controllano il manifest come il runner (trigger, cron,
   routing sugli agenti dichiarati, `rules.chain` con `handoff`); `syncAll` li registra.
2. **Catalogo e attivazione.** Una sezione **Workflow** accanto a Sotto agenti e Tools: per ogni workflow etichetta,
   descrizione, trigger, agenti e tools che usa, stato sul runner. Lo switch Attivo:
   - accende anche gli agenti e i tools che il workflow usa e non sono accesi (chiedendo conferma, come un tool usato da
     un agente acceso);
   - chiede prima la configurazione mancante (campi del workflow, dei suoi tools);
   - un `409 workflow-incomplete` del runner si mostra con l'elenco di cosa manca.

   `giveActive` manda `{ agents, tools, workflows }`; spegnere un agente o un tool usato da un workflow acceso chiede
   conferma e spegne il workflow.
3. **Il workflow acceso, per l'organizzazione** (admin; i membri lo vedono): l'indirizzo di ogni webhook da copiare (con **Rigenera**,
   l'indirizzo vecchio smette di rispondere), gli orari (espressione propria, spento, di nuovo quello del manifest) con
   il fuso dell'organizzazione, **Lancia ora** con un evento (il trigger `run`), e gli ultimi lanci del workflow.
4. **Esiti nel registro.** Ogni lancio di un workflow è una riga del registro con `caller: { kind: "trigger", id:
   "<app>/<workflow>:<trigger>" }`, l'oggetto (`origin.object`), l'agente, costi e chi ha pagato, le scritture fatte
   (`approvedBy: "auto"`), visibile a tutti i membri dell'organizzazione; aperto, segue lo stream del lancio in diretta.
   Gli esiti arrivano:
   - con la **notifica del runner**: una route pubblica del server di Agentico, per runner (`POST
     <publicUrl>/runner-events/<runnerId>`, `publicUrl` nuova opzione del server: un indirizzo qualsiasi), che controlla la firma HMAC con il segreto di quel runner e scrive l'esito;
     Agentico registra l'indirizzo sul runner (`setNotify`) quando lo collega e ne tiene il segreto solo sul server;
   - **per riallinearsi**: all'avvio del server e alla lettura di Attività, `GET /v1/runs?origin=workflow&since=<ultimo
     esito>` per ogni runner, una richiesta sola.
5. **Da rivedere.** Un lancio di workflow fermo (`needs-approval` per `rules.holdWrites`) o un `apply` in attesa
   (`rules.approveApply`, notifica `apply-approval`) entrano nella coda: Approva / Rifiuta vanno al runner (`approve` /
   `reject` del lancio, `decideApply` dell'apply). La coda dice workflow, oggetto e agente.
6. **Lanci in background dalla chat non interattivi.** Un lancio con `background` chiesto in chat parte con `writes:
   "auto"`: finisce il suo lavoro, le scritture restano nella card e nel registro come approvate in automatico; senza
   `background` resta com'è (il tool lanciato dalla chat parte già senza attesa). Un lavoro in background può chiedere
   ancora l'approvazione solo se la persona lo dice (`hold`).
7. **Senza runner 2.9** (`capabilities.workflows` assente): la sezione Workflow dice che il runner va aggiornato,
   `giveActive` manda `{ agents, tools }` come oggi, i lanci in background dalla chat restano come in 0.66.

### Fuori scope

- Portare il workflow di Playbook (dispatcher su GitHub con `dispatch.json`) sui pacchetti: M-Playbook.
- Portare i trigger di oggi delle app (CR-035) sui workflow: M-CMS, M-CRM.
- Un editor di workflow: si scrivono come pacchetti nel codice dell'app.

### Decisioni dell'utente (11/12/2026)

1. **Il dispatcher è il motore dei workflow del runner.** Non resta agganciato alla fonte: è la fonte (GitHub) a
   chiamare il webhook; `select` legge etichette e `dispatch.json` e il runner lancia l'agente nominato. Un workflow
   parte da un webhook, da un orario, a mano (Lancia ora, un'app, un altro workflow) o dalla catena (`rules.chain`).
2. **Accensione a cascata**: accendere un workflow accende anche gli agenti e i tools che usa, con conferma.
3. **Permessi come gli altri pacchetti**: accensione, configurazione, indirizzi dei webhook, orari e Lancia ora sono
   degli admin dell'organizzazione (il ruolo che l'app dà ad Agentico); i lanci dei workflow in Attività li vedono tutti
   i membri dell'organizzazione (non hanno una persona che li ha lanciati).
4. **Esiti con la notifica, senza dipendere da un provider**: `publicUrl` è solo l'indirizzo da cui il server di
   Agentico è raggiungibile (la funzione del CMS oggi, un server Node, una VPS domani); la notifica è una POST firmata
   che funziona su un server sempre acceso e su uno serverless. Il riallineamento con `since` c'è sempre (senza
   `publicUrl` è l'unica via). Lo stream del lancio si usa quando una persona lo apre, come la card della chat.
   Niente connessioni sempre aperte, che legherebbero Agentico a un server sempre acceso.
5. **I trigger di oggi delle app (CR-035)** passano ai workflow nella migrazione di ogni app (M-CMS, M-Playbook,
   M-CRM); in questa CR restano come sono.

### Criteri di accettazione

- [ ] AC1 — Un workflow dichiarato dall'app è registrato sul runner e compare nella sezione Workflow con trigger,
  agenti e tools.
- [ ] AC2 — Un admin lo accende per un'organizzazione (un membro no): chiede la configurazione mancante e accende ciò che usa; acceso, mostra
  l'indirizzo del webhook (rigenerabile) e gli orari, che l'organizzazione cambia o spegne.
- [ ] AC3 — Un evento sul webhook o un orario porta a un lancio che entra nel registro con workflow, oggetto, agente,
  costi e scritture; senza notifica (indirizzo assente o non raggiungibile) entra al riallineamento.
- [ ] AC4 — Un lancio di workflow fermo (`holdWrites`) o un `apply` in attesa (`approveApply`) entra in Da rivedere;
  Approva / Rifiuta vanno al runner.
- [ ] AC5 — Un lancio in background chiesto in chat finisce senza fermarsi; le sue scritture sono nella card e nel
  registro come approvate in automatico.
- [ ] AC6 — La notifica con firma sbagliata è rifiutata e non scrive nulla.
- [ ] AC7 — Con un runner 2.8 tutto resta come in 0.66.

---

### Implementazione (0.67.0, 12/12/2026)

- **Dominio** (`domain/runnerPackages.ts`): `WorkflowPackage`, `defineWorkflowPackage`, `WorkflowTrigger`,
  `WorkflowState`; `packageFiles` scrive il manifest con i default del runner (senza le descrizioni dei trigger);
  `checkWorkflow` dentro `checkPackage`; `isCron` controlla forma e intervalli dei cinque campi.
- **Servizio** (`server/packages.ts`): catalogo e `viewOf` per i workflow (agenti, tools, trigger, configurazione
  data); `setActive` con la cascata (`switchOn`, `workflows`, `needs-config` dei tools, `workflow-incomplete` che
  ripristina la scelta); `giveActive` manda `workflows`; `toolConfig`/`setToolConfig` con `kind`; `workflow`,
  `setSchedules`, `rotateWebhook`, `launchWorkflow`; `notified` (firma HMAC su `<timestamp>.<body>`, 300 s di
  tolleranza, organizzazione legata al runner, lettura del run) e `resync` (`runs({ origin: 'workflow', since })`, una
  volta al minuto, `since` in `agentico_workflow_sync`); `trackRun` crea la riga del registro con caller
  `workflow:<wf>:<trigger>` e `context.refs`; `apply` in attesa diventa una scrittura trattenuta (`id: apply`) decisa
  con `decideApply`; i lanci in background dalla chat partono con `writes: 'auto'`; `setNotify` alla
  sincronizzazione, segreto in `runner/<runner>/notify/<app>`.
- **Server** (`server/server.ts`): opzione `publicUrl`; route pubblica `POST <basePath>/runner-events/<app>/<runner>`
  prima dell'identità; `kindOf` accetta `workflow`; route dei workflow (GET per tutti, il resto admin); la lista del
  registro rilegge i run dei workflow (al più 3 s di attesa). `activity.ts`: le righe dei workflow sono visibili a
  ogni membro dell'organizzazione.
- **Client e UI**: `backend.packages.workflow`, `setWorkflowSchedules`, `rotateWebhook`, `launchWorkflow`; scheda
  **Workflow** (`AgenticoPackagesSection kind="workflow"` + `AgenticoWorkflowDetails`), conferma "Accendi tutto";
  testi in it, en, de.
- **Test**: 63 file / 368 test. Server: manifest e controlli, cascata e rifiuto del runner, notifica firmata (firma
  sbagliata, vecchia, runner sconosciuto, doppia), rilettura senza indirizzo pubblico, `apply` approvato dalla coda,
  scheda del workflow per membro e admin. UI: accensione con conferma, indirizzo e nuovo indirizzo, Lancia ora, vista
  del membro, nessun workflow.

## CR-056 — Agenti con tools sul runner, lanci in background dalla chat, approvazioni

**Stato:** 🔄 in progress (rilasciata in 0.66.0 l'11/12/2026; da provare con un runner vero)
**Priorità:** Alta
**Dipende da:** CR-055 (0.65.0), runner 2.8.0
**Fase:** A2 del runner a pacchetti (`docs/architettura-runner-pacchetti.md` §15)

### Motivazione

Il runner 2.8.0 (fase R2) esegue agenti `harness` che lavorano con i loro tools, lanci in background con stato ed
eventi in stream, e tiene ferme per una persona le azioni che scrivono (`needs-approval`, `approve`/`reject`).
Agentico non usa ancora niente di tutto questo:

- un agente dell'app che usa tools non diventa un pacchetto (`agentPackageOf`: "uses tools (runner phase R2)");
- ogni lancio sul runner è sincrono (`POST packages/run` → `/v1/run` senza `wait`): la chat aspetta senza vedere cosa
  succede, e un lavoro lungo non può continuare dopo la chiusura della pagina;
- un esito `needs-approval` del runner non ha un posto dove una persona lo decida.

### Come funziona oggi

- `defineAgentPackage` e `agentPackageOf` producono solo agenti `execution: "model"` senza tools; `packageFiles`
  scrive `execution: 'model'` e `tools: []`.
- `backend.packages.run(kind, name, input, command)` → server `POST /packages/run` → runner `POST /v1/run` sincrono;
  l'esito è un `AgentRun` (registro, costi).
- La coda Da rivedere riceve solo i lanci dei **trigger** `below-threshold` o `needs-approval` (`activity.record`);
  l'approvazione fa partire le scritture tenute in attesa dal server di Agentico (`AgentWrite`).
- In chat (CR-055) un pacchetto di un'altra app è un sotto agente remoto o un tool: il passo aspetta la risposta.
- I messaggi delle chat sul runner passano già in stream dal server di Agentico (proxy delle route di una persona);
  nel CMS la funzione `agentico` ha un timeout di 60 minuti.
- Il runner 2.8 scrive gli eventi di ogni lancio in background su disco (`tenants/<t>/runs/<id>.events.jsonl`, tenuti
  `RUN_RETENTION_DAYS`) e li dà in stream (`GET /v1/runs/<id>/events`, server-sent events con `seq`), da capo o da
  un evento in poi (`after`, `Last-Event-ID`).

### Scope

1. **Agenti con tools come pacchetti.** `defineAgentPackage` accetta `execution: 'model' | 'harness'`, `tools`
   (pacchetti tool: `<nome>` dell'app o `<app>/<nome>` di un'altra) e `skills` (file `skills/<nome>/SKILL.md`).
   `agentPackageOf` fa di un agente del registro con tools un pacchetto `harness` quando ogni suo tool è un pacchetto
   tool; altrimenti resta escluso con il motivo (un tool scritto in codice che non è un pacchetto). `packageFiles` e
   `checkPackage` scrivono e controllano `execution`, `tools` (al massimo 20) e skills. Il catalogo (Sotto agenti)
   mostra "con tools" e quali; accendere un agente `harness` con un tool spento lo dice, come il runner
   (`tool-not-active`).
2. **Ogni lancio sul runner lavora in stream.** `backend.packages.run(…, { background?: boolean, session?: string })`:
   il server lancia sul runner con `?async=true`, scrive subito il lancio nel registro (stato `queued` o `running`,
   `runId` del runner) e risponde con il `runId`. Nuove route del server:
   - `GET /packages/runs/<id>/events`: lo stream del runner girato al browser così com'è, una riga alla volta, senza
     tenerlo in memoria (lo stesso schema del proxy delle chat); accetta `after` / `Last-Event-ID` e li passa al
     runner, così un browser che perde la connessione (rete, timeout della funzione) si ricollega da dove era;
   - `GET /packages/runs/<id>`: stato ed esito, letti dal runner;
   - `POST /packages/runs/<id>/cancel|approve|reject`.

   `AgentRunStatus` aggiunge `queued`, `running`, `cancelled`. Il client: `packages.runEvents(id, after?)` (iteratore
   asincrono), `packages.getRun`, `cancelRun`, `approveRun`, `rejectRun`.
3. **Il registro si aggiorna dallo stream.** Quando nello stream che il server gira passa l'evento finale (o
   `needs-approval`), il server scrive l'esito nel registro (costi, chi ha pagato, scritture in attesa). Se nessuno
   ascolta quando il lancio finisce, l'esito entra alla prima lettura (`GET /packages/runs/<id>`, la card riaperta,
   Attività, Da rivedere) e con un giro all'avvio del server sui lanci ancora aperti: una sola richiesta al runner, che
   l'esito lo tiene. Niente processi in ascolto, niente letture a intervalli.
4. **La chat.** Il passo di un pacchetto sul runner è una card di lancio che segue lo stream: stato (in coda, in corso),
   tools chiamati con il loro esito, e alla fine l'esito con le azioni di sempre (card del risultato, applica con la
   destinazione registrata). La card è salvata nel thread: riaprendo la chat o la pagina si ricollega allo stream
   dall'ultimo evento, o mostra l'esito arrivato a pagina chiusa. Dalla card si annulla un lancio in coda o in corso.
   - Senza `background` la conversazione aspetta l'esito (il modello lo riceve come risposta del passo).
   - **In background** (parametro `background` del sotto agente remoto e del tool di un pacchetto, che il modello usa
     solo se la persona lo chiede) la conversazione va avanti subito; la card resta e si aggiorna.
5. **Approvazioni.** Un lancio che arriva a `needs-approval` mostra nella card della chat le scritture in attesa (tool,
   ingresso) con Approva / Rifiuta (motivo), anche riaprendo la chat dopo; lo stesso lancio entra nella coda Da
   rivedere, dove si decide anche a chat chiusa. La decisione va al runner (`approve`/`reject`), l'agente riceve
   l'esito e dà la risposta finale, che lo stream porta a card, registro e coda. Una decisione presa in un posto chiude
   l'altro.
6. **Le aree di lavoro degli agenti `harness`.** Un agente `harness` lanciato in chat senza `background` usa come
   `session` l'id del thread: i turni dopo ritrovano i file della chat. Un lancio in background ha una sua linea di
   lavoro (`session` propria, salvata nella card): se in chat si chiede di riprendere quel lavoro, il lancio dopo usa la
   stessa e riparte dai suoi file, senza mescolarli con quelli della chat. Cancellare la chat cancella sul runner le aree
   del thread e dei suoi lavori (`DELETE /v1/sessions/<id>`); il runner le toglie comunque dopo `WORKSPACE_TTL_HOURS`.
7. **Senza runner 2.8** (runner più vecchio, `capabilities.runs` assente): niente stream né parametro `background`,
   nessun agente `harness` nel catalogo della chat; i lanci restano sincroni come in 0.65.

### Fuori scope

- Workflow e trigger come pacchetti (A3).
- Migrare gli agenti delle app ai pacchetti (M-CMS, M-Playbook, M-CRM).
- La modalità interattiva del runner (una scrittura chiesta mentre il lancio continua): in chat si decide sulla card a
  lancio fermo (`needs-approval`).

### Decisioni dell'utente (11/12/2026)

1. **Il background lo chiede la persona.** Il modello della chat non manda in background di sua iniziativa.
2. **Lo stato viaggia in stream.** Il runner scrive gli eventi su disco e li dà in stream; il server di Agentico li gira
   così come sono a chi ascolta e scrive l'esito nel registro quando passa l'evento finale; chi si ricollega riprende
   dall'ultimo evento. Se nessuno ascolta, l'esito entra alla prima lettura o al giro all'avvio. Nessun software di
   terze parti, niente in memoria oltre alle connessioni aperte.
3. **Ogni `needs-approval` del runner va in Da rivedere**, non solo quelli dei trigger, e la scelta compare anche in
   chat sulla card del lancio.
4. **Aree di lavoro:** quella del thread per i lanci in chat, una propria per ogni lavoro in background (ripresa quando
   in chat si chiede di continuarlo).

### Criteri di accettazione

- [ ] AC1 — Un agente dell'app con tools che sono pacchetti diventa un pacchetto `harness` registrato sul runner; il
  catalogo lo mostra con i suoi tools; acceso con i tools attivi gira dalla chat e la card mostra in diretta i tools
  chiamati e l'esito.
- [ ] AC2 — Chiesto in chat "fallo in background", il lancio parte sul runner, la chat continua e la card ne segue lo
  stream; chiusa e riaperta la pagina, la card si ricollega o mostra l'esito; il lancio è nel registro con costi e chi
  ha pagato, anche se è finito a pagina chiusa.
- [ ] AC3 — Un lancio con una scrittura di un tool arriva a `needs-approval`: la card e la coda Da rivedere mostrano la
  scrittura; Approva la esegue sul runner e l'agente dà la risposta finale; Rifiuta la salta con il motivo; la
  decisione presa in un posto chiude l'altro.
- [ ] AC4 — Un lancio in coda o in corso si annulla dalla card.
- [ ] AC5 — Un secondo lancio di un agente `harness` dalla stessa chat ritrova i file del primo; ripreso un lavoro in
  background, il lancio riparte dai file di quel lavoro; cancellata la chat, le aree sul runner non ci sono più.
- [ ] AC6 — Una connessione caduta a metà lancio si ricollega senza perdere eventi.
- [ ] AC7 — Con un runner 2.7 la chat e i lanci sono quelli di 0.65.

### Stato dell'implementazione (11/12/2026)

- Dominio: `AgentPackage` con `execution`, `tools` (al massimo 20) e `skills`; `agentPackageOf(spec, toolPackages)` fa un
  agente `harness` di uno con tools che sono pacchetti (altrimenti escluso con i tools che non lo sono);
  `AgentRunStatus` con `queued`, `running`, `cancelled`; `AgentRun.runner` (runId, runner, area di lavoro);
  `AgentWrite` con id, stato, uscita.
- Server (`server/packages.ts`): `launch` (`?async=true` sul runner, riga del registro subito, lancio tenuto in
  `agentico_package_runs`), `events` (lo stream del runner girato com'è, l'esito nel registro quando passa),
  `getRun`, `cancelRun`, `decideRun`, `forgetChat`, `ensureSettled` all'avvio. Aree di lavoro: `c<hash>` per
  organizzazione e chat, `j<casuale>` per un lancio in background, quella del lancio ripreso con `resume`. Un tool
  lanciato dalla chat parte con `holdWrites: false` (la persona l'ha già approvato). Registro (`activity.update`):
  ogni `needs-approval` di un lancio sul runner entra in Da rivedere; approva / scarta dalla coda vanno al runner;
  finito il lancio la revisione ancora aperta si chiude con chi ha deciso.
- Route: `POST /packages/runs`, `GET /packages/runs/<id>`, `GET /packages/runs/<id>/events` (server-sent events,
  `after` / `Last-Event-ID`, ping ogni 15 s), `POST /packages/runs/<id>/cancel|approve|reject`,
  `POST /packages/forget-chat`; `discard` della coda prende `reason`.
- Browser: `backend.packages.launch|getRun|runEvents|cancelRun|approveRun|rejectRun|forgetChat`. In chat il sotto
  agente remoto e il tool di un pacchetto hanno `background` (e l'agente `resume`); senza, il turno segue lo stream
  fino all'esito, anche dopo una decisione sulle scritture (`followRun`, riprende dall'ultimo evento dopo un taglio).
  La scheda del lancio (`RunnerRunCard`, riconosciuta da `data.agenticoRun`) segue il lancio da sola, mostra tools e
  scritture con Approva / Rifiuta (motivo) e Annulla, e si salva con la chat (`useAgent().updateCard`); finito un
  lancio in background, il modello riceve l'esito col messaggio dopo. Gli agenti `harness` dell'app sono in chat
  (solo con un backend che lancia). Archiviare una chat toglie le sue aree di lavoro sul runner. Catalogo: badge
  "Con tools" e i tools dell'agente.
- Test: `tests/server/packages.test.ts` (lancio, stream, esito nel registro, approvazioni in chat e dalla coda,
  annulla, visibilità, aree di lavoro, esito alla ripartenza, runner 2.7), `tests/unit/chatPackages.test.ts`
  (segue lo stream, background, attesa della decisione, tools, agenti harness, scheda), `tests/unit/runnerRunCard.test.tsx`.
  Non provata con un runner vero (fase Prove).

---

## CR-055 — I pacchetti di altre app nella chat

**Stato:** 🔄 in progress (implementata in locale il 11/12/2026, da rilasciare)
**Priorità:** Alta
**Dipende da:** CR-054 (0.64.0), runner 2.7.0

### Motivazione

Con CR-054 un'organizzazione accende i pacchetti di altre app sul suo runner e li lancia da codice (`POST packages/run`,
`where`) o via MCP, ma la chat non li vede: l'orchestratore offre solo i sotto agenti registrati nel browser dell'app
(`registerSubagents`) e i suoi tools (`registerCrossAgentTools`). È la parte mancante di CR-054 AC4 ("gira sul runner
da chat").

### Come funziona oggi

- L'orchestratore della chat genera un passaggio per ogni (sotto agente, comando) del registro del browser; quali sono
  offerti su una pagina lo dicono le regole delle Pagine (CR-050/051), il resto si carica con `load_tools` (CR-033).
- Un passaggio apre il sotto agente: raccoglie i dati con i suoi tools, costruisce il prompt, l'uscita va alla sua
  destinazione (`resultDestination`) dopo l'approvazione se scrive (CR-008).
- I tools dell'app nella chat girano nel browser.

### Scope

1. **Catalogo della chat.** All'apertura la chat legge `backend.packages.get()` e aggiunge i pacchetti **di altre app**,
   `ready` e **attivi** per l'organizzazione (quelli dell'app ci sono già come sotto agenti e tools: niente doppioni).
   Nomi `<app>/<nome>`, etichetta `<label> · <app>`. Riletto quando cambia l'Attivo.
2. **Agenti di altre app come sotto agenti remoti.** Un passaggio per comando, con lo schema di ingresso del
   pacchetto: il modello della chat riempie l'ingresso dalla conversazione e dai dati della pagina, poi
   `packages.run('agent', …)`. Il lancio è un `AgentRun` come gli altri (registro, costi, Da rivedere); in chat un
   passo con lo stato e l'esito: `result` come card (campi dallo schema di uscita), `confidence` e `reason`; sotto la
   soglia la card lo dice.
3. **Tools di altre app come tools della chat.** Un pacchetto tool attivo diventa un tool dell'orchestratore con i suoi
   schemi; l'esecuzione è `packages.run('tool', …)` sul runner. Un tool che scrive (`effect: write`) chiede
   l'approvazione della persona come i tools rischiosi (CR-008) prima di partire.
4. **Pagine.** Le regole delle Pagine possono offrire anche i pacchetti attivi (`<app>/<nome>`) nell'elenco dei sotto
   agenti; un pacchetto non offerto su una pagina si carica con `load_tools`. Un pacchetto spento o tolto dal runner
   sparisce dalla chat e la regola lo segnala come le altre voci sconosciute.
5. **Senza runner** (o runner che non risponde): i pacchetti di altre app non compaiono; una chat già aperta che lancia
   un pacchetto riceve un esito `error` leggibile, non un'eccezione.
6. **Cosa fa l'app dell'uscita.** Di default l'uscita resta in chat (card e testo per il modello, che può usarla nei
   passi dopo). L'app può registrare una destinazione per un pacchetto (`registerPackageDestination('<app>/<nome>',
   destinazione)`): allora la card ha l'azione di applicarla, con l'approvazione se scrive.

### Fuori scope

- Agenti `harness` e lanci asincroni sul runner (fase R2): un lancio in chat aspetta la risposta.
- I sotto agenti del browser del CMS come pacchetti (P1).
- Pacchetti nella chat di un'app senza backend (`backend.packages` assente): nessun cambiamento.

### Decisioni dell'utente (11/12/2026)

1. **In chat basta l'Attivo dell'organizzazione più le Pagine**, come per i sotto agenti dell'app: nessuno switch "in
   chat" a parte.
2. **Un'uscita senza destinazione resta in chat** come card in sola lettura; il modello la usa nei passi dopo. Con una
   destinazione registrata per il pacchetto (`registerPackageDestination`) la card ha l'azione di applicarla.
3. **Il modello lo pagano gli account del runner dell'organizzazione**, come per ogni lancio sul runner (`paidBy`
   nell'esito); il modello della chat non cambia.

### Criteri di accettazione

- [x] AC1 — Un agente di un'altra app, attivo per l'organizzazione, compare in chat (sulle pagine che lo offrono o con
  `load_tools`), gira sul runner e l'esito è un passo con la card del risultato e il lancio nel registro.
- [x] AC2 — Un tool di un'altra app attivo è usabile dalla chat; se scrive chiede prima l'approvazione.
- [x] AC3 — Un pacchetto non attivo, rotto o di un'organizzazione senza runner non compare in chat; i pacchetti
  dell'app non compaiono due volte.
- [x] AC4 — Con una destinazione registrata per il pacchetto, la card applica l'uscita con la destinazione dell'app.
- [x] AC5 — Un'app senza runner o senza `backend.packages` ha la chat di prima.

### Stato dell'implementazione (11/12/2026)

- `domain/chatPackages.ts`: i pacchetti attivi e funzionanti di altre app diventano sotto agenti remoti (un
  `executor` che fa un lancio sul runner: passo, card del risultato con la sicurezza, chi ha pagato; un messaggio dopo
  il primo dice di rilanciarlo) e tools della chat (sul runner, con l'approvazione se scrivono). Nome in chat
  `<app>__<nome>` (i nomi dei tools dei modelli non accettano `/`).
- Registro: `getChatSubagents()` (app + pacchetti), `findSubagentManifest` trova anche i pacchetti,
  `registerPackageDestination(nome, id)`; `SubagentManifest.commandInParams` per passare il comando.
- Orchestratore: i pacchetti come i sotto agenti (Pagine, `load_tools`); i tools di altre app attivi offerti nelle chat
  generiche. Provider: `ChatPackagesLoader` li legge con `backend.packages`, di nuovo al cambio di Attivo e al ritorno
  sulla scheda; le Pagine li possono offrire.
- Test: `tests/unit/chatPackages.test.ts`, `tests/unit/packagesSection.test.tsx` (Pagine). Non provata in un'app vera
  con un runner che abbia pacchetti di un'altra app.

---

## CR-054 — Pacchetti sul runner: registrazione, catalogo con lo switch Attivo, lancio sul runner

**Stato:** 🔄 in progress (implementata in locale il 11/12/2026, da rilasciare)
**Priorità:** Alta
**Dipende da:** runner 2.7.0 (issue #4 del runner, fase R1), CR-053

### Motivazione

Fase A1 del documento [architettura-runner-pacchetti.md](../docs/architettura-runner-pacchetti.md). Il runner 2.7.0 nasce
vuoto e riceve sotto agenti e tools come pacchetti dalle app che li possiedono; ogni organizzazione attiva quelli che
vuole e li lancia (`POST /v1/run`). Agentico è il lato app di questa meccanica: definisce i pacchetti, li porta sul
runner, mostra il catalogo con lo switch Attivo, decide dove gira un lancio e tiene sessioni, risultati e registro.

### Decisioni dell'utente (11/12/2026)

- **Il runner non è obbligatorio.** Gli agenti e i tools dell'app girano nell'app (browser, server, cloud function) come
  oggi. Il runner serve per i pacchetti di altre app, per il lavoro in background e per il lavoro che l'app manda in
  differita.
- **Le app definiscono agenti e tools con le interfacce di Agentico** e li registrano in Agentico come proprietarie
  (`<app>/<nome>`). Agentico li porta sul runner alla connessione e a ogni deploy.
- **Una sola versione per pacchetto**; la coerenza la garantisce l'app, che registra sempre il suo insieme.
- **Agnostici sui dati**: un pacchetto riceve i dati nell'ingresso e dà un'uscita che l'app applica con le sue
  destinazioni (`resultDestination`), dopo l'approvazione se serve.
- **Catalogo condiviso, Attivo per organizzazione**: le pagine Sotto agenti e Tools elencano i pacchetti dell'app e
  quelli del runner, con il proprietario; lo switch **Attivo** sta nel dettaglio. Quelli dell'app nascono attivi,
  quelli di altre app no. Lo stato lo tiene Agentico; il runner ne ha una copia.
- **Scollegare un runner** toglie tutti i pacchetti dell'app, anche se altre app li usano.
- **Tools in Node e Python.** **Le sessioni le tiene Agentico.**

### Scope

1. **Definire un pacchetto.** `defineAgentPackage` e `defineToolPackage` (dominio, TypeScript puro), con lo stesso
   manifest del runner (`agentico.json`): un agente `model` è la parte che ragiona (istruzione per comando, schemi di
   ingresso e uscita, default di modello e soglia), da `AgentSpec` del registro o scritto a mano; un tool dichiara
   runtime, comando, schemi, effetto, rete, `config`, timeout e i suoi file (il bundle che la build dell'app produce).
   Un sotto agente del browser può indicare il pacchetto che ragiona per lui: la raccolta dei dati e la destinazione
   restano sue.
2. **Impacchettare** (server): `packPackage(definizione) → { archive, digest }`, tar in gzip con `agentico.json` alla
   radice e l'impronta canonica identica a quella del runner (`sha256` delle righe `<percorso>\0<sha256>\n` ordinate).
3. **Registrare** (server, con la chiave di piattaforma del runner, che vive solo nei segreti):
   - alla connessione di un runner e all'avvio del server dopo un deploy: `syncPackages` confronta le impronte con
     `GET /v1/packages`, manda solo quelli cambiati, toglie quelli che l'app non dichiara più; l'esito (creati,
     sostituiti, uguali, rifiutati con i problemi) nel registro;
   - allo scollegamento: `DELETE /v1/packages` prima di revocare la chiave;
   - la chiave di piattaforma deve essere legata all'app (`app` al pairing); una chiave di prima, senza app, dà un
     avviso nella pagina del runner e nessuna registrazione.
4. **Chiavi dei namespace**: i permessi nuovi `packages:tenant` e `run` per le chiavi che Agentico crea; quelle già
   esistenti si rifanno alla prima sincronizzazione (la vecchia revocata dopo che la nuova funziona).
5. **Attivo per organizzazione.** Documento `agentico_package_activation` per organizzazione (solo le scelte diverse
   dal default). Regole:
   - default: attivi i pacchetti dell'app, non attivi quelli di altre app;
   - lo cambia l'admin dell'organizzazione, nel dettaglio, con Salva solo se cambia;
   - attivare un agente attiva i tools che usa; disattivare un tool usato da un agente attivo chiede conferma e
     disattiva anche l'agente;
   - un tool con `config` si attiva dopo averla data, nel suo dettaglio: i valori vanno al runner
     (`setToolConfig`) e Agentico non li tiene; la pagina mostra solo quali campi sono dati;
   - a ogni cambio e a ogni sincronizzazione Agentico manda al runner l'elenco (`setTenantPackages`).
6. **Pagine Sotto agenti e Tools**: i pacchetti dell'app e quelli del runner collegato, badge del proprietario, colonna
   o badge "non attivo", stato `broken` con il motivo, un tool Python senza runner segnalato ("serve un runner").
   Un pacchetto non attivo non compare in chat né nelle Pagine e non si chiama via MCP con le chiavi
   dell'organizzazione.
7. **Dove gira un lancio**: un pacchetto di un'altra app sempre sul runner; uno dell'app dove dice il progetto
   (impostazione di oggi, CR-047: Cloud o un runner). Il codice dell'app può mandare un singolo lancio su un runner
   (`where: <runner>`), ad esempio un lavoro lungo o da finire in background. Il lancio sul runner diventa un
   `AgentRun` come gli altri (esito, usage, costi, registro, coda Da rivedere); l'app applica l'uscita con la sua
   destinazione.
8. **MCP** (CR-053): il catalogo comprende i pacchetti attivi sul runner per l'organizzazione della chiave; una
   chiamata a un pacchetto che non gira sul server diventa un `POST /v1/run`. Le scritture restano in coda Da rivedere.
9. **Client**: `@llmnative/runner` ^2.7.0.

### Fuori scope

- Agenti `harness`, lanci asincroni, approvazioni sul runner (R2), workflow e dispatcher (R3).
- Spostare gli agenti del CMS (P1, CR a parte nel CMS).

### Decise il 11/12/2026 (dopo l'apertura)

1. L'app dichiara agenti e tools nel suo codice; quando si collega un runner (e a ogni deploy) li invia al runner,
   che li salva e li registra. L'invio parte dal server dell'app, che ha la chiave del runner; per un'app che definisce
   i suoi sotto agenti nel browser (il CMS), la build ne produce i pacchetti per il server.
2. Di default un agente dell'app gira dove dice il progetto (Cloud o runner), senza impostazioni sull'agente. Per un
   caso specifico l'app può mandare un lancio su un runner (`where` sul lancio).

### Criteri di accettazione

- [x] AC1 — Collegando un runner, i pacchetti dell'app arrivano sul runner; un nuovo deploy manda solo quelli cambiati e
  toglie quelli non più dichiarati; scollegando, spariscono tutti quelli dell'app.
- [x] AC2 — Sotto agenti e Tools mostrano i pacchetti dell'app e di altre app con il proprietario; quelli dell'app sono
  attivi per default, gli altri no; lo switch nel dettaglio li cambia per l'organizzazione e il runner lo rispetta.
- [x] AC3 — Un tool con configurazione si attiva solo dopo averla data; i valori non sono mai in Agentico né nella pagina.
- [x] AC4 — Un agente di un'altra app, attivo, gira sul runner da chat o da un lancio, e la destinazione dell'app applica
  l'uscita; un agente dell'app gira dove dice il progetto, e un lancio con `where` va sul runner indicato.
- [x] AC5 — Via MCP, una chiave di un'organizzazione vede e chiama i pacchetti attivi per lei, non gli altri.
- [x] AC6 — Un'app senza runner funziona come prima.

### Stato dell'implementazione (11/12/2026)

- Dominio `runnerPackages.ts` (`defineToolPackage`, `defineAgentPackage`, `agentPackageOf`, `isActive`); server
  `packing.ts` (tar in gzip, impronta del runner) e `packages.ts` (sincronizzazione alla connessione, al primo uso dopo
  l'avvio e con `POST packages/sync`; rimozione allo scollegamento; Attivo per organizzazione; configurazione passata
  al runner; lancio come `AgentRun`); chiavi dei namespace con `packages:tenant` e `run`, quelle vecchie rifatte al
  primo 403; `where` sul lancio; MCP con i pacchetti attivi di altre app (`<app>.<nome>`).
- Pagine Sotto agenti e Tools: sezione *Sul runner* con app, versione, stato; dettaglio con lo switch Attivo, la
  configurazione (campi password per i segreti, solo quali sono dati) e la conferma per i tools usati da agenti attivi.
- Test: `tests/server/packages.test.ts` (runner finto condiviso da due app), `tests/unit/packagesSection.test.tsx`.
- AC4 in parte: un agente di un'altra app gira sul runner da un lancio (`POST packages/run`, MCP) e un agente
  dell'app con `where`; **manca la chat** (i pacchetti di altre app non sono ancora offerti come sotto agenti nella
  chat): CR-055. I sotto agenti del browser del CMS sono codice e non diventano pacchetti (P1). Il container dei tools va
  provato su un runner vero con Docker.

---

## CR-053 — Endpoint MCP dell'app

**Stato:** 🔄 in progress
**Priorità:** Alta
**Dipende da:** CR-052

### Motivazione

La pagina MCP (CR-052) decide chi vede e chiama cosa; serve il server MCP che risponde a quell'indirizzo.

### Decisioni dell'utente (11/12/2026)

- **Catalogo del server**: l'endpoint espone, e la pagina MCP elenca, solo ciò che gira sul server di Agentico: gli
  agenti del registro (un tool MCP per comando, `<agente>__<comando>`) e i tools dell'app in `agents.tools`. Un'app i
  cui sotto agenti girano nel browser (il CMS) non espone nulla finché non porta qualcosa sul server.
- **Organizzazione sulla chiave**: una chiave può nascere con un'organizzazione (i suoi lanci lavorano lì: dati, budget,
  chiavi dei modelli, registro); senza, e per l'accesso pubblico, a livello di app.
- **Scritture in coda Da rivedere**: un tool che scrive, chiamato direttamente o da un agente, non parte: entra nella coda
  come `needs-approval` (la risposta MCP lo dice, con l'id); approvato, si applica come per i trigger.

### Scope

1. `createMcpEndpoint`: JSON-RPC 2.0 su HTTP (Streamable HTTP, risposta JSON, nessuno stream) a `<basePath>/mcp` con
   l'opzione `mcpApp`; `initialize` (versioni 2025-06-18, 2025-03-26, 2024-11-05), `ping`, `tools/list`,
   `tools/call`; una notifica → 202; GET → 405. `Authorization: Bearer agx_…` (chiave ignota, scaduta, revocata → 401);
   senza chiave l'accesso pubblico se attivo, altrimenti 401.
2. Il catalogo del server nella pagina (`GET mcp-access` dà `catalog` e `organizations`); il server toglie chi scrive
   dall'accesso pubblico e l'endpoint non lo apre comunque. Un agente scrive se ha la memoria in scrittura o un tool che
   scrive.
3. Chiave: `organization` facoltativa, tra quelle che l'app conosce (`tenants`). `AgentRunRequest.options.holdWrites`
   (solo dal server): le scritture aspettano una persona qualunque sia la regola del progetto.
4. CMS: `mcpApp` e `mcpUrl` (l'indirizzo pubblico della funzione).

### Criteri di accettazione

- [x] AC1 — Una chiave vede e chiama solo il suo insieme; senza chiave solo i lettori pubblici.
- [x] AC2 — Una scrittura via MCP aspetta nella coda Da rivedere dell'organizzazione della chiave e si applica all'approvazione.
- [x] AC3 — Pubblicata, CMS con `mcpApp` e `mcpUrl` in produzione.
- [ ] AC4 — La chiave del runner limitata ai tools dell'agente del lancio (dopo che un lancio interno usa l'endpoint).

---

## CR-052 — Pagina MCP: accesso pubblico e chiavi del server MCP dell'app

**Stato:** ✅ done
**Priorità:** Alta
**Dipende da:** CR-049, CR-050

### Motivazione

Il prototipo ha nel gruppo App la pagina MCP: il server MCP dell'app (uno solo, per tutte le sue organizzazioni,
§6.6.2) e chi lo raggiunge. Agentico decide chi vede e chiama cosa; le chiamate arrivano al codice dell'app.

### Scope

1. Modello (`domain/mcpAccess`): l'accesso pubblico `{ enabled, subagents, tools }` e le chiavi `{ id, name, kind
   (runner | ide | app | altro), subagents, tools, expiresAt | null, createdAt, createdBy, lastUsedAt? }`.
2. Server: un documento per app (`agentico_mcp_access`); `GET mcp-access` per tutti (con l'indirizzo, `mcpUrl`
   dell'host o `<origine><basePath>/mcp`, ed `editable`); `PUT mcp-access/public`, `POST|PUT|DELETE
   mcp-access/keys[/id]` solo la piattaforma (l'admin di Agentico). La chiave (`agx_…`, 32 byte casuali) è data una
   volta sola nella risposta della creazione (`no-store`, mai nei log); si tiene solo l'impronta sha256. La revoca
   toglie il record. `server.verifyMcpKey(app, key)` per l'endpoint: la chiave scaduta, revocata o di un'altra app non
   apre nulla; l'ultimo uso si scrive al più una volta al minuto.
3. Pagina MCP (gruppo App, con il backend): scheda del server (indirizzo, Copia, quanti sotto agenti e tools, quanti
   scrivono), tabella Accessi (Chiunque senza chiave, Chat di Agentico interna, le chiavi), "+ Chiave"; modale
   dell'accesso pubblico (Attivo, due elenchi con "Tutti", chi scrive è spento e bloccato), modale della chiave (nome,
   che cos'è, i due elenchi, scadenza, revoca nella zona pericolosa), la chiave mostrata una volta con "Copia la chiave".
   Salva solo con modifiche. Sotto agenti e Tools: colonna e sezione "Su MCP".
4. Un sotto agente scrive se usa un tool che scrive.

Decisioni: la chiave è casuale e si tiene la sua impronta (non un JWT): la revoca è togliere il record, e la pagina dice
"Agentico ne tiene solo l'impronta". Il catalogo (sotto agenti e tools) è quello registrato nel browser; il server non
lo conosce, per cui il divieto di rendere pubblico chi scrive lo fa la pagina e lo ripete l'endpoint alla chiamata.
L'endpoint MCP (`initialize`, `tools/list`, `tools/call`) e la chiave del runner limitata al lancio sono una CR
successiva.

### Criteri di accettazione

- [x] AC1 — Accessi sul server: chiave data una volta, tenuta per impronta, scadenza e revoca; solo la piattaforma modifica.
- [x] AC2 — Pagina MCP come il prototipo, Salva solo con modifiche; "Su MCP" in Sotto agenti e Tools.
- [x] AC3 — Pubblicata e in produzione sul CMS (0.62.0).

---

## CR-051 — Una pagina ha più percorsi

**Stato:** ✅ done
**Priorità:** Alta
**Dipende da:** CR-050

### Motivazione

Una pagina può avere più percorsi (l'elenco e l'editor dei componenti, per esempio): un sotto agente legato alla pagina
vale su tutti, senza ripetere la regola. Decisione dell'utente (11/12/2026): più percorsi, un solo contesto; senza alias.

### Scope

1. `AgenticoPageRule.patterns: string[]` (almeno uno) al posto di `pattern`. La pagina vale se uno corrisponde; il primo
   che corrisponde dà i gruppi; un gruppo con nome di un altro percorso della pagina è vuoto nel contesto.
2. `validateAgenticoRouting`: `missing-pattern`; `cleanRoutingChanges` vuole `patterns`. Il server, leggendo le Pagine
   salvate, scarta una regola senza `patterns` (nessun alias).
3. Modale della pagina: i percorsi sono un `Repeat`; la tabella e "Dove" dei sotto agenti li mostrano tutti.
4. CMS: i componenti della Library e di un sito diventano una pagina ciascuno, con elenco ed editor.

### Criteri di accettazione

- [x] AC1 — Una pagina con più percorsi vale su ognuno, con il contesto dai gruppi del percorso che corrisponde.
- [x] AC2 — Modale con i percorsi in un `Repeat`, Salva solo con modifiche.
- [x] AC3 — CMS migrato e in produzione; playbook e CRM sulla nuova versione.

---

## CR-050 — Le regole di pagina offrono i sotto agenti, e "Tutte le altre pagine"

**Stato:** ✅ done
**Priorità:** Alta
**Dipende da:** CR-023

### Motivazione

Nel prototipo la pagina Pagine è la tabella delle regole: ognuna ha un nome, un percorso, il contesto per il modello e i
sotto agenti che la chat offre lì; l'ultima riga, "Tutte le altre pagine", vale quando nessuna regola corrisponde, con il
suo contesto e i suoi sotto agenti. In Agentico invece ogni sotto agente aveva i suoi percorsi (`paths`), separati dalle
regole: due elenchi di espressioni regolari da tenere allineati. Decisione dell'utente (10/12/2026): il modello del
prototipo, senza alias legacy, con la migrazione dei verticali; il box "Prova un percorso" non c'è (una pagina di
playground a parte).

### Scope

1. `AgenticoPageRule.subagents` (id, in ordine) e `AgenticoRouting.fallback` / `AgenticoRoutingChanges.fallback`
   (`AgenticoFallbackPage { context?, subagents? }`). Su un percorso la chat offre i sotto agenti della prima regola che
   corrisponde, altrimenti quelli della regola finale, che dà anche il contesto (`{path}`).
2. Via `AgenticoSubagentRouting.paths` e `matchesAnyPath`: un sotto agente che nessuna regola nomina non è offerto (solo
   una chat a lui ristretta). `cleanRoutingChanges` toglie i `paths` salvati. Senza routing (nessun `route`) resta tutto
   offerto.
3. `rulesOfferingSubagent`, `offerSubagentOn`, `FALLBACK_RULE_ID`: la stessa relazione letta e scritta dal lato del sotto
   agente. `validateAgenticoRouting`: un sotto agente sconosciuto o solo ancorato in una regola è un avviso.
4. Pagina Pagine come il prototipo: tabella (trascina per l'ordine; Regola, Contesto, Sotto agenti in chat) e "Tutte le
   altre pagine" in fondo; la modale con Nome, Percorso, Contesto, Sotto agenti offerti in chat, la zona pericolosa
   (elimina una regola aggiunta, ripristina una cambiata); una regola nuova va in fondo, id dal nome. Salva solo con
   modifiche.
5. Sotto agenti: "Dove è offerto in chat" diventa uno switch per regola (e per "Tutte le altre pagine"); la colonna Dove e
   la scheda Chat elencano le regole.
6. Migrazione del CMS (unico verticale con un routing: i percorsi dei sotto agenti diventano regole); playbook e CRM solo la
   dipendenza.

### Criteri di accettazione

- [x] AC1 — Su un percorso sono offerti i sotto agenti della sua regola, o della regola finale; `paths` non esiste più.
- [x] AC2 — Pagina Pagine e "Dove" dei sotto agenti come il prototipo, Salva solo con modifiche.
- [x] AC3 — CMS migrato e in produzione; playbook e CRM sulla nuova versione.

---

## CR-049 — Un tool è una CLI: ingresso, uscita ed effetto dichiarati

**Stato:** ✅ done (0.59.0 pubblicata il 10/12/2026; verticali migrati)
**Priorità:** Alta
**Dipende da:** CR-048

### Motivazione

I tool sono di fatto delle CLI (argomenti in ingresso, codice deterministico), ma solo l'ingresso era dichiarato: l'uscita
no (il browser) o facoltativa (il server), l'effetto solo sul server. La pagina Tools del prototipo mostra effetto,
parametri e risultato. Decisione dell'utente (10/12/2026): il contratto di un tool come quello di una CLI, obbligatorio,
senza alias, con la migrazione dei tre verticali.

### Scope

1. `AgentTool`: `outputSchema` (Zod) ed `effect` obbligatori; `AgentServerTool`: `outputSchema` obbligatorio.
2. L'uscita di un tool è validata su ogni percorso (harness, chat, gate del server, scritture approvate): fuori contratto è
   un errore del tool, mai dato al modello. Un tool senza contratto è rifiutato alla creazione (browser) e all'avvio del
   server.
3. `renderToolCli`: l'help del tool come CLI, dai suoi schemi.
4. Pagina Tools come il prototipo: ricerca, filtro per effetto, tabella; la modale con parametri, risultato, chi lo usa
   (switch), l'help CLI.
5. Migrazione di CMS, playbook e CRM Consuletica.

### Criteri di accettazione

- [x] AC1 — Senza uscita o effetto un tool non compila ed è rifiutato a runtime; un'uscita fuori contratto è un errore.
- [x] AC2 — L'help CLI di un tool viene dai suoi schemi.
- [x] AC3 — Pagina Tools come il prototipo.
- [x] AC4 — CMS, playbook e CRM Consuletica migrati, con i loro test verdi (CMS master ca5f1a3 e function in produzione; playbook main c502aa4; CRM PR #444 in develop).

---

## CR-048 — Il contratto di un comando è ingresso e uscita: `outputSchema` obbligatorio

**Stato:** ✅ done (0.58.0 pubblicata il 10/12/2026; verticali migrati)
**Priorità:** Alta
**Dipende da:** CR-035

### Motivazione

CR-035 e l'architettura (§3.1) dicono che il contratto di un sotto agente è compatibile con MCP: nome, `inputSchema`,
`outputSchema`. Nel codice `outputSchema` era rimasto facoltativo, e i sotto agenti del browser descrivevano l'uscita solo
a parole (`describeOutput`): il pannello non poteva mostrarla. Decisione dell'utente (10/12/2026): obbligatorio subito,
senza alias né versioni legacy, con la migrazione dei tre verticali (CRM Consuletica, CMS, playbook).

### Scope

1. `SubagentCommand.outputSchema` (Zod) e `AgentSpecCommand.outputSchema` (`AgentSchema`) obbligatori; `checkAgentSpec`
   rifiuta un comando senza; `subagentSpec` lo porta sempre nella scheda.
2. La finestra di un sotto agente mostra i campi dell'uscita come quelli dell'ingresso (niente ripiego in prosa).
3. Migrazione dei verticali alla 0.58.0: ogni comando dichiara lo schema del suo risultato.
4. Niente soglie dell'organizzazione (`AgentBudgets.thresholds` tolto): le soglie sono del progetto (CR-047);
   `budgets.set` le rifiuta; un record che le ha ancora le sposta una volta sui progetti con un budget.

### Criteri di accettazione

- [x] AC1 — Senza `outputSchema` un comando non compila (browser) ed è rifiutato (server).
- [x] AC2 — Il pannello mostra i campi dell'uscita.
- [x] AC3 — CMS, playbook e CRM Consuletica migrati, con i loro test verdi (CMS master 5035762 e function in produzione; playbook main 91b7cd3; CRM PR #443 in develop).

---

## CR-047 — Progetti come il prototipo: dove gira, memorie, budget e soglie per progetto; via la pagina Budget

**Stato:** 🔄 in progress (0.56.0 pubblicata il 10/12/2026; resta la prova a occhio)
**Priorità:** Alta
**Dipende da:** CR-041, CR-043, CR-046
**Piano:** prototipo `docs/agentico-ui.html` (`projects`, `projectModal`, `projectModelsTable`)

### Motivazione

L'utente ha chiesto la pagina Progetti come il prototipo e di togliere la pagina Budget, perché i budget si gestiscono
dai progetti. Decisione del 10/12/2026: le soglie di avviso diventano di ciascun progetto, con un default (80%) dalla
configurazione del server; al 100% l'avviso parte sempre (lì i trigger si fermano). I limiti per chiave restano nella
modale della chiave in Connessioni, gli avvisi in Panoramica, la valuta in cima a Progetti; le tariffe di ripiego
escono dall'interfaccia (restano al default).

### Scope

1. **Scheda per progetto** (`agentico_project_settings`, chiave `organizzazione/progetto`): `where` (un runner che
   l'organizzazione può usare, o `cloud`), `memory` (memoria e namespace in cui scrive), `reads` (namespace in sola
   lettura). `PUT /projects/settings` per gli admin; `GET /projects` dà `places` e `usable` (runner e memorie che
   l'organizzazione può usare); `GET /projects/runners/:id` legge modelli e default dell'organizzazione su quel runner.
2. **Routing**: la chat di un progetto va sul suo runner, con una chiave dell'organizzazione lì (`NamespaceRecord.keys`),
   senza spostare l'organizzazione; scollegando il runner la chiave si revoca e il progetto torna al runner
   dell'organizzazione. Su Cloud la chat resta sul runner dell'organizzazione (gli agenti usano sempre le chiavi Cloud).
3. **Memoria**: `/me`, `/memory` e il contesto dei lanci usano il namespace del progetto; la ricerca cerca anche in
   quelli in sola lettura (ordinati per punteggio, il namespace nei metadati); la scrittura solo nel suo.
4. **Soglie**: `budgets.projectThresholds` per progetto; `activity.thresholds` nelle opzioni del server (default
   `[80]`); il 100% sempre; `budgets.get` dà `defaultThresholds`.
5. **UI**: tabella (Progetto, Dove gira con il default, Memoria con le letture, Budget del mese con la barra, 30 giorni,
   freccia); la riga apre la modale (Dove gira a schede con "attuale", Modelli del progetto con badge Default e
   l'origine, Memoria di lavoro e In sola lettura con le intestazioni per memoria, Budget mensile, Avvisa al,
   Ripristina). Valuta sopra la tabella; i default dell'organizzazione sotto. Memoria: colonna "Usato da".
6. **Via la pagina Budget** (`AgenticoBudgets`, `AgenticoProjectBudgets`, `AgenticoProjectEditor`); export nuovo
   `AgenticoProjects`.

### Criteri di accettazione

- [x] AC1 — La chat di un progetto messo su un altro runner va lì; gli altri progetti restano su quello dell'organizzazione.
- [x] AC2 — Memoria di lavoro e memorie in lettura: `/memory` scrive nella sua, la ricerca le usa tutte.
- [x] AC3 — Un progetto senza soglie avvisa all'80% (o a quelle del server) e sempre al 100%; con le sue, a quelle.
- [x] AC4 — Pagina Progetti e modale come il prototipo; niente pagina Budget; "Usato da" in Memoria.
- [x] AC5 — Test, typecheck e build verdi (53 file, 284 test).
- [ ] AC6 — Pubblicata e provata nel CMS.
- [x] AC7 — (0.56.1) La modale elenca anche i sotto agenti dell'app; la scelta del progetto (modello ed effort) arriva
  al browser in `/me` e il runner la applica alla chat e a ogni sotto agente. Via i default dell'organizzazione.

---

## CR-045 — Il nome del runner segue l'indirizzo finché non lo scegli

**Stato:** 🔄 in progress (0.54.0 pubblicata il 9/12/2026; resta la prova nel CMS)
**Priorità:** Bassa
**Dipende da:** CR-042

### Motivazione

Alla prova (9/12/2026) l'utente voleva il nome compilato dall'indirizzo. Scelta la via di mezzo: il nome segue
l'indirizzo finché non se ne sceglie uno, così due runner restano riconoscibili e un cambio d'indirizzo non lo perde.

### Criteri di accettazione

- [x] AC1 — Un nome mai scelto (vuoto o l'host dell'indirizzo) segue il nuovo indirizzo; uno scelto resta; vuoto torna all'indirizzo.
- [x] AC2 — Nella scheda il campo è vuoto con l'indirizzo come suggerimento; Salva solo se cambia.
- [x] AC3 — Test, typecheck e build verdi (52 file, 282 test).
- [ ] AC4 — Provata nel CMS.

---

## CR-044 — Scollegare un runner anche con workspace sopra

**Stato:** 🔄 in progress (0.53.0 pubblicata il 9/12/2026; resta la prova nel CMS)
**Priorità:** Media
**Dipende da:** CR-043

### Motivazione

Alla prova (9/12/2026) il runner non si poteva scollegare: un workspace ci lavorava e non c'era modo di spostarlo
(un solo runner, il Cloud per progetto non ancora disponibile). Con CR-043 un workspace senza runner ha un errore
esplicito: scollegare è sicuro, basta dirlo.

### Scope

1. `fleet.remove` non rifiuta più un runner con namespace: li libera (chiave sul runner revocata, segreto tolto,
   `runnerId` tolto) e dimentica le chat avviate lì; un proprietario che lascia un runner condiviso libera il suo.
2. La zona pericolosa non è più bloccata: descrizione e conferma nominano i progetti che resteranno senza runner.

### Criteri di accettazione

- [x] AC1 — Scollegato un runner usato, il workspace ha `hasRunner: false` e la chat risponde `no-runner`.
- [x] AC2 — Test, typecheck e build verdi (52 file, 282 test).
- [ ] AC3 — Provata nel CMS.

---

## CR-043 — Runner senza predefinito né svuotamento: un workspace senza runner ha un errore esplicito

**Stato:** 🔄 in progress (0.51.0 pubblicata il 9/12/2026; resta la prova nel CMS)
**Priorità:** Media
**Dipende da:** CR-042

### Motivazione

Alla prova della scheda del runner (9/12/2026) l'utente ha chiesto di togliere i due switch "Predefinito per i namespace
senza runner" e "In svuotamento": non sono nel prototipo e nascondono la configurazione. Un workspace senza runner non
deve finire in silenzio su quello predefinito: deve fallire con un errore esplicito, così lo si imposta.

### Scope

1. Il server non ha più `isDefault` né `draining` sui runner (record, voce delle pagine, `PATCH /runners/:id`); i
   documenti che li hanno ancora li ignora.
2. `fleet.route`: una chat in corso resta sul suo runner; le altre richieste vanno sul runner a cui il namespace è
   assegnato; senza, sul primo runner che il namespace possiede (assegnato allora); altrimenti `409 no-runner`. Un
   runner della piattaforma si usa solo assegnato (Progetti). `hasRunnerFor` segue la stessa regola.
3. La scheda del runner perde i due switch e i badge "Predefinito"/"In svuotamento"; Connessioni mostra un avviso quando
   il workspace non ha un runner; in Progetti la voce vuota è "Nessun runner"; la chat traduce `no-runner` in un
   messaggio che dice di assegnarne uno.

### Criteri di accettazione

- [x] AC1 — Niente switch né badge di predefinito e svuotamento; `PATCH` non li accetta più.
- [x] AC2 — Un namespace non assegnato riceve `409 no-runner` anche se esiste un runner della piattaforma; assegnato
  in Progetti, lavora.
- [x] AC3 — Connessioni avvisa quando non c'è un runner; la chat lo dice con parole sue.
- [x] AC4 — Test, typecheck e build verdi (52 file, 281 test).
- [ ] AC5 — Pubblicata e provata nel CMS.

---

## CR-042 — Connessioni come il prototipo: schede di runner e Cloud, default modello+effort, + Provider a icona

**Stato:** ✅ rilasciata (0.50.0); la prova a occhio è nell'uso del pannello, rifatto dalle CR successive e visto nello studio (chiusa il 31/12/2026)
**Issue:** [#42](https://github.com/sherpadvisorylab/llmnative-agentico/issues/42)
**Priorità:** Alta
**Dipende da:** CR-040, CR-041
**Piano:** `docs/architettura-agentico.md` §6.4; prototipo `docs/agentico-ui.html` (`connections`, `runnerModal`, `defaultsModal`, `defaultEditor`, `modelPicker`)

### Motivazione

Alla prova nel CMS (9/12/2026) l'utente ha chiesto di implementare le Connessioni come il prototipo, pagina per pagina.
Oggi la scheda del runner si apre con una matita e mescola stato, switch e default per abbonamento; il Cloud non ha una
scheda né un default; "+ Provider" è un bottone con bordo e testo.

### Scope

1. **"+ Provider" solo icona**, senza bordo e senza testo, in ogni sezione (I miei abbonamenti, Cloud, runner); niente
   "+ Harness". I miei abbonamenti restano senza scheda e offrono tutti i provider (come oggi).
2. **Tendina combinata modello+effort** (come `modelPicker` del prototipo): i modelli raggruppati per provider, sotto
   l'effort (Del modello, Basso, Medio, Alto, Massimo); composta con `Dropdown`/`DropdownSection` del framework.
3. **Cloud**: il titolo apre la scheda "Cloud" con il modello e l'effort di default (salvati con Salva); le schede dei
   provider aprono le chiavi; il piede mostra il default. Il default del Cloud è nuovo sul server (per organizzazione).
4. **Runner come il prototipo**: il titolo apre la scheda (niente matita) con stato e versione, nome, indirizzo
   modificabile, modello ed effort di default, l'aggiornamento solo se c'è una versione nuova (o uno in corso: niente
   box di riuscita), la zona pericolosa "Scollega il runner" (bloccata se ci gira un progetto), Annulla e Salva. Il
   piede della sezione mostra il default. Il default è uno per runner (sul runner: il provider del modello scelto).
5. L'uso dei default nei lanci degli agenti (il modello dell'agente che su quel runner non c'è) arriva con la CR dei
   Progetti, dove il progetto sceglie runner o Cloud.

### Criteri di accettazione

- [x] AC1 — "+ Provider" è un'icona senza bordo in ogni sezione; niente "Harness".
- [x] AC2 — La scheda del Cloud salva modello ed effort di default; il piede li mostra.
- [x] AC3 — La scheda del runner ha nome, indirizzo, default, aggiornamento solo se serve, Scollega; Salva salva tutto.
- [x] AC4 — La tendina combinata sceglie modello ed effort insieme.
- [x] AC5 — Test, typecheck e build verdi (52 file, 280 test).
- [ ] AC6 — Prova a occhio nel CMS.

---

## CR-041 — Progetti: la riga apre il progetto, budget e modelli in una finestra

**Stato:** ✅ rilasciata (0.49.0); la prova a occhio è nell'uso del pannello, rifatto dalle CR successive e visto nello studio (chiusa il 31/12/2026)
**Issue:** [#41](https://github.com/sherpadvisorylab/llmnative-agentico/issues/41)
**Priorità:** Media
**Dipende da:** CR-037 (budget dei progetti), CR-038 (modelli di un progetto)
**Piano:** `docs/architettura-agentico.md` §6.8

### Motivazione

Alla prova nel CMS (9/12/2026) l'utente ha chiesto che in Progetti la riga di un progetto si apra con un clic e che le
due finestre di un progetto (il budget del mese e i modelli degli agenti) diventino una sola.

### Scope

1. **Riga cliccabile**: in Progetti il clic sulla riga apre il progetto; le due icone (modelli, budget) non ci sono
   più.
2. **Una finestra per il progetto** ("Progetto · nome"): in alto il budget del mese (speso, barra, campo nella valuta
   dell'organizzazione), sotto i modelli della chat e di ogni agente, con un solo Salva che scrive ciò che è cambiato.
   Senza le route dei modelli resta solo il budget.

### Criteri di accettazione

- [x] AC1 — Il clic sulla riga di un progetto apre "Progetto · nome" con budget e modelli.
- [x] AC2 — Salva scrive il budget (in USD) e i modelli; un budget non valido non salva nulla.
- [x] AC3 — Test aggiornati, typecheck e build verdi (51 file, 277 test).
- [ ] AC4 — Prova a occhio nel CMS.

---

## CR-040 — Connessioni con una sola esperienza: I miei abbonamenti, Cloud e runner

**Stato:** ✅ rilasciata (0.48.0); la prova a occhio è nell'uso del pannello, rifatto dalle CR successive e visto nello studio (chiusa il 31/12/2026)
**Issue:** [#40](https://github.com/sherpadvisorylab/llmnative-agentico/issues/40)
**Priorità:** Alta
**Dipende da:** CR-039; runner 2.6.2 (`RunnerAccounts` senza cornice)
**Piano:** `docs/architettura-agentico.md` §6.4

### Motivazione

Alla prova nel CMS (9/12/2026) l'utente ha trovato fuorviante Connessioni: la stessa cosa (aggiungere un account di un
fornitore) si presenta in tre modi. "+ Harness" sul runner e "+ Provider" sul Cloud; la modale dei miei abbonamenti si
chiama "Runner" e ha un riquadro con titolo, testo e nota che il Cloud non ha; i miei abbonamenti offrono solo gli
abbonamenti, non le chiavi a consumo; la scheda del runner mescola stato, switch poco chiari e account, e l'URL non si
cambia.

### Scope

1. **Una sola esperienza**: ogni sezione (I miei abbonamenti, Cloud, un runner) ha il titolo, un solo "+ Provider", le
   schede dei provider collegati e il predefinito; il titolo e le schede aprono la stessa modale, con il titolo della
   sezione e la griglia del Cloud (Abbonamenti, A consumo), senza riquadri in più (`RunnerAccounts` senza cornice,
   runner 2.6.2).
2. **Chiavi a consumo personali** (decisione dell'utente, 9/12/2026): i miei abbonamenti offrono anche le chiavi a
   consumo (il runner le usa prima di quelle del workspace; le paga la persona, fuori dai budget dell'organizzazione).
3. **Runner con "Modifica"**: una matita sul titolo apre le impostazioni del runner (URL, aggiornamento, Coolify,
   predefinito e svuotamento spiegati, Scollega); il corpo della sezione mostra i provider come il Cloud. Gli account
   del workspace stanno solo sul suo runner: sugli altri niente "+ Provider".
4. **URL di un runner**: si cambia; il server verifica con la chiave della piattaforma che al nuovo indirizzo risponda
   un runner, poi lo salva.

### Criteri di accettazione

- [x] AC1: I miei abbonamenti, Cloud e il runner del workspace hanno "+ Provider" e una modale con lo stesso aspetto e
  il titolo della sezione.
- [x] AC2: i miei abbonamenti offrono anche le chiavi a consumo.
- [x] AC3: la matita del runner apre le sue impostazioni; l'URL si cambia (rifiutato se lì non risponde un runner).
- [ ] AC4: prova a occhio nel CMS; testi en/it/de.

  AC1–AC3: `tests/unit/connectionsSettings.test.tsx` (la matita del runner, l'indirizzo), `tests/server/server.test.ts`
  (indirizzo nuovo: rifiutato se non è https o se lì non risponde il runner, poi salvato); runner 2.6.2 (`framed`);
  suite 51 file, 276 test.

---

## CR-039 — Pannello come il prototipo: intestazione, menu con icone, Panoramica e Connessioni

**Stato:** ✅ rilasciata (0.47.0); la prova a occhio è nell'uso del pannello, rifatto dalle CR successive e visto nello studio; la scelta del workspace resta il punto 6 della CR-037 (chiusa il 31/12/2026)
**Issue:** [#39](https://github.com/sherpadvisorylab/llmnative-agentico/issues/39)
**Priorità:** Alta
**Dipende da:** CR-037, CR-038
**Piano:** `docs/piano-riordino.md`, fase 7; disegno `docs/agentico-ui.html` (prototipo), `docs/architettura-agentico.md` §6.2, §6.3, §6.4, §6.7

### Motivazione

La CR-037 ha messo le schede nei gruppi del prototipo ma ha lasciato il loro contenuto com'era. Alla prova nel CMS
(8/12/2026) l'utente ha visto che il pannello non è quello del prototipo: titolo "Impostazioni" senza il contesto,
menu di solo testo e largo, Panoramica senza la tabella dei progetti, Connessioni come due riquadri che aprono modali
invece delle sezioni Abbonamenti, Cloud e runner.

### Scope

1. **Intestazione**: titolo "Agentico", sotto l'organizzazione e il progetto in cui si lavora ("Acme · progetto
   Sede di Milano"); la scelta del workspace quando chi guarda ne vede più d'uno (resto della CR-037, punto 6).
2. **Menu**: un'icona per voce, il numero da rivedere come badge, menu stretto separato dal contenuto da una linea,
   contenuto senza riquadro intorno.
3. **Panoramica**: i tre riquadri (attività di 30 giorni con i progetti, da rivedere, spesa del mese sul budget con la
   barra), "Da fare" con l'icona e "Rivedi" a destra, la tabella dei progetti (progetto con "qui", dove gira,
   attività, da rivedere, spesa sul budget del mese) che apre il progetto. Il server dà le attività per progetto.
4. **Connessioni a sezioni**: I miei abbonamenti (le schede dei provider con il numero di account); Cloud (le schede
   dei provider collegati, "+ Provider"); un blocco per runner con stato, versione, i progetti che ci girano, le schede
   delle sue sottoscrizioni e il predefinito; "Aggiungi un runner". Le schede aprono le modali di oggi.

Fuori scope: MCP (fase 6); dove sta "Budget e avvisi" (resta nel Workspace finché l'utente non decide).

### Criteri di accettazione

- [ ] AC1: il modale si chiama Agentico e mostra organizzazione e progetto; con più workspace c'è la scelta.
- [x] AC2: ogni voce del menu ha l'icona; Da rivedere ha il numero come badge.
- [x] AC3: la Panoramica ha i tre riquadri, Da fare e la tabella dei progetti con attività, da rivedere e spesa.
- [x] AC4: Connessioni mostra le sezioni Abbonamenti, Cloud e runner con le schede dei provider; le schede aprono le
  modali di oggi.
- [ ] AC5: prova a occhio nel CMS, chiaro e scuro, largo e stretto; testi en/it/de.

  AC2–AC4: `tests/unit/settingsPanel.test.tsx` (titolo, icone, tabella dei progetti), `activityViews`,
  `budgetsGuidelinesViews`, `connectionsSettings` aggiornati; suite 51 file, 275 test; typecheck, build, pack.
  AC1: titolo e contesto fatti; la scelta del workspace aspetta un'app che ne passi più d'uno.

Nel CMS (8/12/2026, provato dall'utente): menu fermo e scheda che scorre da sola (0.47.1); Panoramica, Attività e
Budget caricati dopo il server del CMS con `agents: {}` (prima rispondevano 404).

Annotazioni dell'utente (9/12/2026, 0.47.2): "+ Harness" solo sul runner del workspace, apre i suoi harness;
niente testo introduttivo; il piede di I miei abbonamenti rimanda a Workspace → Chat; glossario runner/harness/provider.

Trovato nel CMS: le schede finivano sotto il menu. Era il `Tab` del framework (`flex-col md:flex-row` battuto dal
`flex-col` del Tailwind del CMS): corretto nel framework (CR-161, 3.25.1) e nel CMS (`@source` del framework).

---

## CR-037 — Pannello nuovo: gruppi, Panoramica, Attività, Da rivedere e budget nelle impostazioni

**Stato:** 🔄 in progress (0.44.0 pubblicata il 7/12/2026; resta lo switch del workspace)
**Issue:** [#37](https://github.com/sherpadvisorylab/llmnative-agentico/issues/37)
**Priorità:** Alta
**Dipende da:** CR-036 (viste Attività, Da rivedere, Panoramica, Budget), framework 3.24.0 (`TabGroup`)
**Piano:** `docs/piano-riordino.md`, fase 7 (anticipata); `docs/architettura-agentico.md` §6.2, §6.3, §6.7, §6.8

### Motivazione

Le viste della CR-036 esistono solo come componenti che l'app monta nelle sue pagine: il CRM le ha messe nelle sue
Impostazioni, CMS e Playbook non le hanno. Il modale delle impostazioni ha ancora le schede orizzontali di §6.1, che
mescolano persona, progetto e organizzazione. Decisione dell'utente del 7/12/2026: le interfacce di controllo degli
agenti stanno in Agentico, e le app (CRM, CMS, Playbook) tolgono le loro copie e si agganciano lì. Questa CR fa il
pannello; la CR-038 sposta i dati sul server di Agentico; le CR delle app tolgono le copie.

### Scope

1. **Modale a gruppi** (§6.2) con `Tab` verticale e `TabGroup` del framework, a destra come oggi:
   - in cima, senza intestazione: **Panoramica**, **Attività** ("Le mie attività" per un membro), **Da rivedere** con
     il numero;
   - **Workspace · <organizzazione>**: Connessioni, Memoria, Progetti, Chat;
   - **App**: Sotto agenti, Tools, Pagine (MCP con la fase 6);
   - le schede dell'host (`tabs`) in fondo, come oggi. Ogni gruppo e ogni scheda solo a chi può usarli (tabella §6.2).
2. **Panoramica, Attività, Da rivedere** dentro il modale con `AgenticoOverview`, `AgenticoActivityView`,
   `AgenticoReviewQueue`; i link della Panoramica portano alla scheda giusta (Da rivedere filtrato, Progetti, budget).
3. **Budget nei Progetti** (§6.8): la griglia dei progetti mostra la spesa del mese sul budget (barra, "Al tetto"); la
   modifica del progetto ha il budget del mese; i limiti per chiave, le soglie e gli avvisi stanno in Connessioni
   (limite della chiave) e in una sezione Budget e avvisi del Workspace, con `AgenticoBudgets`.
4. **Valuta di visualizzazione del workspace** (decisione 7/12/2026): un admin dell'organizzazione sceglie valuta e
   cambio da USD (es. EUR 0,92); tutte le viste del pannello mostrano e scrivono gli importi in quella valuta, salvati
   sempre in USD (D1 della CR-036). Si legge dal server (CR-038): l'app non passa più `currency`.
5. **Aprire il pannello su una scheda**: `useAgenticoSettings().open(tab?)` e un link (`#agentico/<scheda>`) che l'app
   usa dalle sue pagine (es. la card della spesa nella dashboard del CRM).
6. **Switch del workspace** (§6.3) per chi vede più organizzazioni.

Fuori scope: MCP (fase 6); le linee guida e il Revisore nel pannello (si decidono a parte con l'utente); i dati che
oggi sono negli store delle app (CR-038).

### Compatibilità

Le schede di oggi restano con lo stesso contenuto, spostate nei gruppi. I componenti esportati restano (un'app li può
ancora montare). `currency` sulle viste resta come prop facoltativa, sopra il valore del server.

### Criteri di accettazione

- [x] AC1: il modale ha i gruppi e l'ordine di §6.2; un membro non vede Memoria e Progetti né le azioni di admin.
- [x] AC2: Panoramica, Attività e Da rivedere sono schede del modale, con il numero da rivedere; i link della
  Panoramica aprono la scheda giusta.
- [x] AC3: Progetti mostra spesa e budget del mese per progetto e li modifica (admin); soglie e avvisi in Budget e
  avvisi; i limiti per chiave in Connessioni.
- [x] AC4: dato EUR a 0,5, una spesa di 2 USD si vede come 1,00 € in ogni vista e un budget scritto 10 € si salva 20 USD.
- [x] AC5: `open('attivita')` e il link `#agentico/attivita` aprono il pannello su quella scheda.
- [x] AC6: prova a occhio in un'app vera (il CRM), chiaro e scuro, largo e stretto; testi en/it/de.

  AC1–AC5: `tests/unit/settingsPanel.test.tsx` (8 test); suite 45 file, 253 test; typecheck, build, pack.
  AC6: provato nel CRM in locale (emulatori, Agentico compilato al posto di quello di npm), Panoramica, Attività,
  Da rivedere, Connessioni, Progetti, Budget e avvisi, Sotto agenti, chiaro e scuro, 1440 e 390 px.

### Stato (7/12/2026)

Fatto: modale a gruppi; Panoramica, Attività, Da rivedere; budget per progetto in Progetti (`AgenticoProjectBudgets`);
Budget e avvisi; valuta dell'organizzazione con i budget (`AgentBudgets.currency`, data a ogni viewer da `GET overview`);
`open(tab)` e il link `#agentico/<tab>`, anche con la chat chiusa.

Trovato e corretto con la prova nel CRM:
- il modale si disegnava solo con la chat aperta: un link dell'app non lo apriva;
- la Panoramica della piattaforma che lavora in un'organizzazione (l'Admin del CRM) non aveva spesa né budget:
  difetto della 0.41–0.43, oggi in produzione nella sezione Panoramica delle Impostazioni del CRM.

Resta: lo switch del workspace (punto 6, per chi vede più organizzazioni: nessuna app oggi); i limiti per chiave
nella modifica di una connessione (oggi in Budget e avvisi); la tabella di Attività su schermo stretto scorre di lato.

---

## CR-038 — Sorgente unica sul server di Agentico: chiavi del Cloud, modelli del progetto, chat e pagine

**Stato:** 🔄 in progress (0.45.0 pubblicata il 7/12/2026; restano le migrazioni delle app)
**Issue:** [#38](https://github.com/sherpadvisorylab/llmnative-agentico/issues/38)
**Priorità:** Alta
**Dipende da:** CR-037
**Piano:** `docs/piano-riordino.md`, fasi 5 e 7; `docs/architettura-agentico.md` §3.4, §6.5, §6.6.1, §6.8;
ricognizione delle app del 7/12/2026 (sotto)

### Motivazione

Il pannello disegna già Connessioni, Chat e Pagine, ma molti dati stanno negli store delle app, che li passano ad
Agentico:
- chiavi dei provider del Cloud: nei segreti del CRM, in Secret Manager e Integrazioni del CMS, in Brain → Modelli
  di Playbook (`connections.store`);
- impostazioni delle chat per persona e regole delle pagine: in Firestore del CMS, nel CRM, nello studio;
- modello e ripiego per agente, soglia, tentativi e tetto dei ripieghi: nelle Impostazioni → Agenti del CRM;
- il cambio $→€: nelle Impostazioni del CRM.

Ogni app ha così una sua pagina per la stessa cosa. Decisione del 7/12/2026: la sorgente di verità è il server di
Agentico; le app registrano agenti, tools, organizzazioni e progetti e leggono da lì.

### Scope

1. **Chiavi del Cloud nei segreti di Agentico** (`backend.connections`), con il limite mensile e la spesa del mese per
   chiave (§6.8); la porta del modello dell'app le legge dal server di Agentico (`resolveConnection`), non dal suo store.
2. **Modelli del progetto** (§6.8, Progetti → modifica): una riga per la chat e una per ogni sotto agente con
   modello, ripiego, effort e — decisione 7/12/2026 — **soglia, tentativi e tetto giornaliero dei ripieghi**; il
   predefinito è quello consigliato dalla scheda (`defaults`), con l'origine visibile. `createAgentRunner` li usa:
   valore del progetto, altrimenti la scheda. Avviso per un modello fuori UE (come il CRM).
3. **Impostazioni delle chat per persona** e **storico delle chat** in uno store del server di Agentico
   (`agentico_settings`, `agentico_chats`), al posto di quelli dell'app; l'app può ancora passarne uno (compatibilità).
4. **Pagine come dato dell'app** (§6.6.1) sul server, modificate dall'admin di Agentico, con "Prova un percorso"; le
   regole in codice dell'app restano il valore di partenza.
5. **Valuta del workspace** sul server (`GET|PUT …/display-currency`, admin), letta dal pannello e da `onAlert`
   (l'avviso porta anche gli importi nella valuta del workspace, per le mail dell'app).
6. **Importazione**: `importFromHost({ keys, projectModels, chatSettings, routing, currency })` per la migrazione di
   ogni app, ripetibile, che non sovrascrive un valore già scritto in Agentico.

Fuori scope: abbonamenti personali e cascata completa (fase 5); installazione dei runner e memoria sul runner nel
pacchetto del runner (D7); registrazione degli agenti di Playbook (D3); MCP (fase 6).

### Criteri di accettazione

- [x] AC1: una chiave del Cloud salvata dal pannello sta nei segreti di Agentico, mai in una risposta; la porta di un
  host la usa senza store suo; il limite per chiave e la spesa del mese si vedono nella sua modifica.
- [x] AC2: dato un progetto con soglia 0,9 e 2 tentativi per un agente, un lancio usa quei valori; senza, quelli della
  scheda; la riga dice l'origine.
- [x] AC3: impostazioni e storico delle chat di una persona stanno sul server di Agentico e la seguono su un altro
  browser.
- [x] AC4: una regola delle Pagine modificata vale per tutte le organizzazioni dell'app; "Prova un percorso" evidenzia
  la regola che vale.
- [x] AC5: `onAlert` riceve gli importi in USD e nella valuta del workspace.
- [x] AC6: `importFromHost` due volte scrive una volta; un valore già in Agentico resta.
- [ ] AC7: rilascio; `docs/parita/*.md` con la riga "Dopo" per le righe spostate.

### Stato (7/12/2026)

Fatto in locale, 0.45.0 (gate verdi: typecheck, 51 file / 273 test, build):
- AC1: `createConnectionsModelPort` (predefinita senza `agents.model`), chiavi dell'organizzazione del lancio in ordine,
  salta la chiave al limite del mese e quella che fallisce; spesa e limite per chiave nella modale del provider
  (`AgenticoKeySpend`). Test `tests/server/modelPort.test.ts`, `tests/unit/keySpend.test.tsx`.
- AC2: `agentico_models`, `GET|PUT agents/-/models`, editor in Progetti (`AgenticoProjectModels`), richiesta → progetto →
  hook dell'app → scheda, tetto giornaliero dei ripieghi. Test `tests/server/projectModels.test.ts`, pannello in
  `settingsPanel.test.tsx`.
- AC3: `me/settings` e `chats` sul server, predefiniti con un backend; le impostazioni del browser spostate una volta.
  Test `tests/unit/personal.test.tsx`.
- AC4: `routing` per app, modificato dalla piattaforma, sola lettura per gli altri; "Prova un percorso" era già nelle
  Pagine. Test `tests/unit/serverRouting.test.tsx`.
- AC5: `AgentAlert.display` e `GET|PUT agents/-/currency`.
- AC6: `server.importFromHost`. Test `tests/server/importFromHost.test.ts`.

Resta: AC7 (rilascio 0.45.0; la riga "Dopo" di `docs/parita/*.md` si scrive con la migrazione di ogni app: CRM #415,
CMS #2, Playbook #4). Note: il framework non ha un prompt di sistema in `complete`: la porta delle chiavi mette
l'istruzione in testa al messaggio (da proporre al framework); il modello della chat del progetto è salvato ma la chat lo
userà quando le chat passeranno dal server (oggi parte dalle impostazioni della persona).

---

## CR-036 — Registro delle attività, costi e budget, revisione, correzioni e Revisore

**Stato:** 🔄 in progress
**Issue:** [#36](https://github.com/sherpadvisorylab/llmnative-agentico/issues/36)
**Priorità:** Alta
**Dipende da:** CR-035 (il contratto unico: ogni riga del registro è un `AgentRun`)
**Piano:** `docs/piano-riordino.md`, fase 4; `docs/architettura-agentico.md` §4.2–4.4, §6.3, §6.7, §6.8;
parità `docs/parita/crm.md` R1–R10, C3, C5, C6, C9, T5

### Motivazione

Con la CR-035 ogni lancio di un agente sul server dà lo stesso esito (`AgentRun`: stato, confidenza, tentativi, chi ha
pagato, token, costo, impronta). Agentico però ne tiene solo ciò che serve all'idempotenza (`agentico_runs`): non c'è
una cronologia, non si sa quanto si spende né per chiave né per progetto, i risultati sotto soglia e le scritture
trattenute (`needs-approval`) tornano all'app e basta. Il CRM ha tutto questo per i suoi agenti, scritto per sé:
- un registro per **tentativo** (`registroAgenti`, dall'aggancio `onAttempt`), senza `runId`, impronta, chiamante,
  progetto, connessione che ha pagato né costo;
- i prezzi in € scritti nel codice (e copiati nel browser), il costo calcolato in lettura, un solo tetto mensile;
- avvisi di spesa (ogni ora, soglie 50/90/100%) e di ripieghi (ogni giorno, quota per agente), con un documento per
  non ripeterli;
- le correzioni delle persone, gli esempi più simili nel prompt (5 tra le ultime 60), le linee guida approvate;
- il Revisore: dagli errori corretti propone linee guida, le prova sui casi decisi, un admin le approva.

La fase 4 rende queste cose di Agentico, per ogni app e ogni agente del registro, con le parti dell'app (la somiglianza
tra due casi, che cosa è un errore, le mail) come agganci.

### Scope

1. **Registro delle attività** (`agentico_activity`). Ogni lancio, da trigger, chat o persona, scrive **una riga per
   lancio** (i tentativi dentro):
   - chi chiama (`caller`), dove (organizzazione, progetto, pagina, riferimenti ai record), agente, comando, impronta;
   - l'ingresso già ristretto allo schema (`boundedInput`), l'esito, il risultato, confidenza e motivo, le scritture
     proposte;
   - i tentativi, il modello e la connessione che ha pagato, i token, il costo, la durata, il ripiego.
   
   Non scrivono una riga: un `dryRun`, un esito restituito per un `runId` già eseguito (`replayed`), gli errori della
   richiesta stessa (`unknown-agent`, `unknown-command`, `invalid-input`). Una prova (`trial`) scrive una riga segnata
   come prova, fuori dai totali, dagli avvisi e dalla coda.
   
   Conservazione: le righe più vecchie dei giorni di conservazione (predefinito 90) si cancellano; `forget(ref)`
   cancella le righe, le correzioni e gli elementi della coda che hanno un riferimento (es. `{ soggetto: 'S12' }`), per
   l'anonimizzazione dell'app.
2. **Costi.** Il costo di un lancio è quello che dà la porta del modello (`costUsd`) o, se manca, quello del listino
   dell'app: per modello, prezzo per milione di token in ingresso e in uscita, nella valuta dell'app (D1). Un modello
   senza prezzo dà costo assente, contato a parte ("senza prezzo"). Un abbonamento (`paidBy.kind: 'subscription'`) ha
   costo fisso: entra nell'uso, non nella spesa. Il costo si salva nella riga.
3. **Budget e avvisi.**
   - **Limite mensile per chiave** (`paidBy`: provider e account): arrivata al limite la chiave è "esaurita" fino al
     mese dopo. Agentico lo dice (`budgets.keyAvailable(paidBy)`); saltarla e passare alla successiva è della cascata
     (fase 5): finché la porta del modello è dell'app (D3 della CR-035) lo legge l'app.
   - **Budget mensile per progetto:** arrivato al tetto i lanci da trigger danno `error: 'over-budget'` senza chiamare
     il modello; quelli da chat o da una persona solo con `options.confirmOverBudget`.
   - **Avvisi** (`agentico_alerts`): spesa di un budget o di un limite oltre le soglie (predefinite 50, 90, 100%), una
     volta per mese e soglia; ripieghi di un agente oltre la quota del giorno prima (predefinita 0,2). L'app li riceve
     (`onAlert`, per le sue mail) e l'avviso si segna come mandato solo dopo; restano finché qualcuno non li chiude.
     Agentico dà la funzione che li controlla (`checkAlerts(now)`): chiamarla a intervalli è dell'app (il suo cron).
4. **Coda di revisione** (`agentico_reviews`). I lanci da trigger `below-threshold` e `needs-approval` vi entrano da
   soli, uno per lancio, con il progetto. Una persona:
   - **approva**: un `below-threshold` vale come risultato; un `needs-approval` esegue le scritture trattenute con i
     tools del server (regola `apply`), una per una, con l'esito di ciascuna;
   - **corregge**: un risultato nuovo, validato dallo schema di uscita del comando, salvato come correzione (punto 5);
   - **scarta**.
   
   L'app riceve ogni decisione (`onReview`), per aggiornare i suoi record.
5. **Correzioni come esempi** (`agentico_corrections`, solo aggiunte). Una correzione (dalla coda, da
   `POST activity/:id/correct` o dall'app con `corrections.save`) tiene agente, comando, progetto, ingresso, risultato
   dell'agente e risultato corretto, chi, quando e i riferimenti; si salva anche quando la persona conferma la scelta
   dell'agente. Nei lanci successivi dello stesso agente e comando nel progetto Agentico mette nel system prompt, dopo
   l'istruzione e prima delle sezioni dell'app:
   - le linee guida approvate;
   - gli esempi: tra le ultime 60 correzioni, le 5 più simili all'ingresso (predefiniti). La somiglianza è un aggancio
     dell'app (`similarity`); quella di Agentico è la sovrapposizione di parole dei campi di testo.
   
   Una prova non riceve esempi e usa `options.guidelines` al posto delle approvate.
6. **Linee guida e Revisore** (`agentico_guidelines`, `agentico_proposals`). Per agente e progetto:
   - le linee guida approvate (righe di testo), con le precedenti e chi le ha approvate; un admin le può togliere;
   - le proposte, con stato `open` → `approved` | `rejected` | `superseded` (approvarne una supera le altre aperte);
   - il **Revisore** (`reviewAgent(agent)`), da cron dell'app o a mano: prende le correzioni dall'ultimo giro, tiene
     gli errori (risultato corretto diverso da quello dell'agente; che cosa è "diverso" è un aggancio, `choiceOf`), e
     con almeno 3 errori chiede all'agente dichiarativo `agentico.reviewer` al massimo 10 linee guida di al massimo 300
     caratteri. Poi prova le linee guida attuali e quelle proposte su al massimo 20 casi decisi (lanci `trial`) e
     scrive la proposta con il motivo, gli errori e la prova (casi, uguali prima, uguali dopo).
7. **Rotte** (sotto `agents`, come la CR-035), con il filtro di chi chiede:
   - `GET agents/-/activity` (filtri: agente, chiamante, esito, periodo, progetto; un membro vede solo i suoi lanci),
     `GET agents/-/activity/:id`, `POST agents/-/activity/:id/rerun`, `POST agents/-/activity/:id/correct`;
   - `GET agents/-/reviews`, `POST agents/-/reviews/:id/approve|correct|discard`;
   - `GET|PUT agents/-/budgets` (admin), `GET agents/-/alerts`, `POST agents/-/alerts/:id/close`;
   - `GET agents/-/guidelines/:agent`, `DELETE agents/-/guidelines/:agent` (admin), `POST agents/-/proposals/:agent`
     (una persona propone), `POST agents/-/proposals/:agent/:pid/approve|reject` (admin), `POST agents/-/review/:agent`
     (il Revisore); sotto `-` perché `POST agents/:id/:comando` è già il contratto;
   - `POST agents/-/alerts/check`, `POST agents/-/purge`, `POST agents/-/forget` (solo l'app, per il suo cron);
   - `GET agents/-/overview`: i tre totali della Panoramica (attività dei 30 giorni, da rivedere, spesa e budget) e le
     righe "Da fare".
8. **UI:** le viste Attività, Da rivedere e Panoramica come componenti del pacchetto, composti con i componenti del
   framework e i testi nel namespace `agentico`, che l'app mette dove vuole (il pannello nuovo è la fase 7).

Fuori scope:
- saltare una chiave esaurita e passare alla successiva (la cascata, fase 5);
- l'anonimizzazione prima del modello (§4.6): qui solo `forget` sul registro;
- i cron: Agentico dà le funzioni (`checkAlerts`, `reviewAgent`, `purge`), l'app le chiama;
- le mail degli avvisi (l'app, con `onAlert`) e le code proprie di un'app (la Posta del CRM);
- turni e usage dei runner di Playbook nel registro (migrazione di Playbook);
- il CRM che passa al registro di Agentico (la sua migrazione, con l'adattatore di lettura per dashboard, misure e
  anonimizzazione del piano): qui le API, i test e la mappa di parità.

### Compatibilità

Tutto aggiunto e attivo solo dove c'è il registro: `createAgentRunner` senza `activity` si comporta come oggi (il CRM
lo usa così finché non migra); il server di Agentico lo attiva sulle sue `records`. `AgenticoRecords` prende un metodo
facoltativo `query` (uguaglianze per campo, ordine, limite) per gli host con un database; senza, Agentico filtra in
memoria la lista. Nessuna rotta esistente cambia. L'id `-` nelle rotte `agents/-/…` non è un id di agente valido.

### Decisioni (confermate dall'utente il 5/12/2026)

- **D1 — valuta: tutto in USD.** Costi, listino (`pricing.models`, USD per milione di token), budget e avvisi sono
  in USD come il `costUsd` delle porte; nessuna valuta dell'app né cambio. Il CRM, oggi in €, riscrive in USD il listino
  di `prezzi.mjs` e il tetto quando migra. (Scartata: valuta dell'app con un cambio fisso.)
- **D2 — dove sta il registro.** Nelle `records` di Agentico, una riga per lancio; `query` facoltativo per non leggere
  tutta la collezione su un database. Una riga per lancio (non per tentativo come il CRM): l'adattatore di lettura
  della migrazione del CRM rifà le righe per tentativo da `attempts`.
- **D3 — conservazione.** 90 giorni predefiniti, impostabili; l'ingresso salvato è solo quello dello schema.
- **D4 — coda solo dai trigger.** In chat o da una persona chi lancia è presente e decide subito; in coda vanno i
  trigger (§4.3).
- **D5 — esempi e linee guida per progetto.** Valgono per agente, comando e progetto; un agente lanciato fuori da un
  progetto li tiene a livello di organizzazione (o di app, senza organizzazione).
- **D6 — chi decide la coda.** Le persone dell'organizzazione (anche i membri: nel CRM la Posta da verificare la
  decide la segreteria, non l'Admin); in Attività un membro vede solo i suoi lanci, quindi non i lanci dei trigger.
  Budget, avvisi, approvazione delle linee guida e Revisore: admin.

### Stato (5/12/2026, sessione autonoma)

Fatti in locale, non rilasciati (manca la pubblicazione, che fa l'utente):
- dominio `src/domain/agentActivity.ts`, server `src/server/activity.ts` agganciato a `createAgentRunner` e a
  `createAgenticoServer`, rotte, `AgenticoRecords.query`, client `backend.activity`, viste
  `src/presentation/AgenticoActivity.tsx`, testi en/it/de, prompt del Revisore in `src/domain/prompts.ts`;
- test `tests/server/activity.test.ts` (17) e `tests/unit/activityViews.test.tsx` (3); suite 43 file, 236+ test;
  typecheck, build e pack ok;
- prova su un host vero (server `node:http` con il pacchetto compilato e i `fileStores` su disco): 15 controlli su
  registro, idempotenza, filtri per persona e organizzazione, coda, correzione e schema, esempio nel prompt successivo,
  budget e stop del trigger, conferma della persona, avviso una volta, Panoramica, `forget`, dati su disco. Ha trovato un
  difetto (la rotta del contratto non passava `confirmOverBudget`), corretto con il suo test.

Lacune e cose da decidere (per la sessione con l'utente):
- Coda spenta per il CRM (decisione del 5/12/2026): i casi sotto soglia restano nella sua Posta finché non migra, quindi
  `activity.queue: false` (0.41.1) scrive la riga senza entrare in "Da rivedere". Nel CRM si montano Attività e Panoramica.
- ~~D1–D6 da confermare~~: confermate il 5/12/2026 (D1 cambiata in "tutto in USD", D2–D6 come proposte).
- Correggi usa un editor JSON del risultato, non ancora il modulo costruito dallo schema di uscita (§6.7): il framework
  non ha un modulo da JSON Schema; da proporre come CR del framework o da tenere così.
- ~~Nessuna UI per budget e limiti, linee guida e proposte~~: `AgenticoBudgets` (con gli avvisi) e `AgenticoGuidelines`
  (proposte, Revisore) in 0.42.0 (6/12/2026), `tests/unit/budgetsGuidelinesViews.test.tsx`; da vedere a occhio in un'app
  (il CRM ha ancora tetto e Revisore suoi). Resta la cronologia nella scheda dell'agente (pannello nuovo, fase 7).
- La chat che chiede conferma prima di ogni lancio oltre il budget è della fase 5 (oggi la chat non lancia gli agenti
  del server): qui c'è `confirmOverBudget` nel contratto.
- `purge`, `forget`, la Panoramica e le proposte leggono la lista intera di una collezione: con `query` del database
  filtrano le righe dell'attività, ma `forget` e `purge` restano a lista intera (da rivedere se il registro cresce).
- La Panoramica somma i budget dei progetti; i limiti per chiave si vedono solo in `GET budgets`.
- Il CRM: la sua porta del modello non dà `paidBy` né `costUsd`, conta a 0 € gli abbonamenti senza dirlo, e ragiona in € (D1: va portato in USD) (mappa in
  `docs/parita/crm.md`).
- Il Revisore usa il modello di ripiego dell'agente che rivede (come il CRM) se l'app non gliene dà uno.

### Piano di realizzazione

1. Dominio: tipi della riga, della revisione, della correzione, del budget, dell'avviso, della proposta; costo di un
   lancio dal listino, spesa del mese, totali, somiglianza (TypeScript puro, con test).
2. Server: `createActivity` (registro, conservazione, `forget`), agganciato a `createAgentRunner` (`activity`); costi,
   budget e avvisi; coda di revisione con le scritture eseguite; correzioni ed esempi nel prompt; linee guida,
   proposte e Revisore. Test con il modello a copione.
3. Server: rotte e permessi; prova su un host vero (un server Node con i `fileStores` e il pacchetto compilato).
4. UI: Attività, Da rivedere, Panoramica; i18n en/it/de.
5. Release (minore) e mappa di parità in `docs/parita/crm.md`.

### Criteri di accettazione

- [x] AC1: ogni lancio (non `dryRun`, non `replayed`, non errore della richiesta) scrive una riga con chiamante,
  contesto, impronta, esito, tentativi, connessione che ha pagato, token, costo e durata; una prova è segnata e fuori
  dai totali.
- [x] AC2: le righe oltre la conservazione si cancellano; `forget` cancella righe, correzioni ed elementi della coda
  con un riferimento.
- [x] AC3: il costo viene dalla porta o dal listino; un abbonamento non entra nella spesa; la spesa del mese per chiave
  e per progetto viene dal registro. Al tetto del progetto un trigger dà `over-budget` senza chiamare il modello, la
  chat solo con la conferma; una chiave al limite risulta esaurita fino al mese dopo.
- [x] AC4: gli avvisi di spesa (per soglia e mese) e di ripieghi (per agente e giorno) si scrivono una volta, l'app li
  riceve e si segnano solo dopo.
- [x] AC5: un `below-threshold` o `needs-approval` da trigger entra nella coda; approvare un `needs-approval` esegue le
  scritture trattenute; correggere valida dallo schema e salva la correzione; scartare chiude; l'app riceve ogni
  decisione.
- [x] AC6: le correzioni di un agente nel progetto tornano come esempi (le più simili, al massimo N) nel prompt dei
  lanci successivi, con le linee guida approvate; una prova non ha esempi e usa le linee guida proposte.
- [x] AC7: il Revisore, con almeno 3 errori, propone linee guida, le prova sui casi decisi (uguali prima e dopo) e
  scrive la proposta; approvarla la mette nel prompt e supera le altre aperte; scartarla la chiude.
- [x] AC8: le rotte filtrano per chi chiede (un membro vede solo i suoi lanci, admin per budget e linee guida, ogni
  organizzazione solo i suoi dati); provate su un host vero.
  AC1–AC8: `tests/server/activity.test.ts`; host vero del 5/12/2026 (vedi Stato).
- [x] AC9: le viste Attività, Da rivedere e Panoramica, con i componenti del framework e i testi in en/it/de.
  `tests/unit/activityViews.test.tsx`. Da vedere a occhio in un'app (nessuna app le monta ancora).
- [x] AC10: rilascio; la mappa di parità del CRM aggiornata (R1–R10 con la colonna "Dopo" in Agentico). Mappa fatta
  in `docs/parita/crm.md`; rilasciata in 0.41.0 (5/12/2026). La CR resta aperta per le lacune elencate in Stato.

### Verifica

- Test di Agentico sul registro, sui costi, sui budget e gli avvisi, sulla coda, sugli esempi, sul Revisore e sulle
  rotte.
- Un host Node vero con il pacchetto compilato: lanci, coda, correzione, esempio nel prompt successivo, budget.
- Typecheck, build, pack.

---

## CR-035 — Scheda del sotto agente, registro sul server e contratto unico

**Stato:** 🔄 in progress
**Issue:** [#35](https://github.com/sherpadvisorylab/llmnative-agentico/issues/35); CRM [consuletica/crm#364](https://github.com/consuletica/crm/issues/364)
**Priorità:** Alta
**Dipende da:** CR-031, CR-034
**Piano:** `docs/piano-riordino.md`, fase 3; `docs/architettura-agentico.md` §3.1–3.3, §4.1, §4.5, §5

### Motivazione

Oggi un sotto agente ha due forme che non si parlano:
- **nel browser** (CMS, Playbook): `SubagentManifest` + `AgentDefinition`, registrati con `registerSubagents`. La scheda
  ha campi nati da una sola app (`indexPath`, `destinationIds`, `autoApplyDestinationIds`) e nessuna versione;
  l'esito è il `TResult` dell'agente, senza `status`, confidenza o uso;
- **sul server** (CRM): gli otto `AGENTI` sono dati (istruzione, schema di ingresso e di uscita in un sottoinsieme di
  JSON Schema, modello) eseguiti da `eseguiAgente(nome, contesto, opzioni)`, con soglia, tentativi, ripiego,
  idempotenza, linee guida ed esempi. Agentico non li vede: il pannello non li elenca, la chat non li può chiamare.

Playbook crea i suoi agenti da dati (il workflow di ogni progetto) e non ha un posto dove registrarli.

Senza una scheda comune, un registro sul server e un solo contratto di chiamata, le fasi dopo non hanno su cosa
poggiare: il registro delle attività e la revisione (fase 4) leggono l'esito del contratto, l'orchestrator di progetto
(fase 3b) lancia agenti per riferimento, il server MCP (fase 6) espone le schede del registro.

### Scope

1. **La scheda (manifest) generica.** Un tipo `AgentSpec` in `src/domain` (`AgentCard` è già la card dei messaggi della chat), usato da browser e server:
   - `id`, `label`, `icon`, `description`, `version`;
   - `commands`: per ognuno `name`, `summary`, `inputSchema`, `outputSchema`;
   - `tools`: i nomi dei tools che usa;
   - `memory`: `none` | `read` | `write` sulla memoria di lavoro;
   - `defaults`: modello, effort, soglia di confidenza, modello di ripiego, tentativi;
   - `triggers`: i trigger dell'app che lo lanciano (id, tipo `cron` | `event` | `webhook`, descrizione), solo
     dichiarati;
   - `pages`: dove è offerto in chat (le regole di CR-023, come suggerimento).
   
   L'**impronta** è `id@version#hash`, dove l'hash è sha256 del contenuto canonico della scheda (istruzioni, schemi,
   tools, default), troncato a 12 caratteri.
   
   `SubagentManifest` diventa scheda + parte del browser (esecutore, card, componenti). `indexPath`, `destinationIds`
   e `autoApplyDestinationIds` escono dalla scheda e passano nelle opzioni del browser dell'app: per una minore
   restano letti dove sono, con un avviso in sviluppo.
2. **Il contratto unico.** `runAgent(request) → AgentRun`, lo stesso in ogni porta (funzione, HTTP, più avanti MCP):
   - **ingresso**:
     - `agent`, `command`, `input`, validati dallo schema;
     - `context`: organizzazione, progetto, pagina, riferimenti ai record;
     - `caller`: `{ kind: 'trigger' | 'chat' | 'user', id }`;
     - `options`: `model`, `effort`, `dryRun`;
     - `runId`;
   - **uscita**:
     - `status`: `ok` | `below-threshold` | `needs-approval` | `error`;
     - `result`, validato dallo schema di uscita;
     - `confidence`, `reason`;
     - `writes`: le scritture proposte;
     - `usage`: modello, connessione che ha pagato (l'esito della CR-034), token, costo se noto, durata, impronta;
     - `attempts`: i tentativi, con modello, esito e token di ciascuno.
   
   **Idempotenza:** lo stesso `runId` restituisce l'esito salvato senza rieseguire. Agentico tiene gli esiti in
   `agentico_runs` (solo ciò che serve all'idempotenza; il registro completo è la fase 4).
3. **Il registro sul server.** In `@llmnative/agentico/server`:
   - `registerAgents(...)` per gli agenti da codice dell'app;
   - **registrazioni dinamiche** (D3 del piano): registra, aggiorna, ritira, con la versione e l'impronta. Le usano le
     app che creano agenti da dati (Playbook). Sono salvate tra i record di Agentico con il loro ambito: app,
     organizzazione o progetto.
   
   Rotte:
   - `GET agents`: le schede visibili a chi chiede;
   - `GET agents/:id`;
   - `POST agents/:id/:command`: il contratto;
   - `PUT|DELETE agents/:id`: le registrazioni dinamiche, solo per un admin o per l'app con la sua chiave di servizio.
4. **L'esecutore degli agenti dichiarativi.** Un agente fatto solo di dati (istruzione, schemi, default) si esegue con
   un esecutore di Agentico:
   - prompt in ordine stabile: istruzione, linee guida ed esempi nel system prompt; il contesto delimitato dallo
     schema di ingresso nel messaggio;
   - risposta validata dallo schema di uscita;
   - soglia, tentativi con attesa crescente, ripiego sul modello di ripiego quando la confidenza è sotto soglia.
   
   Ciò che resta dell'app entra da agganci:
   - la porta del modello: per ora quella dell'app, come `genera` del CRM;
   - le sezioni del prompt (linee guida ed esempi);
   - `onAttempt` per ogni tentativo, per i registri che l'app tiene ancora.
   
   Un agente da codice porta il suo `execute` e risponde con lo stesso contratto.
5. **Tools con effetto.** Ogni tool dichiara `effect: 'read' | 'write'` e, quando c'è, `outputSchema`.
   - In chat un tool di scrittura chiede conferma (CR-008, come oggi).
   - Da un trigger segue la regola del progetto: `apply` lo esegue; `queue` non lo esegue e restituisce
     `needs-approval` con la scrittura in `writes`. La coda che le raccoglie è la fase 4: qui l'app le riceve e decide.
6. **Il CRM sul contratto** (primo banco di prova, D4 del piano):
   - gli otto `AGENTI` diventano schede registrate nel server di Agentico del CRM;
   - `eseguiAgente` resta come adattatore sopra `runAgent`:
     - mappa gli esiti: `ok` → `ok`, `sotto-soglia` → `below-threshold`, `errore` → `error`;
     - `idempotenzaId` → `runId`;
     - `casoCoda` → la coda del CRM su `below-threshold`;
   - linee guida, Correzioni come esempi, `registroAgenti` e la soglia per agente dalle impostazioni restano del CRM,
     attraverso gli agganci (passano ad Agentico nella fase 4);
   - parità: gli stessi esiti sui test con emulatori e le misure per tentativo prima e dopo (`docs/parita/crm.md`).
7. **Il CMS sulla scheda.** Le schede di theme, html-to-liquid e redirects senza `indexPath` né `destinationIds`, che
   diventano opzioni del CMS. Le destinazioni restano nel browser.

Fuori scope:
- registro delle attività, costi, budget, coda di revisione, correzioni e Revisore in Agentico (fase 4);
- la cascata dei modelli e una porta del modello di Agentico al posto di quella dell'app (fase 5);
- la chat che chiama gli agenti del server come sotto agenti (fase 5, passo 5 del CRM);
- il server MCP e il pacchetto per impronta scaricato dal runner (fase 6);
- workflow e orchestrator di progetto (fase 3b);
- le schede nel pannello (fase 7: qui solo la rotta che le elenca);
- Playbook usa le registrazioni dinamiche nella sua migrazione: qui solo l'API, con i test.

### Compatibilità

Tutto aggiunto. `SubagentManifest` e `registerSubagents` restano e si appoggiano alla scheda nuova, e i campi del CMS si
leggono ancora per una minore. Le rotte di Agentico ci sono già tutte e non cambiano. Il CRM cambia dentro
`eseguiAgente` e non nei suoi chiamanti (cinque file). I test del CRM che fanno `deepEqual` sulla lista degli agenti e sui
modelli predefiniti vanno aggiornati con la stessa lista.

### Decisioni (confermate il 3/12/2026)

- **D1 — lo schema.** Nella scheda e sul filo si usa JSON Schema, in un sottoinsieme dichiarato:
  - `type`, `properties`, `required`, `enum`, `minimum`, `maximum`, `minLength`, `items`, `description`;
  - è quello del CRM, più `description`.
  
  Zod resta il modo di scrivere gli agenti da codice nel browser e si converte con `toJsonSchema` (lo fa già
  `mcpTool.ts`). Una registrazione con parole fuori dal sottoinsieme è rifiutata. Il validatore è di Agentico, piccolo
  e senza dipendenze nuove (il porting di `schema.mjs` del CRM).
  
  Alternative scartate:
  - Zod sul server: le registrazioni dinamiche sono dati e non possono portare Zod;
  - JSON Schema completo con una libreria: pesa, e il CRM ha scelto il sottoinsieme apposta, perché è anche lo schema
    che il modello riceve.
- **D2 — l'impronta.** `version` la scrive chi registra; l'hash lo calcola Agentico. Se il contenuto cambia e la
  `version` no, l'impronta cambia lo stesso: è l'hash a identificare la versione eseguita, e il registro dei lanci
  riporta l'impronta. Lo stesso `id@version` con un hash diverso è accettato e segnalato nel log, non rifiutato.
- **D3 — la porta del modello in questa fase.** L'esecutore chiama il modello con la porta che gli dà l'app (il CRM
  tiene le sue connessioni AI, Vertex compreso); la porta di Agentico sulle sue connessioni e sul runner arriva con la
  cascata della fase 5. Così la fase 3 cambia la forma e non dove si paga.
- **D4 — gli esiti salvati per `runId`.** Agentico tiene l'esito di ogni `runId` in `agentico_runs`. Gli
  `idempotenzeAgenti` del CRM si leggono come ripiego finché c'è un lancio vecchio da riconoscere, senza copia dei
  dati.
  **Eccezione per il CRM (3/12/2026):** il CRM tiene l'idempotenza in `idempotenzeAgenti` e l'esecutore gira senza
  `agentico_runs`. L'esito si scrive nello stesso batch del caso in `codaCasi`, e l'anonimizzazione lo cancella per
  `soggettoId` perché contiene dati personali: `agentico_runs` non ha né l'uno né l'altro. Il CRM passa ad Agentico con
  il registro delle attività della fase 4, che porta conservazione e anonimizzazione.

### Piano di realizzazione

1. Agentico: `AgentSpec`, impronta, validatore dello schema, `runAgent` con l'esecutore dichiarativo e gli agganci,
   `agentico_runs`. Test sul contratto (esiti, soglia, tentativi, ripiego, idempotenza, `dryRun`, schema rifiutato).
2. Agentico: registro sul server, registrazioni dinamiche con ambito, rotte `agents`. Tools con `effect`, `apply` e
   `queue` dai trigger. Release 0.39.0.
3. CRM: le schede registrate, `eseguiAgente` come adattatore, agganci per linee guida, esempi e `registroAgenti`.
   Parità con i test (emulatori) e con le misure per tentativo; deploy con la sua release.
4. Agentico + CMS: `SubagentManifest` sopra la scheda, i campi del CMS nelle sue opzioni. Release 0.40.0 e
   aggiornamento del CMS.

### Criteri di accettazione

- [x] AC1: una scheda ha la sua impronta `id@version#hash`; cambiare un'istruzione o uno schema cambia l'hash.
- [x] AC2: `runAgent` dà `ok` | `below-threshold` | `error` con `confidence`, `reason`, `usage` (modello, connessione,
  token, impronta) e `attempts`; sotto soglia passa al ripiego, come il CRM oggi.
- [x] AC3: lo stesso `runId` non esegue due volte e restituisce l'esito salvato.
- [x] AC4: un ingresso o una risposta fuori schema danno `error` con il motivo; una registrazione con uno schema fuori
  dal sottoinsieme è rifiutata.
- [x] AC5: un tool di scrittura da un trigger con la regola `queue` non scrive e torna in `writes` con
  `needs-approval`; con `apply` scrive.
- [x] AC6: un'app registra, aggiorna e ritira un agente da dati; lo vede solo l'ambito per cui è registrato.
  AC1–AC6: Agentico 0.39.0, test `tests/server/agents.test.ts` e `tests/server/agentRegistry.test.ts`.
- [ ] AC7: gli otto agenti del CRM girano sul contratto con gli stessi esiti sui test esistenti, e le misure per
  tentativo non peggiorano. Esiti: CRM PR consuletica/crm#371 (adattatore, schede, stesso prompt e schema al modello,
  1003/1011 in locale, gli 8 falliti di ambiente Windows). Restano il merge, il rilascio e le misure per tentativo.
- [x] AC8: le schede del CMS non hanno più `indexPath`, `destinationIds` e `autoApplyDestinationIds`, e il CMS funziona
  come prima (prove P1–P5 di `parita/cms.md` sui sotto agenti). Agentico 0.40.0: `subagentSpec`,
  `subagentFingerprint`, i tre campi in `registerSubagents(manifests, options)`; CMS 585/585. Prove del 4 dicembre
  (CMS su Agentico 0.40.1–0.40.4): P1–P3 esplicite, P4–P5 nelle stesse sessioni (pannello dall'header e dalle pagine
  strumento, turni sull'abbonamento Claude Code del runner); esito in `parita/cms.md`.

### Verifica

- Test di Agentico sul contratto e sul registro.
- I test del CRM con gli emulatori, più una misura per tentativo prima e dopo su `classificatoreLead` e
  `classificatoreMail`.
- Nel CMS: un tema, un componente da HTML e un import di redirects, come nelle prove P1–P5.

---

## CR-034 — Runner agnostico: esito strutturato, contesto del lancio, system prompt, aggiornamento e Coolify

**Stato:** ✅ done (Agentico 0.34.0–0.38.1; runner 2.2.0–2.6.0), 3 dicembre 2026
**Issue:** [#34](https://github.com/sherpadvisorylab/llmnative-agentico/issues/34); runner [#3](https://github.com/sherpadvisorylab/llmnative-runner/issues/3)
**Priorità:** Alta
**Dipende da:** CR-031, CR-033; runner 2.1.0
**Piano:** `docs/piano-riordino.md`, fase 2

### Motivazione

Il runner deve servire le app senza conoscerle e dire per ogni lancio come è andato, in modo leggibile da una macchina.
Oggi (runner 2.1.0):
- l'esito è testo. Le completion riportano i token (dal JSON di Claude Code), le chat no (`done` non porta nulla), e
  nessuno dei due dice quale account o chiave ha pagato. Il credito esaurito si riconosce con espressioni regolari sulle
  ultime 40 righe di quello che l'harness ha stampato (`providers.ts`): fragile, e dipende dalla lingua e dalla versione
  dell'harness;
- il lancio non porta il suo contesto (organizzazione, progetto, memoria): l'app lo mette nel prompt, o non arriva;
- non c'è un system prompt: istruzioni, strumenti e ingresso vanno tutti nel messaggio, in un ordine che cambia, quindi la
  cache dei provider rende poco;
- i default di modello ed effort per abbonamento stanno in Agentico (CR-030), non sul runner né per il Cloud;
- versione, aggiornamento e installazione con Coolify vivono nello studio di Playbook (`server/dispatcher/autoUpdate.ts`,
  `coolify.ts`, `install/installer.ts`): le altre app non li hanno.

L'esito strutturato serve anche alla fase 4 (registro delle attività, costi per connessione, budget) e alla fase 5
(avviso "Passa a…" quando una fonte non risponde).

### Scope

1. **Esito strutturato (runner).** Ogni completion e ogni messaggio di chat finisce con un esito:
   `{ status: 'ok' | 'no-credit' | 'failed' | 'stopped', usage: { inputTokens, outputTokens, cacheReadTokens? },
   paidBy: { provider, account, kind: 'subscription' | 'key' }, model, until? }`. Nella chat è l'evento `done` (o un
   evento `error` con lo stesso `status`); nella completion è nella risposta. Gli account sono indicati con il loro id sul
   runner, mai con una chiave o un token.
   - Il credito esaurito si legge dai dati strutturati dell'harness dove ci sono (Claude Code: il `result` del suo
     stream-json e il codice di uscita; opencode: il suo output JSON). Le espressioni regolari restano solo come ripiego
     per un harness che non dice niente di strutturato, e il log segnala quando è stato usato il ripiego.
2. **Contesto del lancio (runner).** `context` nel lancio, un oggetto piccolo (organizzazione, progetto, memoria con il
   namespace, `runId`): il runner lo valida per forma e dimensione, lo passa all'harness (variabile `RUNNER_CONTEXT`) e lo
   scrive come etichetta nel log, senza interpretarlo. Sostituisce le intestazioni `x-runner-app`/`x-runner-project`, che
   restano lette per compatibilità.
3. **System prompt (runner).** `system` nel lancio, passato con il flag dell'harness (Claude Code
   `--append-system-prompt`, opencode il suo equivalente), separato dal messaggio. In Agentico l'ordine diventa stabile:
   istruzioni e strumenti nel system prompt, la conversazione e l'ingresso nel messaggio.
4. **Default sul runner e sul Cloud (runner + Agentico).** I default di modello ed effort per abbonamento (CR-030) si
   salvano sul runner, per tenant, così valgono per ogni app che lo usa; Agentico li legge da lì e tiene gli stessi
   default per le connessioni del Cloud.
5. **Versione, aggiornamento, scollegamento (runner + Agentico).** Il porting di `autoUpdate` da Playbook nel pacchetto
   del runner: `POST /v1/admin/update { version }` scarica le immagini e si riavvia con la versione chiesta, con il ritorno
   alla precedente se non diventa sano (come abbiamo fatto a mano il 3 dicembre). Nel pannello di Agentico, sulla scheda
   del runner: la versione, "Aggiorna a x.y.z" quando ce n'è una nuova, e "Scollega" (toglie il runner dal workspace e
   revoca la sua chiave).
6. **Coolify (runner + Agentico).** Il porting di `coolify.ts` e della parte Coolify di `installer.ts` nel pacchetto del
   runner: quarta strada di installazione accanto a quelle che ci sono, offerta da "Aggiungi un runner" in Agentico.

Fuori scope: il registro delle attività e i costi (fase 4: questa CR dà loro i dati), la cascata dei modelli e il menu per
fonte (fase 5), il pacchetto per impronta (fase 6).

### Compatibilità

Runner 3.0.0 per i cambi di forma dell'esito, con i campi di prima ancora presenti per una minore: un client 2.x continua
a funzionare (legge `text`, `usage` delle completion, `done`). Agentico legge l'esito nuovo quando c'è e il vecchio
altrimenti. Playbook passa ad aggiornamento e Coolify del pacchetto del runner e toglie il suo codice dopo (con la sua
parità).

### Decisioni (confermate il 3/12/2026)

- **D1 — l'ordine.** Prima l'esito strutturato (1), che serve alla fase 4; poi contesto e system prompt (2–3);
  poi default (4); infine aggiornamento, scollegamento e Coolify (5–6), che spostano codice da Playbook.
- **D2 — `paidBy` e la privacy.** L'id dell'account sul runner e il suo tipo, mai l'etichetta scritta dalla
  persona né un'email: chi lo legge (le app, il registro) risolve il nome da sé.
- **D3 — aggiornamento automatico.** Dal pannello solo a richiesta di un admin; l'aggiornamento automatico (come
  fa oggi Playbook per i suoi runner) resta un'opzione del runner, spenta di default.

### Piano di realizzazione

1. Runner: esito strutturato (completion e chat), lettura del credito dai dati dell'harness, test con l'output vero di
   Claude Code e opencode.
2. Agentico: l'harness e il backend leggono l'esito; il passo della chat mostra chi ha pagato e i token.
3. Runner + Agentico: `context` e `system`; ordine stabile del prompt.
4. Default sul runner; lettura in Agentico.
5. Aggiornamento e scollegamento: porting da Playbook, scheda del runner nel pannello.
6. Coolify come quarta installazione.
Release a ogni passo che chiude qualcosa (runner minori, poi 3.0.0 quando cambia la forma; Agentico 0.34.x).

### Criteri di accettazione

- [x] AC1: una chat e una completion su Claude Code restituiscono `status`, token (anche quelli dalla cache) e `paidBy`.
  Runner 2.2.0, Agentico 0.34.0; provato nel CMS (la riga sotto la risposta con account e token; il nome dell'account
  dalla 0.35.0).
- [x] AC2: un account senza credito dà `no-credit` con `until` letto dai dati dell'harness, senza espressioni regolari; il
  ripiego con le espressioni regolari compare nel log quando serve. Claude Code: `rate_limit_event` con `status:
  rejected` e `resetsAt`, `api_error_status` 402; opencode: `--format json`, `error` con `statusCode`; ripiego nel log come
  `creditFrom`. Verificato con output registrati degli harness, non con un account davvero senza credito.
- [x] AC3: `context` arriva all'harness ed è nel log come etichetta; un `context` troppo grande è rifiutato. Runner
  2.3.0 (≤12 campi, ≤2 KB, `RUNNER_CONTEXT`); provato con un messaggio del CMS e il log del runner.
- [x] AC4: `system` arriva come system prompt dell'harness, non nel messaggio. Claude Code `--append-system-prompt-file`,
  opencode un agente `runner` col prompt da file; Agentico 0.35.0 (`buildSystemPrompt` / `buildFirstMessage`).
- [x] AC5: i default di un abbonamento salvati da un'app valgono per un'altra app sullo stesso tenant. Runner 2.4.0
  (`GET /v1/defaults`, `PUT /v1/defaults/<provider>`, per tenant), Agentico 0.36.0 li legge e scrive lì e porta quelli
  di prima.
- [x] AC6: dal pannello un admin aggiorna il runner a una versione nuova; se non diventa sano torna alla precedente.
  Runner 2.5.0 (`POST /v1/platform/update`, non `/v1/admin/update`: è della chiave di piattaforma), Agentico 0.37.0.
  Provato il 3 dicembre sul runner del CMS, da 2.5.0 a 2.6.0 (`update.json` `done`, `.env.bak-2.5.0`, l'aiutante
  sparito). Il ritorno alla precedente è provato dai test (lo script vero con docker finto), non dal vivo.
- [x] AC7: "Scollega" toglie il runner dal workspace e revoca la sua chiave. Agentico 0.37.0 (prima "Rimuovi"); test.
- [x] AC8: un runner si installa con Coolify da "Aggiungi un runner". Runner 2.6.0 ("Su Coolify": il compose, i passi, poi
  indirizzo e codice); Agentico 0.38.0 collega un runner alla sua risorsa di Coolify e lo aggiorna da lì (variabile
  `RUNNER_VERSION`, nuovo deploy; il token resta tra i segreti del server).
- [x] AC9: un client 2.x funziona con il runner nuovo. Tutto aggiunto senza cambiare forme: nessun 3.0.0 è servito.

### Verifica

Test del runner con output registrati degli harness (successo, credito esaurito, errore); test di Agentico su lettura
dell'esito e ordine del prompt; prova vera: una chat del CMS su Claude Code mostra chi ha pagato e i token; un
aggiornamento e un ritorno indietro su un runner di prova.

### Esito (3 dicembre 2026)

Fatti i sei punti. Dalla prova vera dell'aggiornamento, 0.38.1: mentre il runner si riavvia il suo proxy risponde 502 e la
scheda non lo mostra più come errore.

Restano fuori, per dopo:
- **Default del Cloud** (punto 4, seconda metà): i default restano sul runner; quelli delle connessioni del Cloud vanno
  con la fase 5 (cascata dei modelli, connessioni del workspace).
- **System prompt per i modelli del catalogo del framework**: il system prompt separato vale per il runner; per i
  modelli del Cloud serve che il framework lo accetti a parte (una CR del framework).
- **Playbook** passa ad aggiornamento e Coolify del pacchetto del runner (`autoUpdate.ts`, `coolify.ts`, `installer.ts`
  dello studio) e toglie il suo codice, con la sua parità; i suoi runner restano aggiornati come oggi fino ad allora.
- Il ritorno alla versione precedente e un runner davvero su Coolify non sono ancora stati provati dal vivo.

---

## CR-033 — Una sessione che segue la pagina: contesto e strumenti a ogni messaggio, storico delle sessioni

**Stato:** ✅ done (0.33.0, 0.33.1)
**Issue:** [#33](https://github.com/sherpadvisorylab/llmnative-agentico/issues/33); runner [#2](https://github.com/sherpadvisorylab/llmnative-runner/issues/2)
**Priorità:** Alta
**Dipende da:** CR-011 (titoli), CR-018 (thread), CR-023 (routing), CR-032; runner 2.1.0 (strumenti per messaggio, CR gemella sul runner)
**Piano:** `docs/piano-riordino.md`, anticipa una parte della fase 5 (chat) senza la cascata dei modelli

### Motivazione

Dalle prove manuali del CMS dopo la fase 1 (P4, 2/12/2026):
- la chat resta aperta passando da una pagina all'altra, ma il contesto e gli strumenti restano quelli della pagina in
  cui è partita: sulla lista dei componenti l'agente non sapeva di poter creare un componente, perché la chat era nata
  sui temi;
- lo storico mostra solo le chat legate a un'entità (un tema, un componente, un host): una conversazione con
  l'orchestratore, senza un sotto agente che salva qualcosa, si perde alla chiusura;
- un sotto agente avviato dall'orchestratore prende il posto della conversazione: finito il suo lavoro non si torna a
  parlare con l'orchestratore nella stessa chat.

Decisione con la persona (2/12/2026): una sola chat che segue la pagina, come fanno gli assistenti integrati nei
prodotti (l'assistente resta aperto, il contesto della schermata viaggia con ogni messaggio). Gli strumenti della
pagina sono quelli attivi; con una richiesta esplicita si possono usare anche gli altri strumenti abilitati.

### Scope

1. **Sessione che segue la pagina.** La sessione dell'orchestratore resta aperta alla navigazione. A ogni messaggio
   Agentico ricalcola dove si trova la persona: regola della pagina (CR-023), suggerimenti dei componenti vivi
   (`agenticoHint` degli anchor), sotto agenti e strumenti offerti sul percorso. Lo manda con il messaggio come blocco
   "Dove si trova la persona ora", che non entra nella storia mostrata e non riscrive i turni precedenti. Il cambio di
   pagina compare nella chat come evento sottile ("Ora su: Library › Components", CR-018), solo se nel frattempo è
   stato scritto qualcosa.
2. **Strumenti su due livelli.**
   - Livello 1, quelli della pagina: i sotto agenti e gli strumenti che il routing offre sul percorso corrente sono
     strumenti veri del turno.
   - Livello 2, gli altri abilitati: un solo strumento `load_tools` elenca, con nome e riassunto, i sotto agenti e gli
     strumenti abilitati nel routing ma non offerti su questa pagina. Il modello lo usa solo su richiesta esplicita
     della persona ("usa il redirects manager"). Quelli caricati restano attivi per il resto della sessione e si vedono
     come chip sopra il composer, che si possono togliere. Uno strumento disabilitato non è mai elencato. Il routing
     resta una proposta, non un controllo d'accesso; l'approvazione degli strumenti rischiosi (CR-008) resta com'è.
3. **Strumenti per messaggio sul runner (runner 2.1.0).** Oggi la chat del runner fissa gli strumenti all'avvio
   (`chats.start`). `POST /v1/chats/:id/messages` accetta `tools`: sostituisce l'elenco della chat per quel messaggio
   e i successivi; senza `tools` resta quello di prima. La configurazione MCP si scrive già a ogni messaggio, quindi
   non serve riavviare il container. Client: `chats.send(id, text, { tools })`. L'harness di Agentico manda gli
   strumenti correnti a ogni turno.
4. **Sessioni generiche nello storico.** Una conversazione con l'orchestratore si salva come le chat per entità:
   `subagentId: 'orchestrator'`, `entityId: 'session-<uuid>'`, a ogni turno (con la regola di CR-011: una chat in cui
   la persona non ha scritto non si tiene). Titolo automatico dalla chat (CR-011). "Nuova chat" la chiude e ne apre
   un'altra. Lo storico le mostra insieme alle chat per entità, in ordine di ultimo messaggio; riaprirne una riprende
   la sessione con il contesto della pagina in cui si è ora.
5. **Sotto agenti come passi della sessione.** L'handoff non sostituisce più la conversazione: il sotto agente gira
   come passo della sessione (parte "passo": sotto agente · modello · stato), con il suo report e le destinazioni
   dentro il passo. Finito il passo si torna a parlare con l'orchestratore nella stessa chat, che sa cosa ha prodotto
   il passo. La chat per entità (`subagentId` + `entityId`) si salva ancora quando una destinazione scrive un'entità,
   perché gli host la leggono (storico dell'host dei redirect, di un tema): contiene il passo e rimanda alla sessione.
6. **Modello della sessione.** La sessione tiene il modello scelto; una sessione nuova parte dall'ultimo scelto (già
   vero da 0.32.1 per i modelli del catalogo e del runner). Qui si estende al passo di un sotto agente, che usa il
   modello della sessione salvo un modello proprio del sotto agente.

Fuori scope: cascata dei modelli e menu per fonte (fase 5), pannello nuovo (fase 7), MCP dell'app (fase 6).

### Compatibilità per gli host

Nessuna API dell'host cambia in modo incompatibile: `startSubagent`, `startOrchestrator`, `resumeEntityChat`,
`getEntityChat` e `commitEntityChat` restano. Un host senza `route` continua a offrire tutto (livello 2 vuoto). Le chat
per entità salvate prima si riaprono come oggi. CMS, Playbook e CRM aggiornano solo la dipendenza; CRM e Playbook non
usano l'orchestratore nel browser, quindi per loro cambia solo lo storico.

### Decisioni (confermate il 2/12/2026)

- **D1 — dove va il contesto della pagina.** Un blocco in testa al messaggio inviato al modello, non un
  messaggio di sistema che cambia a ogni turno (la storia resta quella e funziona uguale sul catalogo e sul runner).
- **D2 — durata degli strumenti caricati.** Per il resto della sessione, finché la persona non li toglie o
  apre una nuova chat; non solo per il turno.
- **D3 — sessioni generiche sul backend.** Stessa memorizzazione delle chat per entità
  (`EntityChatBackend`), quindi nel CMS `agenticoChats/{uid}` senza modifiche allo schema.

### Piano di realizzazione

1. Runner 2.1.0: `tools` per messaggio (server, client, test), release.
2. Agentico: contesto per messaggio ed evento di cambio pagina.
3. Due livelli e `load_tools`, chip degli strumenti caricati.
4. Sessioni generiche salvate, titolate, nello storico.
5. Sotto agenti come passi, ritorno all'orchestratore.
6. Release 0.33.0, aggiornamento del CMS, ripetizione di P4.

### Criteri di accettazione

- [x] AC1: avviata la chat sui temi e passati alla lista dei componenti, alla domanda "creami un componente da questo
  HTML" l'orchestratore usa html-to-liquid senza aprire una nuova chat.
- [x] AC2: il cambio di pagina compare nella chat come evento; il messaggio successivo porta il contesto della pagina
  nuova, quello vecchio no.
- [x] AC3: su una pagina dove il redirects manager non è offerto, "usa il redirects manager" lo carica con
  `load_tools` e lo usa; senza richiesta esplicita non viene caricato. Uno strumento disabilitato non compare mai.
- [x] AC4: sul runner, un messaggio con strumenti diversi da quelli dell'avvio usa quelli nuovi senza riavviare la chat.
- [x] AC5: una conversazione con il solo orchestratore compare nello storico con un titolo, e si riapre.
- [x] AC6: "Nuova chat" chiude la sessione e ne apre una vuota; la precedente resta nello storico.
- [x] AC7: dopo un passo di html-to-liquid salvato in libreria si continua a parlare con l'orchestratore nella stessa
  chat; la chat per entità del componente esiste ancora e si riapre dalla lista dell'host.
- [x] AC8: il passo di un sotto agente usa il modello della sessione.

### Realizzazione (3/12/2026)

- Runner 2.1.0 pubblicato: `tools` per messaggio (runner #2).
- Contesto per messaggio: `useAgent.sendMessage(text, { params })` rilegge parametri e strumenti; l'orchestratore li
  prende da `AgenticoTask.turnParams` e mette "Dove si trova la persona ora" in testa al messaggio (D1); evento di
  cambio pagina (`kind: 'event'`, due di fila: resta l'ultimo).
- Due livelli: `load_tools` (solo su richiesta esplicita), `createLoadedToolsStore` per la sessione (D2), chip
  togliibili; `AgentDefinition.reloadTools`: sul catalogo gli strumenti si rileggono tra una chiamata e l'altra, su
  un harness il turno prosegue una volta con quelli nuovi.
- Sessioni nello storico (`ORCHESTRATOR_CHAT_ID`, `session-<uuid>`, D3), titolate, riaperte senza chiamare il modello.
- Passi: il passo finisce quando una destinazione cliccata scrive un'entità, o con "Torna alla chat"; i suoi messaggi
  entrano nella sessione, il modello lo sa con il messaggio dopo (`useAgent.absorb`); l'auto-apply (redirects) non
  chiude il passo. L'orchestratore ignora la chiusura del suo task mentre un passo prende il pannello.

### Verifica

Prova a mano nel CMS (3/12/2026), con Claude Code sul runner 2.1.0: chat che segue la pagina tra Temi e Components,
html-to-liquid caricato dai Temi con `load_tools`, passo salvato in libreria con il link al componente (0.33.1),
"Torna alla chat", sessione nello storico riaperta. Suite 36 file / 175 test.

Test unitari per contesto per messaggio, `load_tools`, sessioni salvate e passi; test del runner per `tools` per
messaggio; suite e build di Agentico e runner; nel CMS typecheck e suite con 0.33.0, poi P4 ripetuta a mano.

---

## CR-032 — Harness del runner: chat riaperta, modello scelto tenuto, modelli aggiornati

**Stato:** ✅ done (0.32.0)
**Issue:** [#32](https://github.com/sherpadvisorylab/llmnative-agentico/issues/32)
**Priorità:** Alta
**Dipende da:** CR-024, CR-026, CR-031; runner 2.0.1

### Motivazione
Dalle prove manuali del CMS (fase 1, 2/12/2026): il runner pieno rispondeva `busy` perché ogni conversazione lasciava
aperta la sua chat; il selettore tornava al primo modello del catalogo dopo il primo invio (la domanda andava comunque
al modello scelto); un abbonamento collegato non compariva tra i modelli senza ricaricare; gli abbonamenti comparivano
in ritardo all'apertura della pagina.

### Scope
- `HarnessChatGone`: una chat che il runner non ha più (`no-chat`) si riapre con la chat fin lì (il runner 2.0.1 chiude
  la chat inattiva più vecchia della persona per far posto).
- `useAgent`: il modello scelto resta quando parte una chat nuova, finché è offerto.
- `BackendHarness`: rilegge i modelli alla chiusura delle impostazioni e al ritorno sulla scheda; con
  `AgenticoBackendOptions.id` mostra subito quelli letti l'ultima volta (`cachedHarnessModels`).

### Criteri di accettazione
- [x] AC1: una chat chiusa dal runner riparte con la chat fin lì, senza errore.
- [x] AC2: dopo il primo invio il selettore mostra il modello scelto.
- [x] AC3: un abbonamento collegato compare senza ricaricare la pagina.
- [x] AC4: con `id`, gli abbonamenti si vedono subito all'apertura.

### Verifica
`tests/unit/harness.test.tsx` (chat riaperta, modello tenuto), `tests/unit/backendHarness.test.tsx` (3 nuovi: chiusura
delle impostazioni, ritorno sulla scheda, modelli salvati). Suite 32 file / 158 test, build ok. Prova nel CMS: P4.

---

## CR-031 — Tre livelli: app, organizzazione, progetto; namespace `organizzazione/progetto`

**Stato:** ✅ done (0.31.0)
**Issue:** [#31](https://github.com/sherpadvisorylab/llmnative-agentico/issues/31)
**Priorità:** Alta
**Dipende da:** CR-025, CR-027, CR-028; runner [#1](https://github.com/sherpadvisorylab/llmnative-runner/issues/1) (tenant = organizzazione)
**Piano:** `docs/piano-riordino.md`, fase 1; disegno `docs/architettura-agentico.md` §1

### Motivazione

Oggi i livelli sono due: nel server `project` è l'app (`crm`, `cms`, `playbook`) e `tenant` è l'organizzazione; il
namespace `<project>-<tenant>` è insieme il tenant sul runner e il contenitore della memoria. Il disegno ne ha tre:
l'app (fisica), l'organizzazione e i suoi progetti (logici). Le app sono una suite: un'organizzazione usa più app e,
sullo stesso server di memoria, tutte leggono e scrivono la stessa porzione perché seguono lo stesso schema di
namespace. Le app non si parlano tra loro.

### Scope

- Identità: `AgenticoIdentity { user, role, app, organization?, project? }` (oggi `project` = app, `tenant` =
  organizzazione). Il progetto è quello in cui si trova chi scrive: lo dice l'app.
- Progetti passati dall'app: elenco dei progetti dell'organizzazione (id, nome) e progetto corrente, lato server
  (porta dell'host) e lato browser (`<AgenticoProvider>`); `/me` li restituisce.
- Namespace della memoria `organizzazione/progetto` (solo `progetto` per un'app senza organizzazioni), senza l'app;
  regole dei nomi e funzioni (`namespaceOf`, `inOrganization`, …) al posto di `<project>-<tenant>`.
- Record del server per organizzazione e progetto (connessioni, runner, memorie, impostazioni): le connessioni e i
  runner sono dell'organizzazione, le scelte (dove gira, modelli, memorie in lettura) del progetto.
- Tenant sul runner = organizzazione (CR gemella sul runner); il progetto viaggia come etichetta.
- Transizione: lettura dei nomi vecchi `<app>-<org>` finché i dati non sono migrati; script di migrazione dei record
  `agentico_*`, dei contenitori della memoria e dei tenant sul runner, con prova a secco.
- Fuori scope: nuovo pannello (fase 7), registro e contratto (fase 3), cascata dei modelli (fase 5).

### Checklist

- [x] Issue aperta e collegata
- [x] Identità a tre livelli (`app`, `organization`, `project`; la forma di prima ancora letta) e progetti passati dall'app (`projects`, in `/me` e `/projects`; tipi del browser `AgenticoMe`, `AgenticoProject`)
- [x] Namespace con test sulle regole dei nomi: `organizzazione:progetto` (supermemory non tiene `/`), `memoryNamespace`, `projectKey`, `scopeOf`
- [x] Record per organizzazione (connessioni, runner, memoria). Le scelte per progetto (dove gira, modelli) sono della fase 5
- [x] Compatibilità: `naming: 'legacy'` predefinito (nomi `<app>[-<org>]`); `migrateAgenticoNamespaces` con prova a secco (record, segreti, proprietari, chat, copia della memoria; `removeMoved` dopo il controllo)
- [x] Allineamento con il runner 2.0.0 (issue runner #1): abbinamento `{ app }`, `needs-grant`, etichette `x-runner-app`/`x-runner-project`
- [x] Typecheck, test (32 file / 154), build
- [x] Verifica sulle tre app con i pacchetti locali (Agentico e runner 2.0.0): Playbook typecheck e 698/698; CMS typecheck e 575/575; CRM typecheck e 976/981 (i 5 falliti sono della base, fuori dagli agenti)
- [x] README, llms.txt, CHANGELOG
- [x] Release 0.31.0 dopo la pubblicazione del runner 2.0.0 (dipendenza `^2.0.0`)

---

## CR-030 — Abbonamenti nel runner: predefiniti per abbonamento, modali a destra

**Stato:** ✅ done (0.28.0)
**Issue:** [#30](https://github.com/sherpadvisorylab/llmnative-agentico/issues/30)
**Priorità:** Alta
**Dipende da:** CR-026, CR-028; @llmnative/runner 1.4.0

### Motivazione

Gli abbonamenti (Claude Code, OpenCode Go) funzionano con un harness: i turni e le chat li usano dagli account del
tenant sul runner. In Cloud c'era una copia dello studio (il dispatcher di prima), con una schermata migliore: più
account in ordine, stato, nome, modello e ragionamento predefiniti. Un posto solo: il runner.

### Scope

- Modali delle impostazioni a destra, sovrapposte (quella sotto si attenua).
- Nel runner del namespace, `RunnerAccounts` 1.4.0 e, sotto ogni abbonamento, modello e ragionamento predefiniti.
- Server `GET/PUT runner-defaults` per namespace (persone: lettura; admin: scrittura); backend `runnerDefaults`.
- Harness: la chat parte sul modello predefinito del primo abbonamento che ne ha uno; ragionamento come effort
  (Claude Code) o variante (opencode).

### Checklist

- [x] Server, backend, harness, UI, test
- [x] Docs, CHANGELOG
- [x] Verifica in Playbook (build locali di runner 1.4.0 e Agentico: typecheck, 732 test)
- [x] Release 0.28.0

---

## CR-029 — Modelli dell'host nelle impostazioni

**Stato:** ✅ done (0.27.0)
**Issue:** [#29](https://github.com/sherpadvisorylab/llmnative-agentico/issues/29)
**Priorità:** Media
**Dipende da:** CR-022, CR-026

### Motivazione

F7 del piano (Playbook): il CRM tiene i provider AI sul suo server (le chiavi non arrivano al browser), quindi il
catalogo AI del browser è vuoto e il *Modello predefinito* delle impostazioni non ha voci. Agentico nel CRM deve usare
il modello scelto nelle sue impostazioni, Cloud o runner, invece di uno fisso.

### Scope

- `AgenticoSettingsConfig.models?: AgentExecutorModel[]`: i modelli che l'host offre (valore = id dell'host, `group`
  = provider); dati, il modale li elenca per `defaultModel` al posto del catalogo del browser.
- `defaultModel` resta salvato dallo `store` dell'host, che lo usa sul suo server.

### Checklist

- [x] Config, contesto, modale, test
- [x] README, llms.txt, CHANGELOG
- [x] Verifica nel CRM (build locale: typecheck, 899 test, build web)
- [x] Release 0.27.0

---

## CR-028 — Runner di proprietà dei namespace

**Stato:** ✅ done (0.26.0)
**Issue:** [#28](https://github.com/sherpadvisorylab/llmnative-agentico/issues/28)
**Priorità:** Alta
**Dipende da:** CR-027

### Motivazione

F6 del piano (Playbook): un server lo vede chi l'ha creato e i membri delle organizzazioni che ci girano, lo modificano chi
l'ha creato e i loro admin. Come per le memorie (CR-027) serve che un tenant possieda i suoi runner. Nel CMS invece
assegnare l'infrastruttura resta un'azione della piattaforma: la proprietà dei tenant è un'opzione dell'host.

### Scope

- `RunnerRecord.owners`; un namespace lavora solo su runner del progetto o suoi (route, assign, `hasRunner`).
- Con `tenantOwned.runners`: l'admin collega (codice, richiesta, installazione), modifica e rimuove i runner del suo
  namespace e ci mette il suo namespace; il predefinito del progetto resta della piattaforma.
- `tenantOwned.memories` per CR-027; senza opzione, runner e memorie sono della piattaforma.
- `GET me` con `administers`; impostazioni: un admin vede i suoi runner e *Aggiungi un runner* quando può.

### Checklist

- [x] Proprietari, isolamento nel routing, permessi, test
- [x] Opzione `tenantOwned` e test con e senza
- [x] Interfaccia per l'admin
- [x] Verifica in Playbook (tenantOwned acceso, test della memoria e della rotta)
- [x] Release 0.26.0

---

## CR-027 — Memorie di proprietà dei namespace

**Stato:** ✅ done (0.25.0)
**Issue:** [#27](https://github.com/sherpadvisorylab/llmnative-agentico/issues/27)
**Priorità:** Alta
**Dipende da:** CR-025

### Motivazione

F5 del piano (Playbook, `docs/piano-agentico-connessioni.md`): in Playbook ogni organizzazione gestisce la propria memoria,
isolata dalle altre, e la memoria di un runner è condivisa dalle organizzazioni che ci girano. Il modello di CR-025
(memorie della piattaforma assegnate ai namespace) non basta: serve che un tenant possieda le sue.

### Scope

- `MemoryRecord.owners`: i namespace che la amministrano; nessuno = memoria del progetto (piattaforma).
- Admin di un namespace: vede, aggiunge, modifica e assegna al proprio namespace solo le memorie che possiede; uscire da
  una memoria condivisa la lascia agli altri proprietari; l'ultimo la rimuove se nessun namespace la usa.
- Piattaforma: tutte.
- Scheda Memoria anche per gli admin; in Progetti l'admin sceglie la memoria del proprio namespace.
- `createMemories`: `share`, `unshare`, `put`, `keyOf` per un host che prende in carico le sue memorie.
- `GET me` con `hasRunner`.

### Checklist

- [x] Proprietari, permessi nel server, test (memorie proprie, condivise, uscita, rimozione)
- [x] Interfaccia: Memoria per gli admin, Progetti con la memoria del proprio namespace
- [x] Verifica in Playbook (memorie delle organizzazioni prese in carico, test, build)
- [x] Release 0.25.0

---

## CR-025 — Pacchetto server `@llmnative/agentico/server`

**Stato:** ✅ done (0.24.0)
**Issue:** [#25](https://github.com/sherpadvisorylab/llmnative-agentico/issues/25)
**Priorità:** Alta
**Dipende da:** CR-024, `@llmnative/runner` 1.2

### Motivazione

Decisione del 26/11/2026 (piano in Playbook, `docs/piano-agentico-connessioni.md`): in ogni host (CRM, CMS, Playbook) i
modelli, i runner e la memoria stanno nelle impostazioni di Agentico, sempre uguali. Oggi ogni host ha la sua logica sul
server (connessioni AI, flotta dei runner, inoltro al runner, memoria). Agentico diventa portabile con il client **e** il
server: l'host fornisce solo dove tiene dati e segreti.

Cambia un principio di CR-024: il pacchetto ora conosce il runner (`@llmnative/runner`, client e setup) perché è la
porta per installarlo e collegarlo. Resta senza segreti nel browser: tutto ciò che è segreto sta nel pacchetto server.

### Scope

- **Ingresso** `@llmnative/agentico/server`: Node puro, nessun React, nessuna dipendenza da Firebase o Hono.
- **Namespace** `<project>` o `<project>-<tenant>` (progetto senza trattino): tenant del runner e contenitore della memoria.
- **Porte dell'host**:
  - `identity(request)`: persona (id, nome), ruolo (`platform` | `admin` | `member`), progetto, tenant;
  - `records`: documenti non segreti per collezione;
  - `secrets`: segreti per nome.
  - Adattatori di riferimento: in memoria (test) e file JSON 0600 (Node).
- **`createAgenticoServer(options).handle(request)`**, rotte sotto un prefisso:
  - connessioni cloud del framework: il lato server di `AIConnectionStore` (verifica della chiave col provider prima di
    tenerla, account, ordine), proxy delle chiavi (CR-102) e risposta di un modello (`complete`);
  - runner: elenco, stato, collegamento chiedendo al runner (device flow, con il progetto) o con un codice, installazione
    via SSH con log, aggiornamento (predefinito, svuotamento), rimozione, assegnazione di un namespace (tenant e chiave sul
    runner), inoltro delle richieste di una persona al runner del suo namespace (`act-as-user`, chat in streaming);
  - memorie: elenco, aggiunta (indirizzo API, MCP, chiave), verifica, rimozione; ricerca e scrittura nel namespace;
  - progetti: namespace → runner, memoria.
- **Client del browser** `createAgenticoBackend({ baseUrl })`: `AIConnectionStore`, `RunnerFleet` di
  `@llmnative/runner/ui`, client del runner del namespace, memorie, progetti.

### Checklist

- [x] Porte, namespace, adattatori in memoria e su file
- [x] Connessioni cloud: store, verifica, proxy CR-102, complete
- [x] Runner: flotta (dal CMS), collegamento con progetto, installazione, assegnazione, inoltro
- [x] Memorie: store, verifica, ricerca e scrittura
- [x] Progetti
- [x] `handle(Request)` con i permessi per ruolo; nessun segreto nelle risposte né nei log
- [x] Client del browser
- [x] Test (provider, runner e memoria finti), build dell'ingresso server
- [x] README, llms.txt, CHANGELOG, STATUS

## CR-026 — Impostazioni: Connessioni, Memoria, Progetti

**Stato:** ✅ done (0.24.0)
**Issue:** [#26](https://github.com/sherpadvisorylab/llmnative-agentico/issues/26)
**Priorità:** Alta
**Dipende da:** CR-025

### Scope

- `<AgenticoProvider backend>`: con un backend, le impostazioni hanno le schede *Connessioni*, *Memoria*, *Progetti*.
- *Connessioni*: box cliccabili (`ListCard`) che aprono una `Modal`: *Cloud* (`AIConnections`), uno per runner (stato,
  versione, carico, account del runner con `RunnerAccounts`, svuota, rimuovi), *Aggiungi un runner* (`RunnersSettings` di
  `@llmnative/runner/ui`: installazione automatica o guidata, collegamento con la challenge).
- *Memoria*: box per memoria (indirizzo API, MCP, chiave che si scrive e non si rilegge, *Verifica*), *Aggiungi*.
- *Progetti*: namespace → runner, memoria, modificabili da chi amministra la piattaforma.
- Switch al posto delle checkbox (anche i provider del catalogo); l'harness del runner (CR-024) costruito da Agentico.

### Checklist

- [x] Prop `backend`, schede e permessi per ruolo
- [x] Connessioni a box, modali, Aggiungi un runner
- [x] Memoria, Progetti
- [x] Harness del runner dal backend; menu dei modelli dalle connessioni
- [x] Switch al posto delle checkbox
- [x] Test, verifica in un host (CMS sulla build locale: typecheck, 569 test, build), README, CHANGELOG, STATUS

---

## CR-024 — Harness dell'host: modelli che girano col loro ciclo di strumenti, per ogni agente

**Stato:** ✅ done (0.23.0)
**Issue:** [#24](https://github.com/sherpadvisorylab/llmnative-agentico/issues/24)
**Priorità:** Alta
**Dipende da:** CR-009, CR-016, CR-022

### Motivazione

Emersa il 26/11/2026 dal runner (`@llmnative/runner`, design in Playbook `docs/runner-extraction.md` §8). Le persone
collegano il proprio abbonamento (Claude Code) su un runner dell'host. Vogliono usarlo in Agentico come un modello qualunque,
accanto ai modelli API del tenant, con **tutti** gli agenti: l'orchestratore e i sottoagenti, con i loro strumenti.

Un esecutore (CR-003/CR-009) è per agente e lo scrive l'host. L'orchestratore, però, nasce dentro Agentico, e ripetere per
ogni sottoagente lo stesso ponte (prompt, strumenti via MCP, approvazioni, card) sarebbe codice duplicato in ogni host.
Agentico non deve conoscere il runner: niente dipendenze oltre al framework. Serve quindi una porta.

### Scope

- **Porta `AgenticoHarness`** (`<AgenticoProvider harness>`), che l'host implementa:
  - `models()`: i modelli che l'harness esegue adesso per la persona, per esempio «Claude Code · il tuo abbonamento».
    Una lista vuota vuol dire che non offre niente;
  - `turn()`: un turno, con prompt, strumenti, `callTool`, modello, allegati e stream di testo, ragionamento e passi;
  - `close?(chatId)`: la chat finita.
- **Esecutore costruito da Agentico**: per ogni agente senza `executor` proprio, Agentico ne compone uno accanto al
  catalogo (CR-009) a partire dalla porta.
  - **Prompt:** usa quelli dell'agente, `buildPrompt` al primo turno e `buildFollowUpPrompt` dopo.
  - **Strumenti:** sono quelli di `getTools`, serializzati in JSON Schema.
  - **Risposta:** la legge `parseResponse`.
  - **Riprova e modifica (CR-016):** l'esecutore riparte dalla chat così com'è in quel punto.
  - **Allegati:** passano all'harness.
  - **Modelli:** quelli dell'harness compaiono nel composer nel loro gruppo, accanto ai modelli API.
- **`runHostTool`** (esportato): esegue uno strumento chiamato da un harness come farebbe sul catalogo.
  - Chiede l'approvazione della persona quando serve (CR-008).
  - Mostra il passo, valida l'input e aggiunge la card (CR-014).
  - È ciò che fa oggi a mano `runOnServer` in Playbook, che potrà usarlo.
- **Schede dell'host nelle impostazioni** (`<AgenticoProvider settingsTabs>`): schede in più nella modale di CR-022,
  per esempio «I miei abbonamenti» del CMS, disegnate dall'host.
- Gli errori dell'harness (credito finito, nessun abbonamento) arrivano come errore del turno con il testo dell'host. La
  persona sceglie un modello API dal menu: il passaggio automatico è un'evoluzione successiva.

### Checklist

- [x] Tipi `AgenticoHarness`, `AgenticoHarnessTurn`, `AgenticoSettingsTab`; prop `harness` e `settingsTabs` del provider
- [x] `createHarnessExecutor(definition, harness)` e uso in `useAgent` per gli agenti senza esecutore
- [x] `runHostTool` (approvazione, passo, card, validazione) esportato
- [x] Schede dell'host nella modale delle impostazioni
- [x] Test: esecutore dall'harness (primo turno, seguito, strumenti con approvazione, parse), schede
- [x] README, llms.txt, CHANGELOG, STATUS; release; verifica nel CMS

## CR-023 — Routing: sottoagenti, strumenti e contesto per pagina

**Stato:** ✅ done (0.22.0)
**Issue:** [#23](https://github.com/sherpadvisorylab/llmnative-agentico/issues/23)
**Priorità:** Alta
**Dipende da:** —

### Motivazione

Emersa il 25/11/2026 dal CMS. Oggi cosa Agentico sa e offre in un punto dell'app è implicito e sparso nel codice
dell'host: il contesto arriva solo dalle pagine che chiamano `useAgenticoPageContext` o montano un anchor
(`useSubagentComponentContext`); l'orchestratore offre tutti i sottoagenti ovunque (salvo `onlyWhenAnchored`) e tutti i
cross-agent tools finché la chat non è legata a un sottoagente. Non c'è modo di vedere, né di cambiare, chi è attivo dove.

### Scope

Rivisto il 25/11/2026 dopo la prima prova: le regole per percorso che limitavano insieme sottoagenti e tools erano
difficili da leggere. Il modello segue come le persone ragionano ("cosa fa X e dove"):

- **Sottoagenti**: per ognuno i percorsi che lo attivano (espressioni regolari sul percorso, senza query e hash; assenti =
  ovunque, lista vuota = solo quando la chat è legata a lui) e i tools di raccolta dati che usa (assenti = i
  `crossAgentToolIds` del manifest).
- **Tools**: uno strumento può essere usato da tutti i sottoagenti (`everywhere`); altrimenti dai sottoagenti che lo
  nominano. Le due viste modificano la stessa relazione, tenuta dal lato del sottoagente.
- **Pagine**: il contesto per il modello per percorso, lista ordinata, vince la **prima** regola che corrisponde (gruppi
  `{nome}`, `{1}`, `{path}`); precede il contesto delle pagine/anchor nel prompt.
- **Dominio**: `resolveAgenticoRoute` (cosa è offerto su un percorso), `matchAgenticoPage`, `mergeAgenticoRouting` /
  `diffAgenticoRouting` (predefiniti dell'host + modifiche salvate altrove, solo le differenze), `validateAgenticoRouting`.
- **Provider**: `<AgenticoProvider route={{ path, defaults, store?, readOnly? }}>` — il percorso lo dà l'host (Agentico
  non dipende da un router). `useAgentico().route` e `useAgentico().routing`. Senza `route`: tutto offerto, come prima.
- **Orchestratore**: offre i sottoagenti i cui percorsi corrispondono e i tools che usano (più quelli usati ovunque). Un
  sottoagente a cui la chat è legata resta offerto con i suoi tools (`toolsOf`).
- **Impostazioni** (le regole si vedono dove si vede Agentico, non in una pagina dell'host): schede **Sottoagenti**
  (un riquadro per sottoagente: percorsi, descrizione, tools come badge; clic → modale sopra le impostazioni per
  cambiare percorsi e tools, provare un percorso, ripristinare), **Strumenti** (un riquadro per tool con i sottoagenti
  che lo usano o "tutti"; clic → modale per sceglierli), **Pagine** (contesto per percorso: prova, modifica, riordina,
  ripristina). Modifiche salvate dall'host (`route.store`, `route.readOnly`).
- Decide cosa Agentico **propone**, non è un controllo di accesso.

### Checklist

- [x] Dominio: tipi, resolve, match pagine, merge, diff, validate
- [x] Provider: prop `route`, cosa è offerto nel contesto
- [x] Orchestratore: filtro sottoagenti e tools, tools del sottoagente legato, contesto della pagina nel prompt
- [x] Impostazioni: schede Sottoagenti, Strumenti, Pagine con le modali di modifica impilate
- [x] Test (122 verdi)
- [x] README, llms.txt, CHANGELOG
- [x] Verifica sul CMS: typecheck, 549 test e build verdi sulla build locale; provata nel browser (schede, modali impilate, switch Attivo)
- [x] Release 0.22.0
- [x] 0.22.1: «Prova un percorso» come pulsante che filtra i riquadri (in Pagine: «Vale» / «Superata dalla n.»), switch «Attivo» nella testata dell'editor, niente campo Flag né riquadro «In questa pagina»

---

## CR-022 — Impostazioni di Agentico in una sua modale, con i connettori AI

**Stato:** ✅ done (0.21.0)
**Issue:** [#22](https://github.com/sherpadvisorylab/llmnative-agentico/issues/22)
**Priorità:** Alta
**Dipende da:** CR-132, CR-134 (framework)

### Motivazione

Emersa il 15/11/2026. Oggi le impostazioni di Agentico (modello di partenza, ragionamento, provider ammessi, ordine) arrivano
dall'host: in parte fisse nel codice, in parte da variabili che Agentico non gestisce. Agentico deve avere le sue impostazioni
e una modale per cambiarle, e da lì anche collegare i provider AI, abbonamenti compresi, come fa lo studio.

### Scope

- **Schema delle impostazioni** dichiarato da Agentico (modello di partenza per provider, ragionamento, provider e modelli ammessi,
  ordine, titoli automatici delle chat, allegati…), con valori di partenza.
- **Mostra o fissa, dal codice dell'host**: per ogni impostazione l'host sceglie se mostrarla nella modale o fissarne il valore
  (non modificabile), come per le verticali di progetto. Senza indicazioni: mostrata.
- **Modale "Impostazioni"** dal pannello: le impostazioni mostrate, e la sezione **Connettori** con `AIConnections` del
  framework (CR-134): chiavi, account, ordine, e i connettori a abbonamento che l'host registra, con il runner configurabile.
- **Archivio**: impostazioni e connessioni passano dalla porta dell'host (lo store di CR-013 per le impostazioni,
  `AIConnectionStore` per i segreti): niente valori fissi nel pacchetto, niente variabili d'ambiente lette da Agentico.
- Un host senza runner non mostra gli abbonamenti (nessun connettore registrato).

### Checklist

- [x] Schema, contesto, modale, sezione Connettori
- [x] Test: 23 file / 104 test (5 nuovi)
- [x] Playbook come host: adottato con la release (connettori del framework, Claude Code come connettore dell'host)
- [x] README, llms.txt, CHANGELOG, versione 0.21.0

---

## CR-021 — Azioni sulle card degli eventi e testo precompilato

**Stato:** ✅ done (0.20.0)
**Issue:** [#21](https://github.com/sherpadvisorylab/llmnative-agentico/issues/21)
**Priorità:** Alta
**Dipende da:** CR-019 (eventi dell'host)

### Motivazione

Emersa nel Playbook il 12/11/2026. Quando una CR si blocca in attesa di una persona, la chat deve mostrare le domande
dell'agente e permettere di chiedere chiarimenti a Jonny e rispondere da lì, senza aprire GitHub.

### Scope

- `ThreadEvent.actions`: pulsanti sulla card dell'evento. `ThreadEvent.open`: corpo mostrato subito.
- `ThreadEventsSource.onAction(event, actionId, chat)`:
  - `chat.compose(text)` precompila il campo di testo della chat aperta;
  - `chat.send(text)` lo invia come messaggio della persona. Se un turno è in corso, lo precompila invece di inviarlo.
- `useAgentico().compose(text)` e `draft`.

### Checklist

- [x] Dominio, contesto (`compose`, `draft`), composer, card con le azioni
- [x] Test: 22 file / 98 test
- [x] Playbook come host contro la build locale (le domande delle CR bloccate, Chiedi a Jonny, Rispondi): typecheck, 90 file / 683 test
- [x] README, llms.txt, CHANGELOG, versione 0.20.0

---

## CR-020 — Immagini in vista ed eventi in corso

**Stato:** ✅ done (0.19.0)
**Issue:** [#20](https://github.com/sherpadvisorylab/llmnative-agentico/issues/20)
**Priorità:** Media
**Dipende da:** CR-017 (allegati), CR-019 (eventi dell'host)

### Motivazione

Emersa nel Playbook il 12/11/2026:
- un'immagine incollata in un messaggio, una volta inviato, restava solo come icona di allegato;
- nella chat non si capiva quali attività degli agenti fossero ancora in corso.

### Scope

- Anteprime delle immagini di un messaggio della persona (`attachmentPreviews`):
  - JPEG di al massimo 480 px per lato, le prime 4, disegnate nel browser e salvate con la chat;
  - un clic apre l'anteprima più grande; il file originale non viene mai salvato.
- `ThreadEvent.running`: uno spinner al posto dell'icona, la card evidenziata.

### Checklist

- [x] `imagePreview.ts`, useAgent, bolla della persona, card dell'evento
- [x] Test: 21 file / 96 test
- [x] Playbook come host contro la build locale: typecheck, 89 file / 681 test
- [x] README, llms.txt, CHANGELOG, versione 0.19.0

---

## CR-019 — Attività degli altri agenti nella chat

**Stato:** ✅ done (0.18.0)
**Issue:** [#19](https://github.com/sherpadvisorylab/llmnative-agentico/issues/19)
**Priorità:** Alta
**Dipende da:** CR-018 (sessioni di una chat, chi parla)

### Motivazione

Emersa nel Playbook il 12/11/2026. La chat di progetto, divisa in sessioni, deve diventare la cronologia di tutto
quello che succede: oltre ai messaggi della persona e di Jonny, anche il lavoro degli altri agenti, ognuno con il suo
avatar.

### Scope

- Ogni voce del log ha `at`, l'ora in cui nasce, salvata con la chat. La ripresa di una chat salvata non la inventa.
- `<AgenticoProvider threadEvents>`: `ThreadEventsSource` con `load(thread, from, to)` e `subscribe`. `ThreadEvent`
  ha `id`, `at`, `author`, `title` e, opzionali, `body`, `badge`, `href`, `icon`.
- Il pannello mostra gli eventi tra i turni in ordine di tempo (`placeEvents`), come card compatte con l'avatar nella
  colonna di sinistra:
  - nella sessione aperta, dall'ultimo messaggio della sessione precedente;
  - in ogni sessione precedente, fino al suo ultimo messaggio.
- Filtro "Solo la conversazione" nell'header, ricordato dal browser. Il modello non legge mai gli eventi.

### Checklist

- [x] `at` sulle voci, dominio `threadEvents.ts`, provider, `ThreadEvents.tsx`, log, pannello, sessioni precedenti
- [x] Test: 21 file / 93 test
- [x] Playbook come host contro la build locale (eventi dell'Attività del progetto): typecheck, 89 file / 678 test
- [x] README, llms.txt, CHANGELOG, versione 0.18.0

---

## CR-018 — Sessioni di una chat e chi parla

**Stato:** ✅ done (0.17.0)
**Issue:** [#18](https://github.com/sherpadvisorylab/llmnative-agentico/issues/18)
**Priorità:** Alta
**Dipende da:** CR-010 (inizio di una chat), CR-013 (chat tenute dall'host)

### Motivazione

Emersa nel Playbook il 12/11/2026. La persona vuole vivere la chat con l'orchestratore di un progetto come una
sola chat, divisa in sessioni di lavoro. Ogni sessione ha il suo contesto, e scorrendo in alto compare la sessione
precedente. Vuole anche capire chi parla: le chat sono dell'organizzazione e più persone scrivono nella stessa.

### Scope

- `SubagentManifest.thread(params)`: le chat salvate dello scope con la stessa chiave, anche di subagent diversi,
  sono sessioni di una chat.
  - Il pannello mostra le precedenti sopra quella aperta, solo da leggere, una per volta quando la persona scorre
    in cima. In cima c'è anche il pulsante "Sessione precedente".
  - Ogni sessione ha un separatore con titolo, inizio e "Continua questa sessione". Prima di quella aperta c'è
    "Questa sessione".
  - La posizione di scorrimento resta dov'era. Il modello legge solo la sessione aperta.
- `SubagentManifest.speaker(params)`: avatar e nome all'inizio di ogni turno dell'agente.
- `<AgenticoProvider person>`: un messaggio della persona porta `author`, salvato con la chat e mostrato accanto
  alla bolla. Senza immagine si usa `Identicon` del nome.
- `chatThreadOf`, `earlierSessions`, `ChatAuthor`; i18n in en, it, de.
- Fuori scope: le card delle attività di altri agenti nella chat, inserite dall'host. Va in una CR successiva.

### Checklist

- [x] Dominio (`chatThread.ts`), manifest, autore su useAgent e runner, provider
- [x] Pannello (`EarlierSessions`), avatar nel log
- [x] Test: 20 file / 88 test
- [x] Playbook come host contro la build locale: typecheck, 88 file / 677 test
- [x] README, llms.txt, CHANGELOG, versione 0.17.0

---

## CR-017 — Allegati per l'esecutore

**Stato:** ✅ done (0.16.0)
**Issue:** [#17](https://github.com/sherpadvisorylab/llmnative-agentico/issues/17)
**Priorità:** Alta
**Dipende da:** CR-003 (subagent remoti), CR-124 del framework (allegati incollati)

### Motivazione

Emersa nel Playbook l'11/11/2026: con Claude Code sul server il composer non offriva gli allegati; la persona vuole
trascinare un file o incollare uno screenshot come negli assistenti degli IDE.

### Scope

- `AgentExecutor.attachments`: il composer offre gli allegati anche sui modelli dell'esecutore; il turno li riceve come
  `attachments` (`AIAttachment[]`), i nomi sul messaggio. `useAgent().executorAttachments`.
- Riprova e Modifica rimandano il testo, non i file (non sono tenuti nella chat).

### Checklist

- [x] Contratto, turno, composer
- [x] Test: 19 file / 83 test
- [x] README, llms.txt, CHANGELOG, versione 0.16.0

---

## CR-016 — Riprova e modifica di un messaggio della persona

**Stato:** ✅ done (0.15.0)
**Issue:** [#16](https://github.com/sherpadvisorylab/llmnative-agentico/issues/16)
**Priorità:** Alta
**Dipende da:** CR-003 (subagent remoti), CR-009 (esecutore accanto al catalogo)

### Motivazione

Emersa nel Playbook l'11/11/2026: come negli assistenti degli IDE, la persona vuole tornare a un suo messaggio
(una risposta fermata, una domanda scritta male) e ripartire da lì, invece di aggiungere messaggi in coda.

### Scope

- Riprova da qui e Modifica accanto a ogni messaggio della persona, al passaggio del mouse (e da tastiera), spenti
  mentre un turno gira. Modifica rimette il testo nel composer ("Modifichi un messaggio · Annulla").
- `useAgent().rewind(entryId, text?)`: chat e history del modello tagliate al messaggio (`historyAt`, la lunghezza
  della history quando è stato inviato), poi il messaggio è rimandato. Messaggi senza `historyAt` (prima di 0.15.0,
  il messaggio d'apertura) senza azioni.
- Esecutore: `canRewind` per offrire il ritorno; il turno successivo porta `rewound: { activity }`, la chat com'è
  ora (dopo un turno sul catalogo, il log prima del messaggio inviato). Senza `canRewind`, niente azioni.
- Conferma quando dopo il messaggio ci sono passi fatti: restano fatti, la conferma li elenca.

### Checklist

- [x] rewind, historyAt, rewound, canRewind
- [x] Azioni sulla bolla, composer in modifica, conferma, i18n en/it/de
- [x] Test: 18 file / 79 test
- [x] README, llms.txt, CHANGELOG, versione 0.15.0

---

## CR-015 — Continua senza AI solo se l'agente ha un risultato senza modello

**Stato:** ✅ done (0.14.0)
**Issue:** [#15](https://github.com/sherpadvisorylab/llmnative-agentico/issues/15)
**Priorità:** Media

### Motivazione

Emersa nel Playbook il 06/11/2026: quando il modello fallisce (es. il limite settimanale di un abbonamento) una
chat offriva "Continua senza AI", che non dà nulla.

### Scope

- `AgentDefinition.offersFallback` (default true); false = solo Riprova. `useAgent().offersFallback`.

### Checklist

- [x] Flag, barra dell'errore
- [x] Test: 17 file / 75 test
- [x] README, llms.txt, CHANGELOG, versione 0.14.0

---

## CR-014 — Card nei messaggi della chat

**Stato:** ✅ done (0.13.0)
**Issue:** [#14](https://github.com/sherpadvisorylab/llmnative-agentico/issues/14)
**Priorità:** Alta
**Dipende da:** CR-004 (messaggi a parti)

### Motivazione

Emersa nel Playbook il 06/11/2026: ciò che un agente prepara per la persona (la bozza di una CR) si mostra meglio
dove nasce nella chat, come card con le sue azioni, che come avviso sopra il prompt.

### Scope

- Parte `card` (titolo, badge, corpo, `details` con Vedi in una modale laterale, azioni dell'host, `data`, `outcome`),
  salvata con la chat. `AgentTool.card`, `turn.onCard`, `AgentDefinition.onCardAction` (esito nella card, pulsanti
  spenti, anche su una chat riaperta), `useAgent().cardAction`. Componenti del framework.

### Checklist

- [x] Parte, agganci per strumento ed esecutore, azione
- [x] Resa, Vedi, i18n en/it/de
- [x] Test: 17 file / 73 test; verificato sul Playbook con la build locale
- [x] README, llms.txt, CHANGELOG, versione 0.13.0

---

## CR-013 — Chat salvate tenute anche dall'host

**Stato:** ✅ done (0.12.0)
**Issue:** [#13](https://github.com/sherpadvisorylab/llmnative-agentico/issues/13)
**Priorità:** Alta
**Dipende da:** CR-003 (chat per entità)

### Motivazione

Emersa nel Playbook il 06/11/2026: una chat è una sorgente del progetto dalla nascita; la devono vedere gli altri
dell'organizzazione e non deve perdersi cambiando browser. Lo store viveva nel localStorage di un browser.

### Scope

- `EntityChatBackend` (`load`, `save`, `remove`) in `configureEntityChatStore`; scritture anche al backend in
  background; `syncEntityChats(scopeId)` all'apertura dello scope (più recente vince per `changedAt`, tolte le chat
  sparite dal backend, mandate quelle mai mandate); una rimozione rifiutata torna con la sync.

### Checklist

- [x] Backend, sync, provider
- [x] Test: 16 file / 71 test
- [x] README, llms.txt, CHANGELOG, versione 0.12.0

---

## CR-012 — Livello di ragionamento dei turni sul catalogo AI

**Stato:** ✅ done (0.11.0)
**Issue:** [#12](https://github.com/sherpadvisorylab/llmnative-agentico/issues/12)
**Priorità:** Alta
**Dipende da:** CR-010, CR-122 del framework (`reasoning` sulla richiesta)

### Motivazione

Emersa nel Playbook il 06/11/2026: l'app imposta per provider quanto ragiona il modello delle sue chat; un turno sul
catalogo AI non mandava nulla.

### Scope

- `AgentExecutor.catalogReasoning(params, provider)`: il livello dei turni della chat su quel provider; ogni
  richiesta del turno (i suoi giri e quella di chiusura) lo porta come `reasoning`. Peer del framework invariato.

### Checklist

- [x] `catalogReasoning`, mandato su ogni richiesta di un turno sul catalogo
- [x] Test: 15 file / 68 test
- [x] README, llms.txt, CHANGELOG, versione 0.11.0

---

## CR-011 — Titoli delle chat scritti dal modello, modificabili

**Stato:** ✅ done (0.10.0)
**Issue:** [#11](https://github.com/sherpadvisorylab/llmnative-agentico/issues/11)
**Priorità:** Alta
**Dipende da:** CR-010 (catalogo limitato per chat)

### Motivazione

Emersa nel Playbook il 06/11/2026: lo storico (e le liste dell'host) chiamano una chat con i parametri con cui è
partita ("crm · Jonny"): molte chat sembrano uguali; una chat in cui la persona non ha mai scritto resta lo stesso.

### Scope

- `SubagentManifest.autoTitle`: dopo un turno una chat con un messaggio della persona e senza un titolo suo ne
  riceve uno dal modello, letto dalla chat intera (3-6 parole nella sua lingua, prompt `chatTitle` en/it), con un
  modello del catalogo che la chat può usare (quello scelto, altrimenti il primo ammesso); senza, il titolo resta.
- Una volta per scope e sessione: le chat salvate prima senza titolo lo ricevono; quelle conversazionali senza
  messaggi della persona sono tolte, e non si salvano più.
- `name`/`namedBy` nello snapshot, conservati; `chatTitle`, `chatHasPersonMessage`, `renameEntityChat` (il titolo
  della persona non è mai sostituito; vuoto: torna automatico), `onEntityChatsChange`.
- Storico: mostra `chatTitle`, azione Rinomina (modale del framework).

### Checklist

- [x] Store: name, namedBy, chatTitle, renameEntityChat, onEntityChatsChange
- [x] Titolo dopo un turno, passaggio una volta per sessione, prompt en/it
- [x] Storico: titolo, rinomina
- [x] Test: 15 file / 68 test; verificato sul Playbook con la build locale
- [x] README, llms.txt, CHANGELOG, versione 0.10.0

---

## CR-010 — Data d'inizio di una chat, e catalogo AI limitato per chat

**Stato:** ✅ done (0.9.0)
**Issue:** [#10](https://github.com/sherpadvisorylab/llmnative-agentico/issues/10)
**Priorità:** Alta
**Dipende da:** CR-003 (chat per entità, storico), CR-009 (esecutore accanto al catalogo)

### Motivazione

Emersa nel Playbook il 06/11/2026. (1) Una chat salvata tiene solo `savedAt`, riscritto a ogni turno: riaperta,
una chat di ore prima sale in cima allo storico come "adesso" e la persona non riconosce più quale fosse.
(2) L'host può ammettere in una chat solo alcuni provider (nel Playbook: quelli di un progetto), ma accanto a un
esecutore il composer offre ogni modello del catalogo.

### Scope

- `EntityChatSnapshot.startedAt`: messo al primo salvataggio, conservato da ogni salvataggio successivo (una chat
  salvata prima: il suo `savedAt`). `listEntityChats` ordina per inizio, il più recente prima.
- Storico: il tempo dall'inizio; nel tooltip inizio e ultimo messaggio (i18n en/it/de).
- `AgentExecutor.catalogProviders(params)`: i provider del catalogo AI su cui la chat può girare (assente: tutti).
  Il composer elenca solo i loro modelli; un modello scelto di un altro provider non si usa: il primo modello
  dell'esecutore, altrimenti il primo ammesso del catalogo.

### Checklist

- [x] `startedAt` nello store (`chatStartedAt`), storico (mostrato, ordinato, tooltip), i18n en/it/de
- [x] `catalogProviders`: modelli offerti, modello usato (anche al primo turno, prima del render)
- [x] Test: 14 file / 65 test; verificato sul Playbook (typecheck, 599 test, build) con la build locale
- [x] README, llms.txt, CHANGELOG, versione 0.9.0

---

## CR-009 — Esecutore accanto al catalogo AI

**Stato:** ✅ done (0.8.0)
**Issue:** [#9](https://github.com/sherpadvisorylab/llmnative-agentico/issues/9)
**Priorità:** Alta
**Dipende da:** CR-003 (subagent remoti), CR-121 del framework (badge del gruppo)

### Motivazione

Emersa nel Playbook il 06/11/2026: l'orchestratore del progetto in chat gira via API (con i suoi tool) o su un
harness sul server (Claude Code, opencode), scelto con il modello; un solo agente, un solo menu.

### Scope

- `AgentExecutor.alongside`: l'agente resta del catalogo AI; solo i turni con un modello dell'esecutore vanno a
  `executor.turn` (`first` al primo dei suoi turni nella chat, di nuovo dopo una riapertura).
- Il composer mostra i modelli dell'esecutore e poi quelli del catalogo; `catalogGroup(provider, label)` dà
  gruppo e badge ai modelli del catalogo; `groupBadge` sui modelli dell'esecutore. Allegati solo sul catalogo.
- `useAgent`: `alongside`, `catalogGroup`; `selectedModel` è un modello dell'uno o dell'altro.

### Checklist

- [x] `alongside`, `catalogGroup`, `AgentExecutorModel`, `AgentModelGroupBadge`; `useAgent`, composer
- [x] Test (turni all'esecutore solo con i suoi modelli, `first`, gruppi e badge): 13 file / 61 test
- [x] README, llms.txt, CHANGELOG, versione 0.8.0

---

## CR-008 — Approvazione della persona per i tool rischiosi

**Stato:** ✅ done (0.7.0)
**Issue:** [#8](https://github.com/sherpadvisorylab/llmnative-agentico/issues/8)
**Priorità:** Alta
**Dipende da:** CR-005 (domande ancorate)

### Motivazione

Emersa nel Playbook il 05/11/2026: l'orchestratore del progetto in chat agisce per la persona (chiude CR,
mette in pausa, rilascia). La conferma di un'azione rischiosa era affidata al modello (un parametro
`confirmed` dichiarato da lui): niente garantiva che la persona avesse detto sì a quell'azione.

### Scope

- `AgentTool.needsApproval?: boolean | ((input) => boolean)`, `describeApproval?(input)`.
- `useAgent`: prima di eseguire un tool che la chiede, il turno si ferma su una domanda in un messaggio
  suo (`approval-<id della chiamata>`, parte `approval`), ancorata in fondo come le altre (CR-005):
  "Approvi? <azione>", Approva / Rifiuta e un motivo libero. Le chiamate di un round: una alla volta,
  prima che ne giri una.
- Approvato: il tool gira. Rifiutato: non gira, il modello riceve `toolRejected` (pacchetto di prompt)
  con il motivo. Stop durante l'attesa: il turno si ferma.
- La risposta resta nella chat.

### Checklist

- [x] `needsApproval`, `describeApproval`, `src/domain/approval.ts`, domanda in `useAgent`, `toolRejected`, i18n en/it/de
- [x] Test (attesa e approvazione, rifiuto con motivo, stop, tool senza approvazione invariati): 13 file / 60 test
- [x] README, llms.txt, CHANGELOG, versione 0.7.0
- [x] Verificato nel Playbook (typecheck, test e build con 0.7.0)

---

## CR-007 — Subagent conversazionali

**Stato:** ✅ done (0.6.0)
**Issue:** [#7](https://github.com/sherpadvisorylab/llmnative-agentico/issues/7)
**Priorità:** Alta
**Dipende da:** CR-004 (messaggi a parti)

### Motivazione

Emersa nel Playbook il 04/11/2026 (orchestratore del progetto in chat). Un subagent non remoto che
conversa con il modello e usa dei tool, senza un risultato da applicare, mostrava ogni risposta come un
risultato: "Risposta ricevuta", anteprima JSON e "Salva il risultato in… / Esporta come JSON".

### Scope

- `AgentDefinition.conversational?: boolean`.
- `useAgent`: la risposta di testo di un agente conversazionale è una parte `text` del turno (resa con
  `ChatMarkdown`, salvata con la chat), non un dettaglio sotto "Risposta ricevuta".
- `SubagentRunner`: nessun risultato tenuto (niente anteprima né destinazioni), al primo turno, ai
  successivi e al Riprova. `parseResponse` gira comunque (ciò che risolvono `run`/`sendMessage`).
- Gli agenti senza il flag non cambiano.

### Checklist

- [x] `AgentDefinition.conversational`, parte di testo in `useAgent`, nessun risultato in `SubagentRunner`
- [x] Test (risposta come parte di testo al primo turno e al seguito; agenti senza flag invariati): 12 file / 56 test
- [x] README, llms.txt, CHANGELOG, versione 0.6.0
- [x] Verificato nel Playbook (typecheck, test e build con 0.6.0)

---

## CR-006 — Comandi slash del subagent nel prompt

**Stato:** ✅ done (0.5.0) — parte Agentico; verifica nel Playbook e pubblicazione npm a cura della sessione principale
**Issue:** [#6](https://github.com/sherpadvisorylab/llmnative-agentico/issues/6)
**Priorità:** Alta
**Dipende da:** CR-003 (controlli del subagent)

### Motivazione

Emersa nel Playbook il 27/10/2026 (agente di progettazione). L'agente remoto ha comandi propri
(es. `/to-spec`) che oggi la persona deve ricordare e scrivere a mano. Il `Chatbot` del framework ha
già `commands?: EditorCommand[]` e `commandsTrigger` (default `/`): un menu sul trigger, e un comando
senza handler inserisce `/nome ` nel testo. Agentico fa passare al composer di un task solo le azioni
(`SubagentControls.actions`) e il contenuto sopra il composer.

### Scope

- `SubagentControls.commands?: EditorCommand[]` (il tipo del framework, importato da `@llmnative/react` come `ChatbotAction`), portato come le
  azioni (identità stabile con `useMemo`, stesso hook `registerSubagentControls`) e passato al
  `Chatbot` del task (`commands`). Scelta: nei controlli e non nel manifest, perché il manifest è
  dominio (niente tipi della UI) e i controlli sono già il posto di ciò che l'host mette nel prompt;
  così i comandi possono anche dipendere dallo stato dell'host (parametri, task, `running`).
- Il testo del comando arriva al turno dell'esecutore come `text` del messaggio (es. `/to-spec`),
  senza nulla di speciale: cosa vuol dire lo decide l'host.
- Niente comandi mentre le domande ancorate (CR-005) sostituiscono il composer (il composer non c'è).
  Mentre un turno è in corso il composer resta scrivibile e l'invio aspetta (Stop): i comandi restano
  disponibili come il resto del testo.
- Test, README, llms.txt, CHANGELOG, versione 0.5.0.

### Checklist

- [x] `SubagentControls.commands`, `AgenticoTask.composerCommands`, `Chatbot commands`
- [x] Test (menu sul `/`, testo inviato all'esecutore, niente composer con domande ancorate): 11 file / 54 test
- [x] README, llms.txt, CHANGELOG, versione 0.5.0
- Nota: col framework 1.35 un `Chatbot` con `commands` non invia con Invio (solo col pulsante): da
  correggere nel framework, Agentico non ci può fare nulla
- [ ] Verificato nel Playbook: a cura della sessione principale
- [ ] Release: pronta in 0.5.0 (commit locale, niente tag/push/npm in questa sessione)

---

## CR-005 — Pannello ridimensionabile e domande ancorate in fondo

**Stato:** ✅ done (0.4.0) — parte Agentico; verifica nel Playbook e pubblicazione npm a cura della sessione principale
**Issue:** [#5](https://github.com/sherpadvisorylab/llmnative-agentico/issues/5)
**Priorità:** Alta
**Dipende da:** CR-004

### Motivazione

Emersa nel Playbook il 27/10/2026 (agente di progettazione). La colonna di Agentico ha una larghezza
fissa (420 px): stretta per tabelle e piani lunghi, larga su schermi piccoli. Le domande dell'agente
compaiono nel thread che scorre, sotto la bolla dell'utente fissata in cima, con il composer ancora
aperto: poco spazio per leggere, e non è chiaro che la conversazione aspetta una risposta. Claude Code
e Cursor ancorano le domande in fondo, al posto del prompt.

### Scope

- **Pannello ridimensionabile**: il bordo interno (verso la pagina) si trascina col puntatore; è un
  `role="separator"` focalizzabile (frecce, Shift, Home/End), doppio clic per il default; limiti min/max
  (320 px … 60vw); larghezza salvata per browser in `localStorage` (`agentico:panel-width`, try/catch).
  Props di `<Agentico>`: `defaultWidth`, `minWidth`, `maxWidth` (px o `'<n>vw'`), `onWidthChange`.
  Il framework non ha uno splitter: maniglia in Agentico, solo token del tema.
- **Domande ancorate**: le domande senza risposta dell'ultimo messaggio dell'agente (turno non fermato
  né fallito, rispondibili) vanno in fondo al pannello al posto del composer, alte quanto serve fino
  all'area della chat e poi con scroll interno; Stop mentre il turno è in corso. Intanto la bolla
  dell'utente non resta fissata in cima. Con la risposta (o il turno fermato) tornano nel thread in sola
  lettura e il composer ricompare. Domande senza risposta di una chat ricaricata: ancorate e
  rispondibili.
- Test, README, llms.txt, CHANGELOG, versione 0.4.0.

### Checklist

- [x] `usePanelWidth` + `AgenticoResizeHandle` (`src/presentation/panelWidth.ts`,
  `src/presentation/AgenticoResizeHandle.tsx`): trascinamento con pointer capture, tastiera, doppio clic,
  clamp anche al ridimensionamento della finestra, `localStorage` in try/catch
- [x] Props `defaultWidth`/`minWidth`/`maxWidth`/`onWidthChange`, export `AgenticoProps`,
  `AgenticoPanelSize`, `AGENTICO_MIN_WIDTH`, `AGENTICO_MAX_WIDTH`, `AGENTICO_WIDTH_STORAGE_KEY`
- [x] `findDockedQuestions` + `QuestionsPart` (`AgentActivityLog.tsx`); il thread salta la parte
  ancorata e non fissa la bolla dell'utente (`pinUserMessages`); sezione ancorata con `ChatQuestions`
  (`autoFocus`) e Stop al posto del composer
- [x] Chat ricaricata: già rispondibile (le voci del seed sono nella conversazione viva); ora ancorata,
  coperta da test (la risposta avvia un nuovo turno con `answers`)
- [x] i18n `resizePanel`, `resizePanelHint`, `pendingQuestions`, `stop` (en/it/de)
- [x] Test (11 file / 52 test, nuovo `tests/unit/panel.test.tsx`), README, llms.txt, CHANGELOG
- [ ] Verificato nel Playbook: a cura della sessione principale
- [ ] Release: pronta in 0.4.0 (commit locale, niente tag/push/npm in questa sessione)

---

## CR-004 — Messaggi a parti: testo, ragionamento, passi, domande

**Stato:** ✅ done (0.3.0) — parte Agentico; verifica nel Playbook e pubblicazione npm a cura della sessione principale
**Issue:** [#4](https://github.com/sherpadvisorylab/llmnative-agentico/issues/4)
**Priorità:** Alta
**Dipende da:** CR-109 di `@llmnative/react` (componenti di chat)

### Motivazione

Emersa nel Playbook il 26/10/2026 (agente di progettazione). Oggi un messaggio dell'agente è testo con
un parser Markdown fatto in casa (grassetto, codice, link): tabelle ed elenchi escono grezzi; il
ragionamento del modello, quando arriva, si mescola alla risposta; le domande sono testo. Gli altri
chatbot dividono una risposta in parti, ognuna con il suo componente.

### Scope

- **Modello a parti** del messaggio dell'agente, sul modello del Vercel AI SDK / AG-UI: `text`,
  `reasoning`, `tool` (i passi, raggruppati e richiudibili), `questions`. L'executor di un subagent
  remoto (CR-003) le emette: `onText` resta per compatibilità, si aggiungono `onReasoning` e
  `onQuestions`.
- **Rendering** con i componenti del framework (CR-109): `ChatMarkdown` per il testo (al posto
  dell'`InlineMarkdown` attuale), `ChatReasoning`, i passi raggruppati, `ChatQuestions`.
- **Risposta alle domande**: le risposte scelte tornano all'executor come messaggio strutturato
  (`answers`), non come testo da interpretare; il subagent decide come inoltrarle (il Playbook le passa
  allo strumento `question` di opencode).
- Il messaggio dell'utente fissato in cima (sticky) senza sovrapporsi al testo sotto.
- Chat salvate (`EntityChatSnapshot`) compatibili: le parti si salvano e si ricaricano.
- Test, README/docs, CHANGELOG.

### Checklist

- [x] Modello a parti ed executor (`onReasoning`, `onQuestions`, risposte strutturate): `AgentMessagePart`
  (`text` | `reasoning` | `tool` | `questions`) in `AgentActivityEntry.parts` (`src/domain/messageParts.ts`);
  `onText(text, { id?, done? })` compatibile, `onReasoning(text, { id?, done?, duration? })` con durata
  misurata, `onQuestions(questions, { id? }) → Promise<answers>`; risposte date dopo il turno → nuovo turno
  con `AgentExecutorTurn.answers = { id, answers }` e `text` vuoto; `useAgent().answerQuestions`
- [x] Rendering con `ChatMarkdown` (al posto di `InlineMarkdown`, `streaming` mentre arriva), `ChatReasoning`,
  passi consecutivi in un gruppo richiudibile (`Tree` del framework), `ChatQuestions` (sola lettura una volta
  risposto, resta nello storico)
- [x] Messaggio dell'utente in cima senza sovrapposizioni: sticky dentro il proprio turno (un `<li>` per
  turno), `z-20` e sfondo pieno; non spunta più sotto la bolla del turno dopo
- [x] Chat salvate compatibili: le parti si salvano e si ricaricano (`EntityChatActivityEntry.parts`); le chat
  senza parti mostrano `detail` in Markdown (test)
- [x] Test (10 file / 44 test, nuovo `tests/unit/messageParts.test.tsx`), README, llms.txt, CHANGELOG
- [ ] Verificato nel Playbook (domande di BMAD e di Matt interattive, tabelle, ragionamento richiudibile): a cura della sessione principale
- [ ] Release: pronta in 0.3.0 (commit e tag `v0.3.0`, `@llmnative/react` ^1.34). Gate: `tsc --noEmit` 0 errori,
  `npm test` 10 file / 44 test, `npm run build` OK, `npm pack --dry-run` OK. Pubblicazione npm: a cura della sessione principale

---

## CR-003 — Subagent remoti, avvio diretto, chat per entità, azioni del pannello

**Stato:** ✅ done — rilasciato in 0.2.0
**Issue:** [#3](https://github.com/sherpadvisorylab/llmnative-agentico/issues/3)
**Priorità:** Alta
**Dipende da:** CR-001

### Motivazione

Playbook ha un agente di progettazione che non è un modello: è una sessione opencode su un server,
con la sua memoria, che risponde a pezzi e intanto scrive file. Oggi ogni turno di un subagent va
al provider AI di Agentico (`useAgent` → `provider.complete`), e un subagent si avvia solo
dall'orchestratore. Un provider finto non va bene: niente streaming, prompt di Agentico da
ripulire, l'orchestratore che userebbe lo stesso modello. Servono:
- un esecutore dell'host per i turni;
- l'avvio diretto da una pagina;
- la chat legata all'entità;
- i pulsanti dell'host nel pannello.

### Scope

- `AgentDefinition.executor` (`AgentExecutor`). Quando c'è, `useAgent` gli passa i turni invece
  di passarli al provider: riceve il testo della persona, riporta la risposta mentre cresce
  (`onText`) e i passi dell'agente (`onStep`). Non servono modello, prompt né fallback, e la
  conversazione espone `remote: true`. Il composer nasconde modello e allegati, e il pannello
  nasconde "Continua senza AI".
- `useAgentico().startSubagent(subagentId, params, { taskId?, openingMessage? })`: avvia un
  subagent da una pagina, senza orchestratore.
- `SubagentManifest.chatEntityId(params)`: la chat si salva dopo ogni turno sotto quell'entità, ed
  è nello storico e si riprende con `resumeEntityChat`.
- `SubagentManifest.onlyWhenAnchored`: l'orchestratore offre il subagent solo quando la
  conversazione è legata a lui, cioè quando sulla pagina c'è un componente ancorato.
- `registerSubagentPanelActions`: un componente dell'host in fondo al pannello mentre il task è
  aperto. Riceve parametri, id del task, se un turno è in corso, e `close()`.

### Checklist

- [x] `AgentExecutor` + `useAgent` remoto (streaming, passi, stop, resume, snapshot)
- [x] Composer e pannello per un task remoto
- [x] `startSubagent`
- [x] `chatEntityId` con salvataggio a ogni turno
- [x] `onlyWhenAnchored` nell'orchestratore
- [x] Controlli del subagent (`registerSubagentControls`, al posto di `registerSubagentPanelActions`)
- [x] Test (35), README, llms.txt, CHANGELOG
- [x] Scroll del pannello che segue la risposta mentre cresce (streaming)
- [x] Storico: la chat aperta nel pannello è segnata (spunta, sfondo)
- [x] Verifica in playbook (tarball locale): sessione avviata dalla pagina del progetto, round in
  streaming, risposte, typecheck, test e build dello studio
- [x] Release 0.2.0 (24/10/2026)

### Seconda parte (todo, decisa il 24/10/2026)

Dipende dalla CR-107 del framework (`ChatbotAction.onClick`, `DropdownItem.actions`).

- [x] **Modelli di un subagent remoto:** `AgentExecutor.models` (opzioni `{ label, value, group? }`
  date dall'host) e `defaultModel(params)`. Il composer mostra il selettore anche per un task
  remoto, e il turno riceve `model`. L'host decide cosa vuol dire (per playbook: il modello della
  sessione, dal messaggio successivo).
- [x] **Azioni del subagent nel prompt:** `SubagentManifest`/registro presentation con azioni del
  composer (`ChatbotAction` con `onClick`, `disabled` mentre un turno è in corso). Sostituiscono
  `registerSubagentPanelActions` come posto dei comandi (es. "Concludi e apri la PR" apre la modale
  dell'host); la barra sopra il composer resta solo per stati e messaggi.
- [x] **Archivia nello storico:** icona al passaggio del mouse sulla riga (`DropdownItem.actions`).
  Toglie la chat dallo storico (`removeEntityChat`) e chiama `SubagentManifest.onArchive?(entityId,
  params)` per l'host (per playbook: chiude la sessione sul runner, senza PR). Chiede conferma solo
  se l'host lo dice (`confirmArchive?(entityId, params)` → testo o niente).
- [x] **Storico con tempo relativo:** "2 h fa" (Intl.RelativeTimeFormat, lingua corrente) al posto
  di data e ora; data e ora complete nel titolo al passaggio del mouse.

---

## CR-002 — UI solo con componenti del framework

**Stato:** 🔄 in progress
**Issue:** [#2](https://github.com/sherpadvisorylab/llmnative-agentico/issues/2)
**Priorità:** Media
**Dipende da:** CR-001

### Motivazione

Ereditati dal CMS: `ResultDestinationPicker` usa `<button>` a mano, `AgenticoHistoryDropdown` un
`<input>` di ricerca a mano, `AgentControls` uno switch disegnato a mano. Il framework ha
`ActionButton`, `AsyncDropdown` con ricerca e `Switch`. Lasciati invariati nell'estrazione per non
cambiare il comportamento del CMS nello stesso passaggio.

### Checklist

- [ ] `ResultDestinationPicker` su `ActionButton`
- [ ] Ricerca dello storico su un componente del framework
- [ ] `AgentControls` su `Switch`
- [ ] Test e verifica sul CMS

## CR-001 — Estrazione di Agentico come pacchetto

**Stato:** ✅ done — rilasciato in 0.1.0
**Issue:** [#1](https://github.com/sherpadvisorylab/llmnative-agentico/issues/1)
**Priorità:** Alta

### Motivazione

Agentico viveva in `llmnative-cms/src/agentico`, isolato ma accoppiato al CMS (tenant, i18n del
CMS, tool e logica dei redirect nell'orchestratore, testi in italiano nel codice). Serve anche a
`llmnative-playbook`: diventa un pacchetto con vita propria usato da entrambi.

### Scope

- Codice e test spostati dal CMS.
- `AgenticoScope` al posto del tenant (`DestinationContext.scopeId`, chat per scope con chiave
  configurabile e lettura del vecchio `tenantId`).
- `registerCrossAgentTools` + `collected` + `SubagentManifest.withCollected`: nessun tool o
  subagent concreto nel pacchetto.
- Prompt per il modello configurabili (`agenticoPromptsEn` default, `agenticoPromptsIt`).
- i18n `agentico` (en/it/de), fallback inglese, override dell'host.
- Orchestratore come factory con etichette tradotte.
- Build Vite (ES/CJS/tipi), CI, regole e direttiva di release del framework, release check per il
  primo rilascio.

### Checklist

- [x] Codice senza import verso un host
- [x] Test portati (5 file, 21 test) + nuovi (orchestratore, store, i18n: 10 test)
- [x] Typecheck, build, pack
- [x] Regole, direttiva, CI, README, llms.txt, CHANGELOG
- [x] Release 0.1.0
