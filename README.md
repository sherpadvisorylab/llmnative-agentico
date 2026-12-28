# @llmnative/agentico

Agentic chat orchestrator for [`@llmnative/react`](https://www.npmjs.com/package/@llmnative/react) apps.

Agentico is a persistent side panel: the user says what they want, the orchestrator collects the
parameters in conversation and hands the work to a **subagent** registered by the host app. Every
subagent also has a deterministic fallback, so the app keeps working without AI.

Agentico only orchestrates. The host provides everything concrete: subagents, result
destinations, reports, cross-agent tools, model-facing prompts, user-facing strings and the
current scope (tenant, company, workspace…).

## Install

```bash
npm install @llmnative/agentico @llmnative/react zod
```

Requires Node.js 24 LTS, React 19 and `@llmnative/react` ≥ 1.34.

## Setup (once, at startup)

```tsx
import { App, locales } from '@llmnative/react';
import {
    Agentico, AgenticoProvider, AgenticoToggle,
    agenticoPromptsIt, agenticoTranslations, configureAgenticoPrompts,
    registerCrossAgentTools, registerDestinations, registerSubagents,
} from '@llmnative/agentico';

registerSubagents([themeSubagent, importSubagent]);           // what the orchestrator can hand off to
// Optional (CR-061): a new chat starts with a subagent of the app where the person is, instead of the orchestrator.
// registerSubagents([projectChat, …], { 'project-chat': { newChat: () => current && { label: current.name,
//     start: (message) => ({ params: { project: current.id, topic: message } }) } } });  // newChatChanged() on a new page
registerDestinations({ [themeLibrary.id]: themeLibrary });   // where results can be saved
registerCrossAgentTools(({ collected, attachmentsRef, proxyFetch }) => [readSitemapTool(proxyFetch, collected)]);
configureAgenticoPrompts({                                    // optional: language and host rules for the model
    ...agenticoPromptsIt,
    responseRules: [...agenticoPromptsIt.responseRules, 'A rule only this app needs.'],
});

<App
    i18n={{ locale: 'it', translations: { it: { ...locales.it, ...agenticoTranslations.it } } }}
    /* … */
>
    <AgenticoProvider scope={currentCompany && { id: currentCompany.id, dataProvider, storageProvider }}>
        <AgenticoToggle />   {/* in the header */}
        <Agentico />         {/* the panel */}
    </AgenticoProvider>
</App>
```

## Settings and connectors (CR-022)

Agentico keeps its settings in one schema: the model the chats start with, how much it reasons, the providers of the
AI catalog the chats may use, the titles written by the model, the events of the other agents. The host decides in
code which ones the person changes (the gear in the header of the panel) and which it fixes or hides; the values the
person changes go to the host's store (default: this browser). The modal can also hold the connectors of the AI
providers (`AIConnections` of `@llmnative/react` 3.2): keys, accounts, order, the models with their data region, and
the host's connectors (e.g. a subscription on a runner).

```tsx
const settings = useMemo<AgenticoSettingsConfig>(() => ({
    store: { load: () => api.get('/agentico/settings'), save: (values) => api.put('/agentico/settings', values) },
    fixed: { threadEvents: true },          // applied, not shown
    hidden: ['providers'],                  // not shown, keeps its value
    connections: { store: aiConnections, region: { preferred: 'eu' }, connectors: [claudeCodeOnRunner] },
}), [aiConnections]);

<AgenticoProvider scope={scope} settings={settings}>…</AgenticoProvider>
```

`useAgenticoSettings()` gives the values in effect. A reasoning set by the agent (`executor.catalogReasoning`) wins over
the one of the settings.

A host that keeps the AI providers on its server (their keys never reach the browser) gives the models it offers
(CR-029): the modal lists them for the default model, and the host reads `defaultModel` from its store.

```tsx
settings={{ store: serverStore, models: [{ value: 'vertex/gemini-flash', label: 'gemini-flash', group: 'Vertex AI' }] }}
```

## Server, connections, runners and memory (CR-025, CR-026)

The same in every host: the models, the runners and the memory are in the settings of Agentico. The host mounts the
server of Agentico (`@llmnative/agentico/server`, pure Node) and gives three things: who asks (from its own sign-in),
where it keeps documents, where it keeps secrets. Keys never reach the browser.

```ts
// Server (Hono, a Cloud Function…): one handle(Request).
import { createAgenticoServer, fileStores } from '@llmnative/agentico/server';

const agentico = createAgenticoServer({
    ...fileStores('.data/agentico'),               // or the host's database and secret manager
    platformName: 'My app',
    basePath: '/api/agentico',
    sessionHeaders: ['x-session'],                 // never forwarded to the AI providers
    identity: async (request) => {                 // null: not signed in
        const person = await sessionOf(request);
        // The app, the organization of the person and the project they work in (CR-031).
        return person && { user: { id: person.id }, role: person.role, app: 'cms', organization: person.workspace, project: person.site };
    },
    projects: async (identity) => sitesOf(identity),   // the projects of the organization, as the app knows them
    naming: 'organization',                        // after migrateAgenticoNamespaces; 'legacy' (default) keeps the names before
});
app.all('/api/agentico/*', (c) => agentico.handle(c.req.raw));
```

```tsx
// Browser: the settings get the tabs Connections, Memory and Projects.
const backend = useMemo(() => createAgenticoBackend({ baseUrl: '/api/agentico', headers: () => ({ 'x-session': token }) }), [token]);
<AgenticoProvider settings={{ backend }}>…</AgenticoProvider>
```

- **App, organization, project** (CR-031): the app is physical (`crm`, `cms`, `playbook`), the organization and its
  projects are logical and given by the app. The apps are a suite: they do not know each other, and reach the same part
  of a memory only by following the same names on the same memory server.
- **Names** (`naming: 'organization'`): the records of the server and the tenant on the runner are of the organization
  (`acme`, or the app for an app without organizations); the memory of a project is `<organization>:<project>`
  (`memoryNamespace`; supermemory keeps `:` but not `/`, a dot becomes `-`), the memory of the organization is
  `<organization>`. With `naming: 'legacy'` (the default until a host migrates) the names stay `<app>[-<tenant>]` for
  all of them. `migrateAgenticoNamespaces({ records, secrets, app, map?, memory?, apply? })` moves the data (a dry run
  without `apply`): records and secrets to the organization, owners, chats, and a copy of each memory under its new
  name; `memories.removeMoved` takes the old one away once checked. On the runner, its own `migrate-tenants` (2.0).
- **Runner**: with the names of the organization the platform key is paired for the app (runner 2.0) and the tenant is
  the organization, shared with the other apps; one another app made answers `needs-grant` (409) until the admin of
  the runner grants it in its console. The app and the project label the work in the log of the runner.
- **Runner of a namespace**: the one it is put on (Projects), or the first it owns; none: `409 no-runner`, never a
  default of the project (CR-043).
- **Roles**: `platform` (runners, memories, which runner and memory each namespace uses), `admin` (the cloud keys of
  their namespace), `member` (uses them; their own subscriptions on the runner).
- **Connections**: boxes that open a modal — *Cloud* (`AIConnections`: the providers of `@llmnative/react` with their
  keys, checked before kept), one per runner (state, version and update, name, address, default model and effort, the accounts of the namespace: subscriptions and
  API keys run on the runner), *Add a runner* (installed over SSH or by hand, or connected by approving the request on
  the runner: the platform key sees only the organizations it made or was granted, runner 2.0; before CR-031 the
  namespaces of the project, runner 1.2).
- **Updates** (CR-066): under the title of the settings, **Update all** with the number of the updates available, only
  when there is one: a row per runner the person administers that updates by itself (from → to, *Update*, its name opens
  its sheet); *Update all* runs them one at a time, a failed one stays with its reason. `useAgenticoUpdates(backend, me)`
  and `AgenticoUpdatesMenu` for a page of the app; an `AgenticoUpdate` (`run()` resolving with the outcome) adds rows
  of another source.
- **Memory**: supermemory (API address, MCP server, key) of the organization; each person reads and writes the memory
  of their project (`/ns/<organization>:<project>`; before CR-031 `/ns/<namespace>`).
- **Projects**: each organization of the app, its runner and its memory, and the projects the app gives (`projects`);
  `/me` says the app, the organization, the project, the projects and the memory of the person.
- The AI adapters of the browser use the proxy of the framework on `<basePath>/ai/proxy` (`providers.proxy.route`,
  placeholders `llmnative-server-credential:<namespace>:<provider>`); a server answers with `<basePath>/ai/complete`.
- Without a harness of the host, the runner of the namespace is the harness (CR-024): the subscriptions of the person
  next to the API models.

## Concepts

| Concept | API |
|---|---|
| **Subagent** — a capability with commands (Zod input), an `AgentDefinition` (prompt, parse, deterministic fallback, tools) and its index route | `defineSubagent`, `registerSubagents`, `SubagentManifest` |
| **Orchestrator** — reads the CLI catalog of the registered subagents, collects parameters, invokes a `<subagent>_<command>` handoff tool | built in |
| **Cross-agent tools** — data-collection tools the orchestrator may call (read a sitemap, a CSV…); complete outputs go to a per-conversation `collected` scratchpad, merged into the handoff by `SubagentManifest.withCollected` | `registerCrossAgentTools` |
| **Result destinations** — where a result can be saved, in the current scope | `registerDestinations`, `ResultDestination` |
| **Reports** — custom result views per subagent | `registerSubagentReports` |
| **Scope** — the host's current tenant/company: id + data and storage providers | `<AgenticoProvider scope>` |
| **Page context** — what the user is looking at, for the orchestrator prompt | `useAgenticoPageContext`, `useSubagentComponentContext` |
| **Routing** (CR-023) — what Agentico offers at each point of the host app. A page rule (one or more regular expressions on the path, no query or hash, CR-051; the first matching rule wins, none = the final rule "All other pages") gives the model a context (`{name}`, `{1}`, `{path}` from the pattern), placed before the one of the page, and names the subagents offered in chat there (CR-050); a subagent uses some data-collection tools (none declared = its `crossAgentToolIds`); a tool may be used by every subagent. The subagent a chat is scoped to stays offered with its tools. It decides what Agentico proposes, not what the person may do. Defaults in the code of the host, changes kept elsewhere (per tenant…) merged on them | `<AgenticoProvider route={{ path, defaults, store?, readOnly? }}>` (`AgenticoRouting { pages, fallback, subagents, tools }`, `AgenticoRoutingStore`: `load`, `save` of the changes); settings tabs **Subagents**, **Tools**, **Pages** (a table each, a modal on top); `useAgentico().route`, `useAgentico().routing`, `resolveAgenticoRoute`, `mergeAgenticoRouting`, `diffAgenticoRouting`, `validateAgenticoRouting` |
| **MCP** (CR-052) — the MCP server of the app, one for all its organizations, and who reaches it: the public access (only subagents and tools that read), the chat of Agentico, and keys each opening their own set, with a kind and an expiry. A key is shown once; Agentico keeps only its fingerprint | settings tab **MCP** (App group, with `backend.mcpAccess`); server routes `mcp-access`, `server.verifyMcpKey(app, key)`, option `mcpUrl`; CR-053: the endpoint at `<basePath>/mcp` with `mcpApp` (JSON-RPC: `tools/list`, `tools/call` of the agents of the registry and the tools on the server; writes wait in To review) |
| **Packages on the runner** (CR-054) — the agents and tools of the app as packages on its runners (runner 2.7): sent when a runner connects and after each deploy, switched on per organization by its admin (those of other apps off until then), a tool's configuration kept only on the runner | `defineToolPackage`, `defineAgentPackage`, server option `agents.packages`, routes `packages`, `server.packages(app)`, `options.where` on a run; section *On the runner* in Sub agents and Tools (`backend.packages`) |
| **Packages in the chat** (CR-055) — the agents and tools of other apps that the organization switched on are in the chat: an agent runs once on the runner and its result is a card; a tool that writes waits for the person | automatic with `backend.packages`; Pages rules name them `<app>__<name>`; `registerPackageDestination(name, destinationIds)` to apply an output; CR-058: also from the card of a run in the background, and a package of the app reaches the components of the subagent with its name (`cms/theme` ↔ `theme`) |
| **Runs on the runner, followed in the chat** (CR-056, runner 2.8) — an agent of the app with tools that are packages is an agent `harness` (it works with them in Claude Code or opencode on the runner); a package launched from the chat runs without waiting and its card follows its stream (tools called, writes held with Approve / Reject, Cancel, outcome), also once the chat is opened again; "do it in the background" (asked by the person) lets the chat go on; writes held go to the review queue too; the outcome goes on the activity log as the stream passes, or at the next read | `defineAgentPackage({ execution, tools, skills })`, `backend.packages.launch`, `runEvents`, `approveRun`, `rejectRun`, `cancelRun`; server `POST /packages/runs`, `GET /packages/runs/<id>[/events]`, `POST …/cancel|approve|reject`, `POST /packages/forget-chat` |
| **Agents of the sessions of the app** (CR-084, runner 2.21.1) — an agent package with skills of many files (scripts, templates, binary files) and `session: true` is opened by the server of the app in an agent chat of the runner (a repository cloned, its questions, the files it wrote), never offered in the chats; it shows "Only in the sessions of the app" | `defineAgentPackage({ skills, skillsFiles, session })`, `server.packages(app).agentChats`, `agents.onAgentChatsMoved` |
| **Tools of runner 2.24 and the projects** (CR-095) — a tool package declares what runner 2.24 gives it: the approval of the person in an agent chat, a GitHub token of the project and the memory of the tenant, the configuration of the project, its output as a card; checked as the runner does, and not installed on a runner before 2.24 (refused in the sync report). The configuration of a project goes to the runner of the organization, in its tenant, checked first (never a secret), kept and given again when the organization moves | `approval`, `connections`, `github`, `project`, `display` on `defineToolPackage`; `server.packages(app).projects.get/set/remove` |
| **Approvals in the agent chats** (CR-094, runner 2.24) — a tool of an agent chat that writes and waits for the person (`approval: "person"`) asks in the chat with the Approve / Reject question of the approvals (CR-008), in the words of the app; the answer goes to the runner by the person of the session, as the app lets them (`authorize` with `approve`); decided in another browser or past its time, the question closes; who writes each message goes to its tools; the output of a tool shown as a card is a card of the app | `agentChat.describeApproval`, `agentChat.cardOf` on `SubagentManifest`, `POST …/agent-chats/:id/approvals/:call`, `AgentChatTurn.approvals`, `toolResults` |
| **Packages by identity** (CR-093, runner 2.23) — a package with a `group` is `<group>/<name>` on the runner, not `<app>/<name>`: still of the app, installed by every app that brings it (who did is shown), taken off only for the app that leaves; a newer version of another app is kept; `formerly` moves the choices and the chats to a new name; the package of an organization in its tenant | `group`, `formerly` on the package definitions, `PackageView.installedBy`, `PackageSyncReport.newer` |
| **Workflows on the runner** (CR-057, runner 2.9) — work that starts by itself on the runner of the organization, from a webhook of its source, a time or *Launch now*: its hooks pick the objects and send each to the right agent. Switched on by an admin with the agents and tools it uses; its runs come on the activity log (every member sees them) by a signed notification or read again from the runner; an `apply` waiting for a person is in the review queue. CR-059 (runner 2.10): `hooks.prepare` gives the container of the agent a repository and variables (a declared exception, said on its card and confirmed to switch it on); `rules.maxPerGroup`, `failuresToError` (a failure under it is a retry on the log, not an error) and `runMinutes` | `defineWorkflowPackage`, settings tab **Workflows**, server option `publicUrl` (route `<basePath>/runner-events/<app>/<runner>`), routes `packages/workflows/<owner>/<name>[/schedules\|/webhooks/<trigger>/rotate\|/launch]`, `backend.packages.workflow`, `setWorkflowSchedules`, `rotateWebhook`, `launchWorkflow` |
| **Files for an executor** — what the person attaches (chosen, dropped, pasted) reaches the turn of a remote agent | `executor.attachments`, `AgentExecutorTurn.attachments` (CR-017) |
| **Going back to a message** — Retry from here and Edit on a message of the person; the chat and the history of the model are cut there | `useAgent().rewind`, `executor.canRewind`, `AgentExecutorTurn.rewound` (CR-016) |
| **No fallback for a chat** — an agent with no result without a model offers only Retry when the model fails | `AgentDefinition.offersFallback: false` (CR-015) |
| **Cards in the chat** — what an agent prepared (e.g. a draft), with View and the actions of the host, their outcome kept | `AgentTool.card`, `executor.turn` `onCard`, `AgentDefinition.onCardAction` (CR-014) |
| **Saved chats** — one chat per saved entity, resumable, known by when it started, kept by the host too (`backend`, `syncEntityChats`, CR-013) | `configureEntityChatStore`, `getEntityChat`, `listEntityChats`, `chatStartedAt` (CR-010); titles written by the model and renamed by the person: `autoTitle`, `chatTitle`, `renameEntityChat`, `onEntityChatsChange` (CR-011) |
| **Approval of tools** — a tool that stops work, spends or cannot be undone runs only after the person approves it, on a question docked at the bottom of the chat (Approve / Reject with a reason) | `AgentTool.needsApproval`, `describeApproval` |
| **Conversational subagents** — a chat with the model and its tools, nothing to apply at the end: each reply a message of the chat, no result preview or destinations | `AgentDefinition.conversational` |
| **The harness of the host** — models that run their own loop of tools (e.g. Claude Code with the person's subscription on a runner of the host), next to the AI catalog for every agent without an executor, orchestrator included, with the agent's prompts, tools (approvals, steps, cards) and parsing; tabs of the host in the settings | `<AgenticoProvider harness>` (`AgenticoHarness`), `runHostTool`, `settings.tabs` (CR-024) |
| **Remote subagents** — turns answered by the host (a remote agent with its own memory, e.g. an opencode session), streamed with its steps; its own models in the composer, no fallback | `AgentDefinition.executor` (`AgentExecutor`, `models`, `defaultModel`) |
| **Executor alongside the AI catalog** — one subagent, its tools on the AI catalog and the turns of the executor's models answered by the host (e.g. a harness on a server); both in one picker, grouped with badges | `executor.alongside`, `executor.catalogGroup`, `groupBadge` (CR-009); `executor.catalogProviders(params)` limits the catalog of a chat (CR-010); `executor.catalogReasoning(params, provider)` sets how much it reasons there (CR-012) |
| **Remote agent on the models of the runner** — the host answers every turn (its session, its secrets), the composer offers the models of the runner with the model and effort the project chose for the agent | `executor.modelChoice: true`, `AgentExecutorTurn.reasoning`, `executor.projectReasoning` (CR-085) |
| **Agents started from the chat with the params of the app** — in "/" (also in the chat of a subagent) or from a button of the app, the first message starts them in a new chat with the models of the runner and the project's choice; picked in a chat with messages, the chat goes on with them (the messages before stay, the agent hears them) | `slashStart`, `useAgentico().openNewChat`, `slashStartOf` (CR-086), `NewChatStart.slashLabel`/`slashGroup` (CR-097) |
| **Message parts** — a remote reply in parts, as in the Vercel AI SDK / AG-UI: Markdown text (tables, lists, code; repaired while it streams), the reasoning of the model (closed, "Reasoned for 12 s"), the steps grouped and collapsible, questions answered with a click. Answers go back structured: to the waiting turn (`onQuestions` resolves) or as a new turn with `answers`. Parts are saved with the chat; chats saved with text only still load | `AgentExecutorTurn.onText(text, { id?, done? })`, `onReasoning(text, { id?, done?, duration? })`, `onStep`, `onQuestions(questions, { id? })`, `AgentExecutorTurn.answers`, `AgentMessagePart`, `useAgent().answerQuestions` |
| **Panel** — a column beside the page, resizable by dragging its inner edge (or with the arrow keys on it; double click resets), the width kept per browser (`localStorage`, key `agentico:panel-width`). Questions waiting in the latest message of the agent are docked at the bottom in place of the composer, until answered or stopped | `<Agentico defaultWidth minWidth maxWidth onWidthChange>`, `AGENTICO_WIDTH`, `AGENTICO_MIN_WIDTH`, `AGENTICO_MAX_WIDTH` |
| **Sessions of one chat and who speaks** (CR-018) — the saved chats with the same `thread` key are sessions of one chat: the earlier ones above the open one, read-only, loaded as the person scrolls up, each with its own context; the messages of the person carry their name and picture, each turn of the agent starts with its own — always (CR-096): without `speaker` its `author`, else its `label`, the orchestrator "Agentico"; the name with what it is (`Jonny (Orchestrator)`) opens the sheet of the turn | `SubagentManifest.thread`, `SubagentManifest.speaker`, `speakerOf`, `authorLabel`, `<AgenticoProvider person>`, `chatThreadOf`, `earlierSessions`, `ChatAuthor` |
| **What happened around a chat** (CR-019) — the events of the host (the work of other agents…) among the messages of a chat with a `thread`, by time, each a compact card with who did it; a filter in the header (Conversation only); the model never reads them. Each entry of a chat keeps when it was born (`at`) | `<AgenticoProvider threadEvents>` (`ThreadEventsSource`: `load(thread, from, to)`, `subscribe`), `ThreadEvent`, `placeEvents` |
| **Images in sight and events going on** (CR-020) — the images pasted or attached to a message stay as small previews after it is sent (kept with the chat, opened larger on a click); an event of the host still going on has a spinner | `entry.attachmentPreviews`, `imagePreviews`, `ThreadEvent.running` |
| **Act on an event from the chat** (CR-021) — buttons on the card of an event run by the host, its body shown at once; the host can put a text in the field of the chat or send it (e.g. the questions of a blocked CR: ask about them, answer them) | `ThreadEvent.actions`, `ThreadEvent.open`, `ThreadEventsSource.onAction(event, actionId, chat)` (`chat.compose`, `chat.send`), `useAgentico().compose` |
| **Direct start** — a page starts a subagent without the orchestrator; with `chatEntityId` its chat is saved at every turn under that entity and resumed from the history; `onlyWhenAnchored` keeps it off the other pages | `useAgentico().startSubagent`, `entityChatTaskId`, `SubagentManifest.chatEntityId`, `SubagentManifest.onlyWhenAnchored` |
| **Controls** — the actions of the prompt of a subagent (e.g. "Finish"), its slash commands (e.g. `/to-spec`, sent as plain text to the executor) and what the host shows above it, from a hook of the host | `registerSubagentControls` |
| **History** — chats per entity, the open one marked, archived on hover (with the host deciding what archiving does) | `SubagentManifest.onArchive`, `confirmArchive` |
| **Prompts** — model-facing text (en default, it included) | `configureAgenticoPrompts`, `agenticoPromptsEn`, `agenticoPromptsIt` |
| **Strings** — user-facing text, namespace `agentico` of the framework i18n (en/it/de) | `agenticoTranslations`, `I18nDict.agentico` |

### Controls of a subagent

```tsx
import type { EditorCommand } from '@llmnative/react';

// A module constant keeps its identity; inside the hook use `useMemo`.
const commands: EditorCommand[] = [{ name: 'to-spec', description: 'Turn the design into a spec' }];

registerSubagentControls({
    design: ({ running }) => {
        const openFinish = useFinishModal(); // the host's own
        return useMemo(() => ({
            actions: [{ key: 'finish', label: 'Finish', icon: 'git-pull-request', disabled: running, onClick: openFinish }],
            commands,
        }), [running, openFinish]);
    },
});
```

Actions, commands and content must keep their identity while nothing changes: a new one registers
the task again. Typing `/` in the prompt of the task opens the commands; one without `handler`
inserts `/name ` and the message reaches the executor's turn as plain `text` (`"/to-spec checkout"`):
Agentico gives it no meaning. The commands live in the composer, so none are offered while docked
questions take its place.

### Model picker (CR-065)

The menu of the panel that picks a model (and its effort), for the pages of the app: the models grouped by where they
run (a runner, the Cloud) and by provider, under two fixed headers.

```tsx
import { ModelEffortField, ModelEffortPicker, createAgenticoBackend, useCloudModelGroups } from '@llmnative/agentico';

const backend = createAgenticoBackend({ baseUrl: '/api/agentico/acme' });
const store = useMemo(() => backend.connections(), [backend]);
// The Cloud connections of the organization, a group per provider (`null` while read). The value of a model is
// `provider/model`; `modelValue` maps it to the app's own reference.
const groups = useCloudModelGroups(store, { modelValue: (provider, model) => `${modelsDevKey(provider)}/${model}` });

// A pill (a card, a toolbar): model and effort.
<ModelEffortPicker groups={groups ?? []} value={value} onChange={setValue} placeholder="Default" />
```

`effort={false}` picks the model alone: no effort at the foot of the menu, none in the pill nor in the value.
`cloudModelGroups(store, { where, modelValue?, providerLabel? })` is the same without React.

With more than `SEARCH_FROM` (8) models the menu has a search on top (by model or provider; Enter picks the first;
`searchable` forces it on or off). `multiple` chooses more models in order (`value.models`, the first that runs wins):
a click adds one at the end or takes it away, a field shows them as numbered chips (`max` caps them). `effortDefault`
names no effort ("As its skill"), `noneLabel` adds a first item that chooses no model.

**In a form.** `ModelEffortFormField` is a field of the framework's `Form`: the model (or the array of the models) in
the record at `name`, the effort at `effortName`; the form saves and sends it as its other fields.

```tsx
<Form path="agents/a1">
    <ModelEffortFormField name="models" effortName="reasoning" multiple label="Models" groups={groups} placeholder="As its skill" effortDefault="As its skill" />
</Form>
```

`required` takes part in the validation of the form: left empty, the form is not saved and the field shows the error.
`ModelEffortField` is the same field controlled by the app, outside the record (label, a trigger as wide as the other fields, the error in place of the feedback), controlled by the app, which
gives its value to the record it sends and says the error of a required field left empty:

```tsx
const [model, setModel] = useState<string>();
const [error, setError] = useState<string>();

<Form controller={form} appearance="empty" onSubmit={({ record }) => {
    if (!model) { setError('Choose a model'); return false; }
    return start({ ...record, model });
}}>
    <ModelEffortField label="Model" required effort={false} groups={groups ?? []} value={model ? { model } : {}}
        onChange={(next) => { setModel(next.model); setError(undefined); }} placeholder="Choose a model" error={error} />
</Form>
```

**In the chat.** The composer of the chat uses the same picker (`ChatModelPicker`, through the framework's
`Chatbot.modelPicker`): the models of the chat with their groups, badges and prices, and the effort of that chat at
the foot of the menu. The effort chosen there is the chat's: it comes before the project's and the settings', and is
saved and resumed with the chat. "Default" goes back to the project's.

## Development

```bash
npm run typecheck
npm test
npm run build
```

Changes and releases follow `docs/directives/maintainers/llm-rule-change-release.md` (CR + GitHub
issue + version + npm), tracked in `.notes/`.

## License

Apache-2.0
