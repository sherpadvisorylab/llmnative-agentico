# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

---

## [Unreleased]

## [0.119.5] - 2027-01-02

### Fixed

- CR-107: the default the app gives an agent comes right after the choice of the project, before the model the person
  used last in any chat (`rememberedModel`): the executor on the harness gives it as `projectModel` and
  `projectReasoning`, and its turns send its effort. Before, a chat opened by the app started on the model remembered
  in the browser (often the default of the runner).

## [0.119.4] - 2027-01-02

### Fixed

- CR-107: a model saved by its version (`claude-code::claude-opus-5-6`, as playbook writes the choices of a project and
  the defaults of its agents) is the alias of the runner that runs as it (`opus`, from `resolved` of runner 2.27):
  `runnerAliases`, used by `projectChoice`, `runnerModelFor` and the runner harness. Before, such a model was not
  among the offered ones and the chat started on the default of the runner.

## [0.119.3] - 2027-01-02

### Fixed

- CR-107: a chat with an agent whose project chose no model starts on the default the app gives it
  (`SubagentManifest.defaults`), before the default of the runner: in the composer that starts it and in the executor
  on the harness. Only a model the harness runs now (`AgenticoHarness.modelFor`, `appDefault`); the choice of the
  project still wins.

## [0.119.2] - 2027-01-02

### Fixed

- CR-106: an agent chat the app opens by itself (no message of the person) starts: a `start` without text runs the skill
  of the agent with what the app prepares (`firstMessage`), instead of `400 text is required`. A chat that exists
  already, or resumed on the runner, still needs a message. Without a topic the first message is
  `Start with the skill \`<skill>\`.`.

## [0.119.1] - 2026-12-31

### Changed

- `@llmnative/react` ^3.39.0 (peer and dev, framework CR-098: `Repeat` with the vertical layout and named buttons).

## [0.119.0] - 2026-12-30

### Changed

- CR-105: a model picked closes the menu of the models, as a select; an effort at its foot keeps it open (it may be
  changed after the model), and so do more models (`multiple`). The row of a group with no model is never picked and
  keeps the menu open.

## [0.118.1] - 2026-12-30

### Fixed

- A test of CR-104 waits for the error row to go instead of reading it at once (it failed in the publish workflow:
  0.118.0 was tagged but never published). The package is 0.118.0 as described below.

## [0.118.0] - 2026-12-30

### Changed

- CR-104: the models of each group of the menu by their name, in natural order: the versions of a family next to each
  other, whatever order the provider lists them in (OpenCode put Opus 5.6 at 116 of 119).
- `@llmnative/react` ^3.38.0 (peer and dev, framework CR-178).

### Fixed

- CR-104: the menu uses the fresh read as it is: a provider not read shows no copy of before but the row "Models not
  read from the provider" in its group, the providers of the Cloud too (`noteCatalog`, `useCatalogUnavailable`), also
  when the menu is reopened within the minute. The picker stays when it has only error rows.

## [0.117.0] - 2026-12-30

### Added

- CR-103: the models read fresh from the provider when the menu of the models opens, at most once a minute
  (`HARNESS_FRESH_MS`): `ModelEffortPicker.onOpen`, `AgenticoHarness.freshen()` (the runner with `GET /v1/models?fresh=1`),
  `freshenCatalog` and `onCatalogFreshened` (the catalog of the Cloud with `getAIModelCatalog(registry, { fresh: true })`).
  Otherwise the copy kept is used. A fresh read that fails shows the row of its error.

### Changed

- `@llmnative/runner` ^2.30.0, `@llmnative/react` ^3.37.0 (peer and dev).

## [0.116.1] - 2026-12-30

### Changed

- `@llmnative/react` ^3.36.0 (peer and dev): the models of the AI providers only from the providers (framework CR-176),
  a provider whose models are not read said in the menu, never a list in their place.

## [0.116.0] - 2026-12-30

### Added

- CR-102 (#125): a subscription whose models the runner could not read from its provider (runner 2.29, `error:
  models-unavailable`) is said in the menu of the models of the chat: "Models not read from the provider" in its group,
  a row that cannot be picked, with an error badge; never a model in its place. `unavailableModels`,
  `AgenticoHarness.unavailable`, `ModelEffortModel.unavailable`, `chatModelGroups(…, unavailable, badge)`.
  `@llmnative/runner` ^2.29.0.

## [0.115.0] - 2026-12-30

### Added

- CR-101 (#123): the technical sheet of a turn (the popup on the name of the agent) says the model an alias of Claude
  Code ran as in that turn: "Claude Opus 5.6" with `opus` small next to it, its id without a name, the alias alone for
  a turn of before. `resolvedModel` of runner 2.28 kept in `AgentRunOutcome`, `AgentRunUsage` and `ObjectRun`;
  `modelValue`. `@llmnative/runner` ^2.28.0.

## [0.114.3] - 2026-12-30

### Fixed

- CR-100 (#118): the model an agent recommends — Subagents → Recommended, its sheet, the agents of a workflow — by the
  name models.dev gives it ("Claude Sonnet 5.5 · High"), else by its id as before. `useModelNames`; `modelRefOf` and
  `modelNamesOf` move to `modelNames.ts` (still exported from `AgenticoProjects`).

## [0.114.2] - 2026-12-30

### Fixed

- CR-100 (#118): in Projects → models an alias of the runner with no version learned keeps the alias, no longer the
  bare alias as a name (0.114.1 showed `sonnet`); the default of an agent in the format of the runner
  (`opencode::claude-sonnet-5-5`) and a version of the runner are named by models.dev ("Claude Sonnet 5.5").
  `modelRefOf`, `modelNamesOf`, `defaultLabelOf`, `unnamedVersions`.

## [0.114.1] - 2026-12-30

### Fixed

- CR-100 (#118): in Projects → models the default of an agent (and of where it runs) is shown by the name of its model
  among those of the row ("Claude Sonnet 5.5"), no longer by its id; a model not among them keeps its id
  (`modelLabelIn`).

## [0.114.0] - 2026-12-30

### Changed

- CR-100 (#118): Projects → models shows the models as the composer does. An alias of the runner by the name of its
  version with the alias small next to it (also the default of the runner), else the alias with its version, else the
  alias; a model of the Cloud by the name models.dev gives it with its id small next to it. The values saved do not
  change. `runnerModelLabel`, `cloudModelOption`.

## [0.113.0] - 2026-12-29

### Changed

- CR-099 (#116): the models of Claude Code in a subscription show their version. With runner 2.27 (`resolved` of
  `GET /v1/models`, runner #45) an alias whose version the runner knows is shown by the name models.dev gives that
  version ("Claude Opus 5.5") with the alias small next to it, else by the alias with the version next to it; an alias
  the runner has not run yet shows as before. The value saved stays the alias (`runner:claude-code/opus`), which
  updates by itself. In the composer and in the menu of a new chat. `AgentExecutorModel.detail`, `runnerModelNames`.
  `@llmnative/runner` ^2.27.0.

## [0.112.0] - 2026-12-29

### Changed

- CR-098 (#114): the models of the framework in the composer and in the menu of a new chat are shown by the name
  models.dev gives them, the same on every provider ("Claude Opus 5.5"), with their id small next to it
  (`describeAIModel`, framework CR-175); the search finds them by either. A model without a name shows its id as
  before. The value saved does not change. `ModelEffortModel.detail`. `@llmnative/react` ^3.35.0.

## [0.111.0] - 2026-12-28

### Changed

- CR-096 (#110): who speaks, always. A chat of Agentico is of many agents and many people: each reply says who wrote it.
  A subagent without `speaker` answers with its `author`, else its `label` (`speakerOf`), so its replies have a picture
  and a name that opens the technical sheet of the turn (CR-068), and its band stays over the composer after the first
  message. The orchestrator always signs its replies "Agentico", in a new chat too. The heading of a reply shows what
  the agent is after its name, `Jonny (Orchestrator)`, as the band does (`authorLabel`). No setting hides it.
- CR-097 (#111): the chat goes on when the person picks another agent with "/". An agent with a chat of its own
  (`slashStart`) picked in a chat that has messages no longer starts from nothing: the messages before stay above, each
  under who wrote it, and are saved with its chat; the agent hears what was said with the first message
  (`prompts.agentJoined`), the person sees only what they wrote. Each agent keeps its own session. A new chat with no
  messages starts as before.

### Added

- CR-097 (#111): `NewChatStart.slashLabel` and `slashGroup`, the name and heading of the line in "/" while its
  `slashStart` answers (an agent whose name depends on the page): the line has the picture of the name the start gives,
  and the band names it with its `label` and `role` from the moment it is chosen. `startSubagent(..., { precedingActivity, note })`,
  and `note` in `run()` of `useAgent`: told to the model with the first message.

## [0.110.0] - 2026-12-24

### Added

- CR-095 (#108, runner 2.24): a tool package declares `approval`, `connections`, `github`, `project` and `display`,
  checked as the runner does and written in its manifest. A runner before 2.24 does not get such a tool: refused in
  the sync report (`needs runner 2.24.0`), refused from the sheet. `server.packages(app).projects` (`get`, `set`,
  `remove`): the configuration of a project on the runner of the organization, in its tenant, checked first (no
  secrets, `repository` as `owner/name`, 64 KB), kept by Agentico and given again when the organization moves.

## [0.109.0] - 2026-12-23

### Added

- CR-094 (#106, runner 2.24): the approvals of the person in the agent chats. A tool that writes and waits for the
  person (`approval: "person"`) is asked in the chat with the Approve / Reject question of the approvals (CR-008), in
  the words of the app (`agentChat.describeApproval` on `SubagentManifest`); the answer goes to the runner through
  `POST /agents/-/agent-chats/:id/approvals/:call` by the person of the session, as the app lets them (`authorize`
  with the action `approve`). Decided in another browser or past its time, the question closes with how it ended.
  Each message carries who wrote it (`by`, from the session); the output of a tool shown as a card is a card of the
  app (`agentChat.cardOf`). `AgentChatTurn.approvals` and `toolResults` for `onTurn`; never the input on the log.
  Dependency `@llmnative/runner` ^2.24.0.

## [0.108.1] - 2026-12-23

### Fixed

- CR-093 (#103): an agent chat of a package with a group of its own starts by its identity (`start.agent:
  '<group>/<name>'`; before, `invalid agent`), and in the Subagents table a sub agent whose `package` is
  `<group>/<name>` is one row with its package.

## [0.108.0] - 2026-12-23

### Added

- CR-093 (#103, runner 2.23): the packages of an app on the runner by their identity, not by the app. `group` on a
  package names it `<group>/<name>` on the runner (absent: `<app>/<name>`, as before): it stays of the app (on by
  default, `own`), and two apps that bring the same identity both install it: who did is said (`installedBy` in
  `PackageView` and in the sheet of a runner, "Installed by" when more than one). An app takes only itself off a
  package (a sync, uninstall, disconnecting): the package goes when no app has it any more. A newer version another app
  installed is kept: said in `PackageSyncReport.newer`, not outdated, never replaced by the older one (an install from
  the sheet answers `refused`). `formerly: ['<app>/<name>']` moves a package to its new name: the choices of the
  organizations, what is kept off the runners and the agent chats of the app follow it, once, before the first sync.
  The package of an organization (CR-078) goes in the tenant of that organization on a runner 2.23 (the copy of
  before, common, leaves); on a runner before it stays common with its `tenant`. `RunnerConnection.as`,
  `registerTenantPackage`, `removeTenantPackage`. Dependency `@llmnative/runner` ^2.23.0.

## [0.107.1] - 2026-12-23

### Fixed

- CR-092 (#101): a turn of an agent chat goes on when the browser that sent it goes away (a reload): the server sends it
  to the runner with a signal of its own, `onTurn` always gets the whole turn. Stopping it is said
  (`POST …/agent-chats/:id/stop`, from the stop of the panel): the turn is told as `stopped`. One turn at a time per
  chat: another message meanwhile is `409 busy`. A chat reopened (a reload, another browser) follows the turn still
  running: `GET …/agent-chats/:id` (`{ busy }`) and `GET …/agent-chats/:id/events` (its events so far, then the next
  ones until it ends), both asked of `authorize` as `read`; the panel shows it as a reply that comes, busy until it
  ends (`AgentExecutor.busy`, `AgentExecutor.follow`, `backend.agentChats.busy/follow`).

## [0.107.0] - 2026-12-23

### Added

- CR-091 (#99): the agent chats of a package (`session: true`, CR-084) as chats of Agentico. A sub agent with
  `agentChat: { package }` answers on its chat on the runner of the organization, in streaming from the browser
  (`createAgentChatExecutor`, `useSubagentDefinition`): the reply, the reasoning, the steps and the questions as they
  come, the models of the runner with the model and effort of the chat, the files sent with a message, the answers with
  the next one; a reload resumes the chat. The server has the routes `agents/-/agent-chats/:id` (`messages` as one JSON
  per line, `stop`, `files`, `DELETE`) and asks the app through `agents.agentChats`: `authorize` (required: without it
  every route answers 403), `prepare` (repository, token, variables and the context of the first message: they stay on
  the server) and `onTurn` (each turn once over, for the app that keeps the conversation). The first message of a new
  chat runs the skill of the package (its command) on the topic (`agentChatFirstMessage`). Client:
  `backend.agentChats`.

## [0.106.0] - 2026-12-23

### Changed

- CR-090 (#97): the Subagents table by workflow. Each workflow the app declares opens with its orchestrator, under the
  name the workflow gives it (`AppWorkflow.orchestrator: { id, label }`, badge "Orchestrator"), then its agents; then the
  other sub agents of the app, each in its group (`SubagentManifest.group`, e.g. `Designers`, else "This app"), then
  the agents of other apps. A sub agent and the runner package that does its work are one row
  (`SubagentManifest.package`, else the package named as the sub agent). The column "Where" is "Use": Chat, In the
  background, both, Chat · from its page, Off, Not offered; the pages that offer it stay in its sheet.

## [0.105.0] - 2026-12-22

### Changed

- CR-087 (#89): a memory of a project is shown by its namespace (`sherpalab:testt`), no longer as
  `server · namespace`: the value chosen for the memory it writes, those it reads and the Memory column of the table of
  the projects. The server is named as in the Memory tab, by the short name of its address, in the headers of the menu;
  next to a namespace only when the same namespace is on two connected memories (`shared:docs (acme)`). One helper for
  every view (`memoryLabel.ts`). `@llmnative/react` ^3.34.0 (`DropdownSelectOption.selectedLabel`, CR-173).

## [0.104.2] - 2026-12-22

### Fixed

- CR-089: a remote agent on the models of the runner started a new chat on the project's model, not on the one chosen in
  the composer that started it. A chat reopened while the runner answered kept the models and the model of the
  executor it started with (the project's): it now reads the executor with the models of the runner after its waits.

## [0.104.1] - 2026-12-22

### Fixed

- CR-089: a chat reopened before the models of the runner came went back to the project's model when they came: the
  model chosen for the chat now comes first then too. The chat is saved as soon as its model or effort change, not
  only with a turn: a page reloaded before writing keeps them.

## [0.104.0] - 2026-12-22

### Added

- CR-089: the model chosen in a chat is the chat's: saved with it (`EntityChatSnapshot.model`, `snapshot().model`) and
  chosen again when it reopens, before the project's, while still offered (a remote agent, one alongside the catalog,
  or the catalog itself). "Skip" leaves the docked questions next to Next (framework CR-172 `footerActions`), in place of
  the link under them; Esc still does. `@llmnative/react` ^3.33.0.

## [0.103.0] - 2026-12-22

### Added

- CR-088: leaving the docked questions for the composer: "Write in your own words" (or Esc) under them, "Back to the
  questions" above the composer while they are open. Meanwhile they stay answerable in the thread. A message sent with open
  questions stops the turn that waits for them, closes them (`AgentQuestionsPart.skipped`) and goes as the next message of
  the chat: with a note for the model on an agent of Agentico (`skippedQuestionsNote`), as it is to a remote subagent.

## [0.102.0] - 2026-12-22

### Added

- CR-086: `SubagentManifest.slashStart`: a sub agent the app gives the params of starts a chat of its own from "/" (also
  `onlyWhenAnchored`, also in the chat of a sub agent, where "/" offers only these), never through the orchestrator;
  `useAgentico().openNewChat(id)` opens a new chat with it chosen, waiting for the first message; `slashStartOf(id)`;
  `NewChatStart.project`. With `executor.modelChoice` the composer that starts it offers the models of the runner with
  the model and effort its project chose for it, and the first turn gets them.

## [0.101.0] - 2026-12-22

### Added

- CR-085: `executor.modelChoice: true` on a remote agent: the composer offers the models of the runner of the chats,
  with the model and effort its project chose for the agent (Agentico → Projects, by the id of the subagent and
  `modelProject`) first, as for an agent on the harness; the executor still answers every turn. Its own `models`,
  `defaultModel` and `projectModel` are then not used.
- CR-085: `AgentExecutorTurn.reasoning`: the effort of the turn for a remote executor, the one chosen in the chat, else
  the project's for the agent (`AgentExecutor.projectReasoning`).

## [0.100.0] - 2026-12-22

### Added

- CR-084: the skills of an agent package can be folders of many files: `skills: { <name>: '<SKILL.md>' | { 'SKILL.md',
  '<path>': string | Uint8Array } }`, and `skillsFiles` for files of the folder of the skills beside them (`LICENSE`,
  `SOURCE`). Paths are checked (relative, parts `A-Z a-z 0-9 . _ @ + -`, a skill folder needs `SKILL.md`), 2000
  files and 20 MB at most a package (`PACKAGE_MAX_FILES`, `PACKAGE_MAX_BYTES`).
- CR-084: `session: true` on an agent package: an agent of the sessions of the app, `harness`, written `chat: false`
  in its manifest (never a sub agent of the chats nor of a workflow), "Only in the sessions of the app" in Agents.
- CR-084: `server.packages(app).agentChats` (runner 2.20): `start`, `send`, `stop`, `files`, `file`, `close({ forget })`,
  `list`. An agent chat of the runner with an agent of the app, on the runner of the background work of the
  organization with its key; its package installed there when missing; kept in `agentico_agent_chats` and answered
  only by its runner. `agents.onAgentChatsMoved({ namespace, from, to, chats })` tells the app the chats left on the
  runner of before when the organization moves; `connectAgentChats` replaces the client (tests).

### Changed

- `@llmnative/runner` ^2.21.1.

## [0.99.0] - 2026-12-21

### Added

- CR-083: `POST packages/github-issues/events/seen` (admin): the events nobody took are seen for the organization, the
  count kept on the server of the app (`GitHubIssuesState.eventsSeen`). The warning of the GitHub issues sheet shows
  only the new ones, with a "Seen" button; a count lower than the one seen (a runner counting from zero again) is new
  again. The warning of the contract does not change. Client: `packages.seeGitHubIssuesEvents()`.

### Changed

- CR-083: a move to the workflows on GitHub issues that ended before the sheet opened is one line, with the date and
  "Details" for its steps. While it runs, and once it ends in the open sheet, it stays whole; a failed one stays open.

## [0.98.0] - 2026-12-21

### Added

- CR-082: `#agentico/workflows/<id>` and `useAgenticoSettings().open('workflows', id)` open the sheet of that
  workflow (the id the app declares, or the name of a package workflow it does not declare). An id the person does
  not see there opens only the tab. `AgenticoWorkflowsSettings` takes `openWorkflow` and `onWorkflowOpened`.

### Changed

- CR-082: the sheet of a runner has one Save. The workers (count, memory, cores per worker) are saved with it, no
  more "Save the workers". "Use the suggested values" and "Back to the environment" only change the fields. A value
  the runner would refuse keeps Save off, with what is wrong under its field.
- CR-082: in the GitHub issues box, Copy and New address are icons on the line of the webhook address, their text
  as tooltip and accessible name. `CopyButton` takes `iconOnly`.

## [0.97.2] - 2026-12-21

### Fixed

- CR-081: a row of the activity log a write missed no longer stays in line, holding a worker of `AgenticoWorkers`
  long after its run ended (seen on Windows: `EPERM` renaming `records.json.tmp`, the file held a moment by
  another program).
  - The file stores try the rename again for a moment on `EPERM`, `EACCES` and `EBUSY`.
  - A run whose row was not written is marked (`rowPending`) and written at the next read of the runner, from the
    run as the runner keeps it (or with the state Agentico kept, when the runner no longer has it).
  - Once since the start of the server, a row still in line or at work whose run ended is put right the same way: the
    rows left wrong before this version mend by themselves.
  - A row with its outcome never goes back to `queued` or `running`.
  - The runs of an organization are read again one read at a time: who asks meanwhile waits for it.

## [0.97.1] - 2026-12-21

### Added

- `<AgenticoWorkers value>`: the value of `useAgenticoWorkers` of the host, for a page that reads the turns too
  (Playbook #61): one stream for both, none of the component's own.

## [0.97.0] - 2026-12-21

### Added

- CR-080 (#74): the workers of an organization in real time. `GET agents/-/workers/stream` (server-sent events) gives
  the runners of the organization with how many turns each runs at once and the turns at work, then each turn that
  starts, changes or ends, only those the viewer sees. While a stream is open the runs are read again from the
  runner every few seconds (a studio without a public address), nothing when none is open.
  `backend.activity.workers(signal)`, `useAgenticoWorkers` (open only while mounted and the page is visible, asked
  again after a drop) and `<AgenticoWorkers>`: a box per worker, free or with the agent, the object and its time; the
  summary on hover, the detail with what the agent writes live on click (or `onSelect`), `onChange` when a turn
  starts or ends. `RunLive` takes a `backend` outside the provider.

## [0.96.0] - 2026-12-19

### Changed

- CR-079 (#72): switching a workflow on in one click. The sheet says what switching it on brings next to the switch
  (the container of its agents it prepares, its agents and tools that are off, by name) and Save switches it on with
  that confirmed, saying "Switching on…" until the runner answers; a refusal stays in the sheet. A confirmation the
  sheet could not foresee is asked as before, with "Confirm and switch on". Switching off what other workflows use
  still asks first.
- CR-079: the warning of the contract of the workflows on GitHub issues names the repositories that name a contract
  the runner does not know now (`GitHubIssuesState.repositoriesToUpdate`, from its last round), says to reinstall the
  workflow on each from its app, and goes once they are put right (the count of the runner never goes down).
- CR-079: uninstalling from the sheet of a runner: why one cannot be uninstalled is said on its row before the click
  and its button is off (`RunnerPackageItem.blocked`); messages name packages by their name; the window has Cancel
  and "Uninstall".
- CR-079: the rules of a workflow say one and many apart ("Error at the first failed run", not "1 times").

### Added

- CR-079: the rules of process of a workflow on GitHub issues in its sheet (`maxChanges`, `failuresToBlock`).
- CR-079: an update of a package of the app is a badge in every table (`PackageView.latest`) and says its version in
  the sheet of a runner (`RunnerPackageItem.latest`).
- CR-079: `switchOnEffects(pkg, packages)`: what switching a workflow on brings, as the server confirms it.

### Fixed

- CR-079: "Installed on" is read again with the packages (after the move to the workflows on GitHub issues a
  workflow is in its own package): no "On no runner" until the page is reloaded; a move over at once reads the page
  again too.
- CR-079: the sub agents of a workflow on GitHub issues say the runner and version of the package of their workflow
  in "Installed on", not "—".

### Documentation

- CR-079: when the packages reach the runners (start of the server, a runner that connects, `POST packages/sync`,
  "Update"; not a reload) and `server.packages(app).syncAll()` for an app that changes a workflow while it runs.

## [0.95.0] - 2026-12-18

### Added

- CR-078 (#70): the workflows on GitHub issues (runner 2.19, type `github-issues`), whose code is the runner's.
  `agents.workflows.packages(namespace)` gives the packages of an organization (`defineGitHubIssuesPackage`: `workflowId`,
  agents `{ id, name }`, triggers, rules); Agentico sets their `tenant` and brings them only to the runner of its
  background work. Another organization never sees them: not in its packages, its "installed on", the sheet of a runner,
  MCP. `AppWorkflow.package` names the package of a workflow: its switch is that package's, and nothing goes in
  `offField`. The agent of the runner (`runner/github-issues-agent`) is no package to install or switch on.
- CR-078: the connections of the organization on its runner (its GitHub App, its memory). The app writes them on the
  server (`packages(app).setConnection(namespace, 'github' | 'memory', values)`): they stay on the runner, the log has
  only the names of the fields. `GET packages/github-issues` (its admin): which fields are given, never the values; the
  one address its GitHub App calls; the events nobody took (workflow off or not installed, contract not known).
  `POST packages/github-issues/webhook/rotate`, followed by `agents.onWebhookRotated` with `workflow: 'github-issues'`,
  `trigger: 'github'`; "New address" of the trigger `github` of one of these workflows makes the same.
- CR-078: the move of an organization from the engine of before (`POST packages/github-issues/migrate`, its admin): a
  workflow with `engine` and `package` runs on the engine until then. Its steps (`MIGRATION_STEPS`): the packages
  installed, the engine off once its runs ended (an hour at most), the GitHub App moved to the address, the workflows that
  were on switched on in their packages, a round on every issue, the engine taken off the runner. It stops at the first
  step that fails; the state says each step (`GitHubIssuesState.migration`).
- CR-078: the page Workflows shows, for the admin, the connections, the address of the GitHub App, those events and the
  move; the sheet of a workflow says the engine is the runner's and which repositories wait for an update of their
  package (`WorkflowState.githubIssues`).

### Changed

- CR-078: `@llmnative/runner` ^2.19.0. `AppWorkflow.engine` and `AppWorkflows.offField` are optional (a workflow with
  only its own package has neither).

## [0.94.0] - 2026-12-18

### Changed

- CR-077 (#68): the rules and the times of a workflow are the workflow's, the same on every runner. Its sheet shows them
  read only; the organization chooses only the time zone of its times. `PUT packages/workflows/:owner/:name/rules` and a
  time in `…/schedules` are refused (409 `rules-of-the-package`); `null` still puts the package's back. Those an
  organization changed before go back to the package's when its packages are given again.

### Added

- CR-077: `PackageView.latest`, the version the app has of one of its own packages when the runner has another; the sheet
  says it and "Update" installs it on the runners the person administers.

## [0.93.0] - 2026-12-17

### Added

- CR-076 (#66): the workflows an app makes one package run (its engine) have each its name, its sub agents, its projects and
  its own switch. `createAgenticoServer({ agents: { workflows: { list, offField } } })` declares them (`AppWorkflow`); the
  engine gets those switched off as JSON (`WorkflowOff[]`) in its configuration field `offField` and skips them.
  `PackagesState.workflows`, `PUT packages/declared/:id`, `POST packages/declared/:id/check`, `?declared=` on
  `GET packages/workflows/:owner/:name`; `packages.setWorkflow()`, `packages.checkWorkflow()`. An app that declares none
  sees the page Workflows as before.
- `ToolPackage.label`: the name of a tool for people (without it, made from its id).

### Changed

- Sub agents: one table, grouped by workflow, app and other apps, and one sheet with the same sections for all. The agents
  of the app are always active; the agent of an engine is not listed.
- Tools: one table for those of the app and of the runner; a tool that is both is one row, its configuration in its sheet.
  Tools are shown by name, in the tables of the agents by number, and open from the sheet of an agent.

## [0.92.0] - 2026-12-17

### Added

- CR-075 (#64): what is installed on a runner. Its sheet in Connections lists the workflows, sub agents and tools of every
  app with version and state; those of the app are installed and uninstalled there, by whoever administers the runner,
  with what they need (`GET|POST runners/:id/packages`, `backend.runnerPackages`, `RunnerPackagesState`). A package
  uninstalled stays off at a restart, an update and a sync (`PackageSyncReport.uninstalled`), unless a new version of one
  that stays needs it; what another package needs, also of another app, and a workflow an organization has on are refused.
- Workflows, Sub agents and Tools say on which runners each package is installed and with which version, only the runners
  the person may see (`GET packages/installed`, `packages.installed()`); `#agentico/connections/<runner>` opens its sheet.
- Choosing a runner for the organization says what it uses that is missing there (`GET organization/missing`,
  `organization.missing()`) and installs it in the same step (`install` in `OrganizationPlacePatch`).

### Changed

- Switching on a workflow whose packages were uninstalled from the runner is refused (409 `not-installed`, `packages`).

## [0.91.0] - 2026-12-17

### Added

- CR-074 (#62): the organization decides where it works. `GET|PUT organization` and `backend.organization.get()/set()`
  (`OrganizationPlace`, `OrganizationPlacePatch`): the runner of the background work (its workflows and their agents,
  never the Cloud) and where its chats go (the same, another runner, or the Cloud), each with a default model and
  effort; read by its people, set by its admins. In Projects the projects are on the card of the organization, whose
  title opens these settings (`#agentico/projects/@organization`, `ORGANIZATION_TARGET`). `AgenticoMe.chat` when the
  chats are on the Cloud, `runnerDefaults.get('chat')`, `chatWhere` in `projects.resolve`, the source `organization`
  of the model of a chat (`ChatModelSource`).

### Changed

- CR-074: a project has no runner of its own any more. `ProjectSettings.where` is deprecated: sent, it is ignored.
  The places chosen before become the organization's when an admin opens Agentico: one other runner for every project
  becomes the one of the chats; what cannot be decided (several runners, the Cloud) is said until the admin saves.
- The default of the background is the one of the organization on its runner (`/v1/defaults`), the same a workflow
  reads: set from the settings, it is the only one with a model there.
- Putting an organization on another runner with a workflow on is refused (409 `workflows-active`, with their names),
  also by `PUT namespaces/:id`. The key on the runner before is kept for the chats started there.
- With the chats on the Cloud, a subagent with `modelProject` still works on the runner of the background.

### Fixed

- A workflow was given to every runner the organization had a key on: now only to the one of its background work, so
  that it never runs twice; the others get the agents and the tools, also when one is switched on later.
- Put on another runner, an organization kept the copy of the defaults of the one before.

## [0.90.0] - 2026-12-17

### Changed

- CR-073 (#60): the card of a workflow. That it prepares the container of the agent is an information, not a warning.
  "Launch now" with an event to write becomes "Check now": the round of its trigger `run` at once on every object
  (`launchWorkflow(name, {}, trigger)`), with what started or that nothing waits. "New address" of a webhook also
  moves its source when the app can: `createAgenticoServer({ agents: { onWebhookRotated?({ namespace, workflow,
  trigger, url, by }) } })` answers `WebhookFollowed` (`{ ok: true }` or `{ ok: false, detail? }`, a failure there
  does not undo the new address), returned as `followed` by the rotate route and `rotateWebhook`; the card says
  whether the source follows it. The keys `workflowLaunch*`/`workflowEvent*` stay in the dictionary, unused.

## [0.89.0] - 2026-12-17

### Changed

- CR-072 (#58): the guidelines are a button on top of To review, with the number of the proposals to decide, no tab of
  their own: only with agents of the server (the Reviewer aside); `open('guidelines')`, `#agentico/guidelines` and a
  proposal of the Overview open To review on them, with the way back to the queue. To review is there only when
  something may fill it (agents of the server, packages on the runner, open reviews). `AgenticoReviewQueue.actions`.

## [0.88.0] - 2026-12-17

### Added

- CR-071 (#56): the model an app recommends for a subagent. `SubagentManifest.defaults { model?, effort? }` (`provider::model`
  on a runner, `provider/model` on the Cloud): Projects → models takes it as the default of the agent, before the default
  of where the project runs; Agents shows it as recommended when the server has no card for it.

## [0.87.0] - 2026-12-17

### Changed

- CR-070 (#54): the effort is always shown resolved, never "Default". `DEFAULT_EFFORT` (`medium`) ends the chain:
  `resolveAgentModel` gives an effort to every model (source `default` when no level says one), and a turn on the runner
  or on the Cloud with no effort runs with it (before, the model's own). `ModelEffortPicker` and `ModelEffortPill` take
  `effortResolved` (the effort used when none is chosen: shown in the pill, and in the menu as "Default (Medium)").
  Projects → models shows the resolved effort of every row and, under it, where the effort comes from when not from the
  source of the model; the defaults of runners and agents, the chats settings and the composer of the chat as well.
  `AgenticoHarness.effortOf(model)`: the effort of the subscription of a model of the runner.

## [0.86.0] - 2026-12-16

### Added

- CR-066 (#49): the updates available in the header of the settings. **Update all** with the number of the updates,
  only when there is one; its menu has a row per runner the person administers that updates by itself (from → to,
  *Update*, the name opens its sheet). *Update all* runs them one at a time; a done one goes away, a failed one stays
  with its reason. `useAgenticoUpdates`, `AgenticoUpdatesMenu`, `runnerUpdateOf` and the type `AgenticoUpdate` for
  other sources.

## [0.85.0] - 2026-12-16

### Added

- CR-065 (#48): the model picker of the panel is exported for the apps: `ModelEffortPicker`, `ModelEffortPill`, the
  types `ModelEffortGroup`, `ModelEffortWhere`, `ModelEffortValue`, `AgenticoEffort`. `effort={false}` picks the model
  alone. `ModelEffortField` is the picker as a form field (label, full-width trigger, error), controlled by the app.
  `cloudModelGroups` and `useCloudModelGroups` build the groups of the Cloud from the connections of the organization.
- CR-065: `ModelEffortFormField`, the picker as a field of the framework's `Form` (`name`, `effortName`). The picker has
  a search on top with more than 8 models (`searchable`), `multiple` models in order as numbered chips (`max`),
  `effortDefault` and `noneLabel`.
- CR-065: the picker is built on the framework's `AsyncDropdown` (CR-169): sticky headers, a field trigger, `required`
  of `ModelEffortFormField` validated by the `Form`, `max` blocks the other models, a group `badge` and a model `hint`
  / `highlight`. `ChatModelPicker` and `chatModelGroups`: the menu of the models in the composer of the chat, with the
  effort of that chat at its foot. The effort chosen there comes before the project's and the settings', and is saved
  and resumed with the chat (`EntityChatSnapshot.reasoning`).

## [0.84.0] - 2026-12-16

### Added

- CR-069: costs real and not real apart. A run on a subscription keeps what it would cost at use (`AgentActivity.subscriptionCost`: the cost of the runner, else the price list), never added to the real cost (0, as before). `runCost` gives it, `withSubscriptionCost` fills it in for the rows written before, `monthlySpend` sums it apart (`subscription { total, keys, projects }`), `GET overview` gives it (`activity.subscriptionCost`, `spend.spend.subscription`). Spend, budgets, limits and alerts count only the real cost.
- CR-069: the Activity shows under the cost of a run on a subscription "<amount> not real", and its detail "Cost not real (subscription)"; the Overview says the subscriptions of the month at their cost of use under the spend; Projects and the accounts of a provider show their cost not real apart.

### Changed

- No button in the header of a chat to show or hide the events of the agents: the turns on the objects of the chat are in it anyway (CR-067); the other events of the host follow the setting of the chats (Chats › events). `useShowThreadEvents()` gives a boolean; the keys `showEvents` and `hideEvents` are gone.
- The pagination of Activity and Guidelines scrolls with the table, no bar fixed to the bottom.
- The Activity in five columns, each a value and a muted line under it, with no scroll to the side: when (time, day), agent (its role, its agent and project), outcome (its badge, who asked), model (without its provider, the duration), cost (the real one, the one not real under it; "Subscription" for a run on a subscription). A Claude model by its family (`sonnet`), as the runner names it. The whole of each in its tooltip and in the detail of the run.

## [0.83.0] - 2026-12-16

### Added

- The agent a chat talks to is a band inside the composer, above the text (framework CR-167): its avatar, `Name (role)` and an X. It stays for the whole chat, also after the first message. `ChatAuthor.role` and `NewChatStart.role` say what the agent is.
- The X leaves the agent, not the chat: the same chat goes on with Agentico, which is told what was said (`agentLeft`, `chatTranscript`); the replies of the agent keep its name. `leaveNewChatSubagent` and `newChatSubagentLeft` keep a new chat of the panel from starting with that agent again.
- After the X, "/" goes back to the agent with this chat, as the first line of its group (`ChatAuthor.group`, else "In this chat"); the agent is told what was said meanwhile (`agentBack`). `resumeEntityChat(…, { note })` gives a resumed chat a note for its next turn.
- The menu "/" as the model picker (framework CR-168): a search on top, a heading per group, each agent as `/Name (role)` with its avatar as in the chat. `SubagentManifest.slashLabel`, `slashGroup` and `author`; an agent of a package sits under its workflow (`Workflow (app)`), else its app.

### Changed

- An agent with an executor of its own alongside the harness takes files when the harness does (the runner): the attachment stays in the composer of the chat of a project, and the files go to the runner with the message.
- Peer `@llmnative/react` ^3.29.0.

## [0.82.0] - 2026-12-16

### Added

- CR-068: the runs on the objects a chat follows reach it as they start, change and end: `GET agents/-/activity/stream?object=…` (server-sent events, at most 20 objects, what the person sees in Activity), `AgenticoActivityClient.stream(objects, signal)`. While a chat listens the runs of its organization are read again from the runner every 3 s (once for all the chats), so a studio the runner cannot reach sees them too; with a public address the notifications of the runner come at once.
- CR-068: under the card, a run that starts has its box at once (`ThreadEventsSource.authorOf(thread, role)` for who it is, else the role) until the app tells its turn; the app is asked to read its events again when a run starts or ends (`ThreadEventsSource.refresh(thread)`). The box of the agent at work shows live what it writes and the steps and tools it runs (the events of its run); once over, its time and cost beside the time. `ThreadEvent.role` ties a turn to its run (the role of the run, e.g. `architect`).

### Changed

- CR-068: a run on an object keeps the short role (`architect`, not `playbook__software-delivery__architect`), so its live box is the box of the turn the app told, not a second one with the qualified name.
- CR-068: in a chat that shows who speaks, the name of the agent opens the technical sheet of its turn (model, provider, account, tokens in and out, cache read and written, reasoning, cost) instead of the line under each reply; without a name the line stays.
- CR-068: the models of the runner in the composer are named by the model alone (`sonnet`); the provider is the header of their group.
- CR-068: the message of the person has the same room above and below its text.
- CR-068: no "Earlier session" button: the earlier sessions of a chat load when the person scrolls up to the top.

## [0.81.0] - 2026-12-16

### Changed

- CR-067: the turns of a workflow under the card come from the events of the host (`ThreadEvent.object`), as the chat already shows them: the agent with its icon, name and skill, a loader while it works, what it did once over. `ThreadEvent.completes` puts the end of a turn in place of its start; `ThreadEvent.final` ends the work (no wait after it). Before the first turn and between two turns a loader says the workflow is about to take it. Shown under the card even when the person hides the events; out of the turns of the chat.
- CR-067: a card has no View button any more: its title opens the link of its outcome in a new tab (e.g. the CR opened), else its whole text. Once an action ran, its buttons are gone and only the outcome stays.

### Removed

- The boxes of 0.80.0 read from Activity (`runSummary`, `nextPollMs` and the polling): the turns come from the host. The `object` filter of Activity and the short role stay.

## [0.80.0] - 2026-12-16

### Added

- CR-067: the agents of a workflow live in the chat. A card whose data name the object a workflow works on (`agenticoWorkflowObject`) shows, under its body, one box per run on that object read from Activity: agent and short role, a loader with the elapsed time while it runs, then outcome, summary, duration, cost and Details (opens the run in Activity); before the first run, "waiting for the workflow". Read every 5 s while something moves, else every minute, only while the chat is open.
- CR-067: `AgentCardOutcome.data` is merged into the data of the card, so an action (e.g. opening a CR) can name the object the workflow now works on.
- CR-067: the activity log is filtered by object (`GET agents/-/activity?object=`, `AgenticoActivityFilter.object`).

### Changed

- CR-067: the role of a run of a workflow is shown short in Activity (`reviewer` instead of `playbook__software-delivery__reviewer`).

## [0.79.1] - 2026-12-16

### Fixed
- The sheet of a runner no longer shows a failed update once the runner is at another release than the one that
  update went back to: after the runner of sherpalab was moved by hand to playbook-runner 0.75.0, it still said "the
  update to 2.17.0 did not work: the runner is back on 2.16.0" (the outcome stays in the data of the runner).

## [0.79.0] - 2026-12-16

### Fixed
- The update of a runner built FROM llmnative-runner (as Playbook's `playbook-runner`) could not work: Agentico offered
  the version of llmnative-runner and the runner set it in a variable its compose does not use (#50). With runner 2.18 a
  runner says its image (`image: { repository, version }`): Agentico shows the version of that image, with the base
  ("playbook-runner, on llmnative-runner 2.18.0"), and offers the latest release of that image, read from the tags of
  its registry (`GET runners/:id/latest`, public registries, kept ten minutes). On Coolify such a runner is refused
  (`image-on-coolify`). A runner of llmnative-runner is offered its releases as before.

### Changed
- `@llmnative/runner` ^2.18.0.

## [0.78.0] - 2026-12-15

### Added
- CR-064: the runs of a workflow carry their project and their role in the Activity. A run whose object named a choice
  (`origin.choice`, `@llmnative/runner` 2.17.0) writes `context.project` (the project id, so the project's budget and
  the project filter count it) and the new `context.role` (e.g. `architect`). The Activity shows the agent as
  `package · role`, its agents filter tells the roles apart, and `GET activity` takes `?role=`. A run without a choice
  is written as before.

### Changed
- `@llmnative/runner` ^2.17.0.

## [0.77.1] - 2026-12-15

### Fixed
- The settings of Agentico have one scrollbar again on a wide screen (the fix of 0.69.3 did not hold in the apps). The
  CSS of the framework comes after the app's and repeats `.overflow-auto` and `md:overflow-visible` in the same layer,
  so the body's `md:overflow-hidden` and the menu's `md:overflow-y-auto` lost to them: the body scrolled around the tab,
  and the menu did not scroll on a short screen. Both are now important.

## [0.77.0] - 2026-12-14

### Added (CR-063)
- The Guidelines tab of the panel, after To review, for whoever administers the organization: the agents of the server
  (their cards, the Reviewer aside) and, for the one chosen, its approved guidelines and the proposals to approve or
  reject (`AgenticoGuidelinesTab`, exported with `AgenticoGuidelines`). The proposals of the overview open it on their
  agent (`onOpenGuidelines`). The panel opens on it with `open('guidelines')` or `#agentico/guidelines`.

## [0.76.0] - 2026-12-14

### Added (CR-062)
- "Copy the key" of a memory: `createAgenticoServer({ memoryKeyCopy: true })` lets whoever administers a memory copy
  its key (`POST /memories/:id/key`, `no-store`, the copy logged without the key) to use the memory from another tool.
  `/me` says `memoryKeyCopy`; `backend.memories.key(id)`; the Memory tab shows the button in the box of a memory
  (`AgenticoMemoryTab keyCopy`). Absent, as before: a key never leaves the server.

## [0.75.1] - 2026-12-14

### Changed (CR-061, #46)
- A new session of a chat starts empty: it shows the events of the host from its own start, not from the end of the
  session before. What happened between two sessions is at the end of the session before it (each earlier session
  shows the events from its start to the start of the one after it); nothing is lost. `EarlierSessions openFrom`.

## [0.75.0] - 2026-12-14

### Added (CR-061, #46)
- The subagent a new chat starts with. `registerSubagents(manifests, { [id]: { newChat } })`: `newChat()` says, where
  the person is now, with which params that subagent starts (`{ label?, start(message) }`), or `null`. A new chat of the
  panel shows it on a badge of the composer and sends the first message to it (`startSubagent`, the message as opening,
  with the files and the model chosen) in place of the orchestrator; the person takes the badge away, or chooses
  another subagent with `/`, and the chat starts as before. `newChatChanged()` tells the panel the answer may have
  changed; `newChatSubagent`, `onNewChatChange`, `NewChatStart`.
- `startSubagent(id, params, { attachments, model })`: the files and the model of the first turn.
- The model of an agent of a project of the app: `AgentDefinition.modelProject(params)` names the project (its id in the
  organization) the agent works for; on the runner its model and effort are those Agentico resolves for that project and
  that agent (`projects.resolve`: the project's choice, else the default of where it runs), not those of the project of
  the person. `AgenticoHarness.resolveFor(project, agent)`, `AgentExecutor.prepare(params)` (read before the models are
  offered when a chat starts or is reopened).

## [0.74.0] - 2026-12-14

### Added (runner #11)
- The models of a project go to the runner it runs on (runner 2.16, `PUT /v1/choices`), so that a workflow resolves
  the model of an agent when its run starts, without a new package: when an admin saves them (the answer says
  `runner: ok|unsupported|failed`), and when the project moves to another runner (taken away from the one it left).
  Only the agents on a model of the runner (`<provider>::<model>`) with their effort; the project is named by its key
  (`organization/project`). `POST /projects/choices/sync` (backend `projects.syncChoices`) writes those of every project
  again; a runner before 2.16 answers `unsupported`. `runnerChoicesOf`.

## [0.73.0] - 2026-12-14

### Added (#45)
- Agentico is where a project's models are set; the apps show them and link there. `POST /projects/resolve`
  (backend `projects.resolve`) says, for each agent of a project as the app gives it (its id, its own default), the
  model and effort it will use and where each comes from: the project's choice, the agent's default, the default of
  where the project runs (its runner, as it answers, or the Cloud). `resolveAgentModel`, `runnerDefaultModel`,
  `AgenticoResolvedModels`.
- A link `#agentico/projects/<id>` opens the panel on the window of that project; `open(tab, target)` does the same
  from code.

### Changed (#45)
- The window of a project no longer says "Default" for an agent: it shows the model and effort it resolves to, and
  "No model" when there is none; when the runner it runs on has no default, it says so with a link to Connections.
- The default of the organization on its runner is required: the runner card says so while it is missing, and a
  workflow does not go on without it (`runner-no-default`).

## [0.72.0] - 2026-12-14

### Added (#44)
- The sheet of a runner has a **Workers** section (runner 2.14): how many agents of the runs work at once, the memory
  and the cores of each, what the machine suggests and where each value comes from (saved, environment, none). Saved
  with `PUT /v1/platform/limits`, they hold from the next agent without restart; "Back to the environment" puts the
  values of the runner back. For whoever administers the runner (the platform, or the admin of an organization that
  owns it, as its update); a runner before 2.14 is told to be updated. Backend `runnerLimits.get/set`, routes
  `GET|PUT /runners/<id>/limits`.
- The details of a workflow let the admin of the organization change its rules for it (runner 2.15): longest run,
  failures in a row before the error, runs at once per group; empty puts the package's value back. A member reads them
  as they hold. Backend `packages.setWorkflowRules`, route `PUT /packages/workflows/<owner>/<name>/rules`;
  `WorkflowState.rules`.
- `@llmnative/runner` ^2.15.0.

## [0.71.1] - 2026-12-13

### Fixed
- The result of an agent on the runner that answers its own object, not the envelope (`{ issue, left, next, summary }`
  of an agent written as a package): that object is its result (it was lost, the card of the run empty).

### Changed (CR-060)
- The sub agent chosen with "/" is a badge of the composer (its label, with ×), not text: the message carries
  "/<name>" for the model, and the chat shows it as a badge before the request.

## [0.71.0] - 2026-12-13

### Added (CR-060)
- An agent of a workflow only: `AgentPackage.chat: false` (runner 2.12) is written in its manifest and kept in
  `PackageView.chat`; no chat offers it as a sub agent.
- `SubagentManifest.inline`: a sub agent of the app with an executor runs in line in the chat as an agent on the
  runner does (its card at once, its outcome to the model in the same turn), e.g. a role of a workflow run through it.
- Exported for the hosts: `followRun`, `runCard`, `runCardData`, `getChatPackagesClient`, `ChatRunCardData`,
  `ChatPackagesClient`.

## [0.70.1] - 2026-12-13

### Changed (CR-060)
- The menu "/" names a sub agent with "/" between app and agent (`/cms/redirects`), never the id of the tools of the
  model (`cms__redirects`); a message is chosen by that name or by the id. `SubagentManifest.slashName` gives a name
  with more levels (`playbook/software_delivery/alex_reviewer`); `slashNameOf(id)`.
- The sub agents are one section of "/" (*Sub agents*), and the button of the composer has the icon `/`.

## [0.70.0] - 2026-12-13

### Added (CR-060)
- Sub agents in line in the chat, as the chatbots of the field call one: the tool of the orchestrator of an agent on
  the runner (a package) runs it now. Its card shows in the chat at once and follows the run (tools, writes to approve,
  outcome, destinations); its outcome (`status`, `result`, `reason` or `error`) goes back to the model in the same
  turn, which answers with it. No step, no *Back to the chat*. The sub agents of the browser with a report or components
  stay steps (CR-033).
- `AgentTool.execute(input, work?)`: `work.card` shows the card of a tool while it works, `work.signal` the stop of
  the turn (also when a harness calls the tool, `runHostTool`). A tool that does not use them is unchanged.
- "/" in the main chat (the composer that starts it and the one of the session) lists the sub agents the person may
  call, grouped by app, with a button *Sub agents* next to the attachment (`@llmnative/react` 3.27.0,
  `Chatbot.commandsButton`). The one chosen is for that request: loaded for its turn, no chip.
- The result of a run in the chat reads well: a plain value on a line, rows as a table, the rest as indented JSON.

### Changed
- `@llmnative/react` ^3.27.0.

## [0.69.3] - 2026-12-13

### Fixed
- A workflow is off until someone switches it on, those of the app too (`isActive`). On by default, a workflow of the
  app still missing its configuration was given to the runner with every switch of the organization: the runner refused
  the whole list (`workflow-incomplete`) and no package could be switched on.
- The window of a package says next to its switch why a save was refused or what to confirm (it was at the bottom,
  out of sight).
- The settings of Agentico have one scrollbar: the box of the tab no longer scrolls around the pane of the framework.

## [0.69.2] - 2026-12-12

### Fixed
- An agent of the registry made a package (`agentPackageOf`) answers in the envelope of the runner (`confidence`,
  `reason`, `result`) even when its command names another (`envelope`): the runner reads `confidence` for the threshold
  and Agentico `result` for the answer, which the chat gives to the destinations of the package. The envelope of the
  app stays the one of its registry (its runs in Agentico).

## [0.69.1] - 2026-12-12

### Fixed
- A run of a workflow out of credit (runner 2.11: no failure of a workflow) is no longer counted for
  `rules.failuresToError`: the count stays as it was. It carries `waitsForCredit { until? }`, is shown with the badge
  "Waits for credit" (until when, when known) and stays out of the errors of the activity log (`isWorkflowWait`).

## [0.69.0] - 2026-12-12

### Added (CR-059)
- Workflows that prepare the container of their agent (runner 2.10, phase A4): `WorkflowPackage.hooks.prepare` and
  `rules.maxPerGroup`, `rules.failuresToError`, `rules.runMinutes`, written in the manifest as the runner takes them
  and checked by `checkPackage` (1 to 100, 1 to 20, 1 to 1440 and not over `claimMinutes`, a command for
  `prepare`).
- The card of a workflow says it prepares the container of the agent (a declared exception: a token and variables,
  the secrets masked) and shows its rules; switching it on asks to confirm that, also when all it uses is already on
  (`needs-confirmation` with `prepares: true`). `PackageView.prepares`, `PackageView.workflowRules`.
- The failures in a row of an object of a workflow are counted as the runner counts them: a run under
  `failuresToError` says `workflowFailures: { count, of }` and is a retry (no error on the log, out of
  `status=error`); the one at the threshold is an error with its attempts. `isWorkflowRetry`;
  `WorkflowState.runs[].failures`.

### Changed
- `@llmnative/runner` ^2.10.0.

## [0.68.0] - 2026-12-12

### Added (CR-058)
- The card of a run of an agent on the runner offers, once its result came (`ok`), where it may go — as a run in the
  foreground: the destinations of its package (`registerPackageDestination`), the components open of its twin of the
  browser, JSON. A destination gets `{ input, command }` of the launch, the fields of `input` and the
  `pinnedEntityId` of the component open; the ones applied are saved with the card (`ChatRunCardData.applied`,
  `input`, `command`). Nothing below the threshold, after an error, for a tool.
- A package of the app and the subagent of the browser with its name are one agent (`cms/theme` ↔ `theme`, no
  declaration): a run of the package reaches the components of the subagent (`useSubagentComponentContext`), in the
  foreground and from the card, and the orchestrator offers the package where it offers the subagent (page anchored
  to it, routing). Never for a package of another app. `packageTwinOf`, `componentSubagentOf`, `resultMetaOf`;
  `setPackageSubagents(…, own)`.

## [0.67.0] - 2026-12-12

### Added (CR-057, runner 2.9)
- Workflows as packages of the app: `defineWorkflowPackage({ name, version, label, description, runtime, hooks: { verify?,
  select, apply? }, files, triggers, routing?, handoff?, rules?, agents, tools?, network?, config?, timeoutSeconds? })`.
  `PackageKind` adds `workflow`; `packageFiles` writes its manifest as the runner takes it (trigger descriptions
  stay in the app), `checkPackage` says what the runner would refuse (a webhook without `verify`, a trigger named
  twice, a cron out of range, routing to an agent it does not launch, `rules.chain` without `handoff`). `isCron`.
- Switching a workflow on switches on the agents it launches and the tools they and it use, once confirmed
  (`needs-confirmation` with `switchOn`); the configuration of those tools first (`needs-config`); a refusal of the
  runner (`workflow-incomplete` with `problems`) leaves everything as it was. Switching off an agent or a tool an
  active workflow uses asks to confirm (`workflows`) and switches the workflow off too. The runner gets
  `{ agents, tools, workflows }`.
- A **Workflows** tab in the settings (App group): each workflow with its sub agents, its triggers, the address of a
  webhook to copy and make again, the times of a schedule and their zone, *Launch now* with an event, its last runs.
  Every member sees it; only an admin switches it on, configures it and changes it (addresses never reach a member).
- Server: `GET /packages/workflows/<owner>/<name>`, `PUT …/schedules`, `POST …/webhooks/<trigger>/rotate`,
  `POST …/launch` (admin); `/packages/config/<owner>/<name>?kind=workflow`; client `backend.packages.workflow`,
  `setWorkflowSchedules`, `rotateWebhook`, `launchWorkflow`, `toolConfig(name, kind)`.
- The runs of the workflows on the activity log, which every member of the organization sees (caller
  `trigger`, `workflow:<workflow>:<trigger>`, the object in `context.refs`): told by the runner with a signed
  notification at `<publicUrl>/runner-events/<app>/<runner>` (new option `publicUrl`; HMAC with a secret kept in the
  secrets, five minutes of tolerance, any host), and read again from the runner when the activity is opened
  (`since`, at most once a minute) — no connection kept open. An `apply` waiting for a person (`rules.approveApply`)
  is a write held: in the queue and on the card, decided on the runner.

### Changed
- A run launched in the background from the chat finishes by itself: its writes run (`writes: "auto"`), kept in the run.
- `@llmnative/runner` ^2.9.0.

## [0.66.0] - 2026-12-11

### Added (CR-056, runner 2.8)
- Agents with tools as packages: `defineAgentPackage` takes `execution: 'harness'`, `tools` (20 at most; `<name>` of the
  app or `<app>/<name>`) and `skills`; an agent of the registry whose tools are tool packages is an agent `harness`
  (`agentPackageOf(spec, toolPackages)`). The catalog shows "With tools" and the tools of an agent.
- Runs launched without waiting, followed by their stream: `backend.packages.launch`, `getRun`, `runEvents`,
  `cancelRun`, `approveRun`, `rejectRun`, `forgetChat`; server `POST /packages/runs`, `GET /packages/runs/<id>`,
  `GET /packages/runs/<id>/events` (the server-sent events of the runner passed on as they are, from `after` /
  `Last-Event-ID`), `POST /packages/runs/<id>/cancel|approve|reject`, `POST /packages/forget-chat`. A run is on the
  activity log at once (`queued`/`running`); its outcome is written as its stream passes, at the next read, or when
  the server starts.
- In the chat, a package of the runner launches and its card (`RunnerRunCard`, `data.agenticoRun`) follows it: the
  tools it calls, the writes it holds with Approve / Reject, Cancel, its outcome; saved with the chat
  (`useAgent().updateCard`) and followed again when the chat is opened. `background` (only when the person asks) lets
  the chat go on, the model hears the outcome with the next message; `resume` goes on with the work area of an earlier
  run. The agents `harness` of the app are in the chat. Archiving a chat takes its work areas away on the runner.
- Every run on the runner waiting for a person enters the review queue; approving or discarding there decides on the
  runner (discard with `reason`); once the run is over, a review still open is closed with who decided.
- `AgentRunStatus` `queued`, `running`, `cancelled`; `AgentRun.runner`; `AgentWrite` id, status, output.

### Changed
- `@llmnative/runner` ^2.8.0.
- An agent with tools that are not packages is skipped with them named (was: "uses tools (runner phase R2)").

## [0.65.0] - 2026-12-11

### Added (CR-055)
- The packages of other apps on the runner in the chat: an agent switched on for the organization is a subagent of the
  chat (`<app>__<name>`, label `<label> · <app>`) that runs once on the runner — a step, then a card with its result and
  confidence, its run in the activity log — and a tool switched on is a tool of the chat, run on the runner after the
  approval of the person when it writes. Offered by the Pages like the subagents of the app, else loaded with
  `load_tools`; tools in generic chats. Read again when a package is switched on or off.
- `registerPackageDestination(name, destinationIds)`: destinations of the app for the output of a package of another
  app (without one, the output stays in the chat as a card).
- `getChatSubagents()`, `chatPackageId`, `reloadChatPackages`, `zodOfAgentSchema`; `SubagentManifest.commandInParams`.

## [0.64.0] - 2026-12-11

### Added (CR-054)
- Packages on the runner (`@llmnative/runner` ^2.7.0): `defineToolPackage` (a Node or Python program run by the runner
  in its own container) and `defineAgentPackage`; the declarative agents of the registry become packages when they
  can (no tools, no memory). Option `agents.packages` of the server.
- The server sends the packages of the app to a runner when it connects and once after each start (only the changed
  ones, those no longer declared removed), and removes them all when the runner is disconnected;
  `server.packages(app).syncAll()`, route `POST packages/sync` (platform).
- Active per organization: those of the app on, those of other apps off until its admin switches them on; switching
  an agent on switches its tools on; a tool used by active agents asks for a confirmation; a tool with a configuration
  needs it first. The values go to the runner and are never kept by Agentico. Routes `GET packages`,
  `PUT packages/active`, `GET|PUT packages/config/<owner>/<name>`, `POST packages/run`.
- `AgentRunRequest.options.where` (`'runner'` or a runner id): one run of an agent of the app on the runner.
- MCP: the active packages of other apps, as `<app>.<name>`, for a key of an organization.
- Pages Sub agents and Tools: the section *On the runner* (app, version, state) and its detail (Active, configuration).
- `backend.packages` (`AgenticoPackagesClient`); `AgenticoBackendError.details`.

### Changed (CR-054)
- The keys Agentico makes for the namespaces on a runner also have `packages:tenant` and `run`; an older key is
  replaced the first time the runner refuses it.

## [0.63.0] - 2026-12-11

### Added (CR-053)
- The MCP endpoint of an app at `<basePath>/mcp` (option `mcpApp`; `mcpUrl` is the address the page shows): JSON-RPC 2.0
  over HTTP — `initialize`, `ping`, `tools/list`, `tools/call`. It exposes the agents of the registry (one MCP tool per
  command, `<agent>__<command>`) and the tools of the app on the server: a key (`Authorization: Bearer agx_…`) sees and
  calls its own set, without a key the public access its readers. A write, by a tool or by an agent, never runs at once:
  it waits in the queue To review as `needs-approval` and runs when approved.
- A key may work in an organization (one the app knows): its runs use its data, budget, model keys and log.
- `AgentRunRequest.options.holdWrites` (set by the server): the writes of the run wait for a person.

### Changed (CR-053)
- The page MCP lists what the server exposes (`McpAccessView.catalog`, with who writes) instead of the subagents and
  tools registered in the browser; the server takes who writes out of the public access.

## [0.62.0] - 2026-12-11

### Added (CR-052)
- The page MCP in the App group (with a backend): the MCP server of the app — its address, what it exposes, how many
  tools write — and who reaches it: the public access (only what reads; a subagent that uses a tool that writes writes
  too), the chat of Agentico (internal) and the keys, each with its own subagents and tools, a kind and an expiry. A key
  is shown once, when it is made; Agentico keeps only its fingerprint (sha256); revoking removes it. Subagents and Tools
  have a column and a section "On MCP".
- Server: `GET mcp-access` (everyone), `PUT mcp-access/public`, `POST|PUT|DELETE mcp-access/keys[/id]` (the platform),
  `server.verifyMcpKey(app, key)`, option `mcpUrl`; backend `mcpAccess`; `createMcpAccess`, `mcpReach`, `mcpKeyExpired`.

## [0.61.1] - 2026-12-11

### Changed
- Pages: the panel says "page" where it said "rule" (Pages, + Page, delete or restore a page, final page).
- Subagents: the paths of a page are one per line in "Where the chat offers it".

## [0.61.0] - 2026-12-11

### Changed (breaking, CR-051)
- A page has more paths: `AgenticoPageRule.patterns: string[]` (at least one) replaces `pattern`, no alias. The page applies
  when one matches; the first matching one gives the groups; a named group of another path of the page is empty in the
  context. `validateAgenticoRouting` reports `missing-pattern`; `cleanRoutingChanges` wants `patterns`.
- The server drops a kept page rule without `patterns` when it reads the Pages (and the old paths of a subagent).
- Pages: the paths of a page are rows of a `Repeat` in its modal; the table and "Where" of the subagents show them all.

## [0.60.0] - 2026-12-11

### Changed (breaking, CR-050)
- Where the chat offers a subagent is said by the page rules: `AgenticoPageRule.subagents` (ids, in order) and the final rule
  "All other pages" (`AgenticoRouting.fallback` / `AgenticoRoutingChanges.fallback`: `{ context?, subagents? }`), which applies
  when no rule matches. `AgenticoSubagentRouting.paths` and `matchesAnyPath` are gone, no alias: a subagent named by no rule
  is offered only when a chat is scoped to it; `cleanRoutingChanges` drops saved `paths`. No routing = everything offered.
- New `rulesOfferingSubagent`, `offerSubagentOn`, `FALLBACK_RULE_ID`; `validateAgenticoRouting` warns about an unknown or
  anchored-only subagent in a rule (`where: 'fallback'` for the final rule).
- Pages as the prototype: a table of the rules (drag to reorder; rule, context, subagents in chat) with "All other pages"
  last; the modal has name, path, context, subagents offered in chat, the danger zone (delete an added rule, restore a
  changed one). A new rule goes last, its id from its name. Save only once something changed. No "Try a path".
- Subagents: "Where the chat offers it" is a switch per page rule (and for "All other pages"); the column Where and the
  tab Chat list the rules.

## [0.59.3] - 2026-12-10

### Fixed
- Tools: the help of a tool as a CLI wraps its lines instead of scrolling sideways.

## [0.59.2] - 2026-12-10

### Fixed
- Tools: the search sits on the line of the filters (no margin of a field of a form under it).
- The description of a tool and of a subagent takes the whole width of their window.

## [0.59.1] - 2026-12-10

### Changed
- The fields of a contract (Parameters, Result, Input, Output; the help of a tool as a CLI) explode nested objects,
  lists of objects and maps of objects, each under its parent (`fonts[].family`, `ci.status`, `rows{}.code`): the shape of
  every element is said, not only `object[]` (`schemaFields`).

## [0.59.0] - 2026-12-10

### Changed (breaking)
- A tool is a CLI (CR-049): `outputSchema` and `effect: 'read' | 'write'` are required in `AgentTool` (the browser,
  Zod) and `outputSchema` in `AgentServerTool` (the server, `AgentSchema`). The answer of a tool is checked against its
  output schema on every path (the harness, the chat, the gate of the server, the writes approved in review): out of
  its contract it is an error of the tool and never reaches the model. A tool without its contract is refused when
  the tools are made (browser) and at the start of the server (for an app in JavaScript).

### Added
- `renderToolCli(tool)`: the help of a tool as a CLI (name, description, effect, usage with its flags, params, output),
  from its schemas. `toolOutputError(tool, output)`.
- Tools as the prototype: searched and filtered by effect (All, Read, Write), one row per tool (name and what it does,
  effect, who uses it); a row opens it — its parameters and its result from its schemas, who uses it (all the
  subagents or one switch each, Save only once something changed), its help as a CLI.

## [0.58.0] - 2026-12-10

### Changed (breaking)
- The contract of a command is its input and its output (CR-048, as CR-035 and architettura §3.1 say): `outputSchema`
  is required in `SubagentCommand` (Zod) and in `AgentSpecCommand` (`AgentSchema`); `checkAgentSpec` refuses a command
  without it. The window of a subagent shows the fields of its output as those of its input. An app adds the schema of
  the result of each command (no alias, no fallback).
- No thresholds of the organization (`AgentBudgets.thresholds` is gone): the alert thresholds are of each project
  (`projectThresholds`, CR-047); `budgets.set` refuses `thresholds`. A record that still has them moves them, once, to
  each project with a budget.
- Guidelines: a proposal is written one guideline per row (a `Repeat` of @llmnative/react).

### Changed
- Subagents as the prototype: a table (the subagent with its version and what it does, the model its card recommends,
  where the chat offers it, its tools); a row opens it — its commands with the fields of their input and output, where
  it is offered (paths added and removed there), its tools as switches, Reset — Save only once something changed.
- "Try a path" is gone from Subagents, Tools and Pages (a playground of its own will test paths).

## [0.57.0] - 2026-12-10

### Added
- Chat as the prototype: "Your chats" (model and effort in one picker — a Default badge on the project's choice when you
  choose none — titles by the model, events of the other agents; only for you) and "Subagents in chat" (one switch
  per subagent and one for all, for the whole workspace, set by its admin: `GET/PUT /chat-agents`,
  `backend.chatAgents`). A subagent turned off is neither offered nor loadable in the chat, unless the chat is scoped
  to it. The model and effort you choose apply to the chat on the runner too, before the project's.

### Changed
- Every Save of Agentico is on only once something changed (`useDirty`, `SaveFooter`).
- The picker of model and effort lines up with the right of its button where it sits on the right (`position`).
- The Chat tab no longer lists the providers a chat may use (the picker shows the models of the runner and the Cloud).

## [0.56.1] - 2026-12-10

### Added
- Projects (CR-047): the window of a project lists the subagents of the app too (they run where the chat runs), each
  with its model and effort; the choices of the project reach the browser in `/me` (`models`) and the harness of the
  runner applies them: the model of the project for the chat and for each subagent comes before the one the person
  used last (a pick in the composer still wins), and its effort goes with every turn (`AgenticoHarnessTurn.reasoning`,
  `AgenticoHarness.choiceFor`, `useAgent({ agent })`).

### Changed
- Projects: no "Organization defaults" any more (runner and memory are chosen in each project). A project that chose
  nowhere follows the runner the organization was put on before, else it says "To choose"; with no memory given to
  the organization, a project writes in the first memory of its own.
- An admin of an organization puts its projects only on its own runners and memories and on those the platform gave
  it; the others are the platform's to give (as CR-027 and CR-028).

## [0.56.0] - 2026-12-10

### Added
- Projects as the prototype (CR-047): one table (project, where it runs with its default, the memory it writes and
  those it reads, the budget of the month with its bar, the runs and reviews of 30 days); a row opens the project —
  where it runs (a runner of the organization or the Cloud, "current" marked), the model and effort of its chat and of
  each agent (a Default badge and where the default comes from), its working memory and its read-only memories
  (grouped by memory), its monthly budget, the thresholds of its alerts, and Reset. The currency sits above the table.
- Server: the settings of a project (`PUT /projects/settings`: `where`, `memory`, `reads`), `places` and `usable`
  in `GET /projects`, `GET /projects/runners/:id`. The chat of a project goes to its runner with a key of the
  organization there (the organization stays where it is); `/me`, `/memory` and the context of a run use the memory
  of the project, and the search reads its read-only namespaces too.
- Memory: a "Used by" column (the projects that write or read each namespace).

### Changed
- Alerts: the thresholds are of each project (`budgets.projectThresholds`); a project without its own alerts at the
  `activity.thresholds` of the server, default 80% (was 50/90/100 for the organization); 100% always alerts.

### Removed
- The Budgets page (`AgenticoBudgets`, `AgenticoProjectBudgets`): the budgets are of the projects, the key limits in
  the sheet of each Cloud provider, the alerts in the Overview. The fallback rates leave the panel (default 0.2).

## [0.55.0] - 2026-12-10

### Changed
- Memory (CR-046): the namespaces of all the memories in one flat table on the page, under the boxes (namespace,
  memory, documents, memories), no longer inside the sheet of a memory; a row opens its memory, one that does not answer
  is said apart.

## [0.54.1] - 2026-12-10

### Fixed
- Typing a new address of a runner no longer loses the focus when "Check" appears or goes away: the field keeps its
  inset slot always, so it is never rebuilt.

## [0.54.0] - 2026-12-09

### Changed
- The name of a runner follows its address until one is chosen (CR-045): a name never chosen (none, or the host of its
  address) is taken from the new address when it changes; an empty name goes back to it. In the sheet the field is
  empty with the address as its hint ("Empty: it follows the address"); a name typed stays.

## [0.53.0] - 2026-12-09

### Changed
- A runner is disconnected also while workspaces work on it (CR-044): they are left with no runner (their key there
  revoked, their chats there forgotten) and get `no-runner` until another is given to them in Projects. The danger
  zone and its confirmation name them. One owner of a shared runner leaving it takes its own workspace off it.

## [0.52.1] - 2026-12-09

### Fixed
- "Check" in the sheet of a runner sits inside the address field, on its right, aligned with it (no longer a
  taller button beside it); the field leaves it room.

## [0.52.0] - 2026-12-09

### Changed
- The sheets of a runner and of the Cloud are narrow as the prototype (32rem), also stacked on the settings; the
  picker names a model it has not read (`opus`, never `claude-code::opus`).
- The picker of model and effort as the prototype: two sticky headers (where the models run — `Runner · name`, `Cloud` —
  then the provider, in plain case), no header of a provider without models, and on a runner only the providers the
  workspace can run there; the effort on one line, "Default" for the model's own.

## [0.51.0] - 2026-12-09

### Removed
- The default runner of the project and draining (CR-043): no switches nor badges in the sheet of a runner, no
  `isDefault`/`draining` on the server (`PATCH /runners/:id` ignores them; records that still have them are read as
  before). A workspace put on no runner works on the first one it owns, or gets `409 no-runner`: it is never put on a
  runner of the platform by itself any more. Connections warns when there is none, Projects says "No runner", and the
  chat tells the person to have one given to the workspace.

## [0.50.0] - 2026-12-09

### Changed
- Connections as the prototype (CR-042): "+ Provider" is an icon with no border in every section (no "+ Harness"); the
  title of the Cloud opens its sheet with its default model and effort; the title of a runner opens its sheet (no
  pencil): state and version, name, address, default model and effort, the update only when there is one (or one going
  on, or one that failed), the switches of the platform, "Disconnect the runner" in the danger zone (blocked while
  projects run on it); Save, on only once something changed, saves name, address and default together; a changed
  address has "Check", which asks the runner there without saving. The footer of the Cloud and of the runner of the
  workspace shows its default. One default per runner (on the runner: the subscription of the chosen model).
- `ModelEffortPicker`: one menu that picks a model and its effort together (models by provider, effort at its foot).
- The latest release of the runner read from npm is kept for an hour only when the read succeeds.

### Added
- Server: `POST /runners/:id/check-url` (`backend.checkRunnerUrl`), whether the same runner answers at a new address.
- Server: `GET`/`PUT /cloud-default`, the default model and effort of the Cloud of an organization (`backend.cloudDefault`).

## [0.49.0] - 2026-12-09

### Changed
- Projects (CR-041): a click on the row of a project opens "Project · name", with its budget of the
  month (spent, bar, limit in the currency of the organization) and the models of the chat and of each agent; one Save
  writes what changed, and a budget that is not a number saves nothing. The two windows (budget, models) are gone.

## [0.48.0] - 2026-12-09

### Changed
- Connections with one experience (CR-040): my subscriptions, the Cloud and the runner of the workspace each have
  "+ Provider", and their title and cards open the same modal, titled as the section, with the providers of the Cloud
  (Subscriptions, Pay as you go) and no extra frame or intro (`RunnerAccounts` with `framed={false}`, runner 2.6.2).
- My subscriptions offer the keys by use too (Anthropic, OpenAI, Gemini, Mistral, DeepSeek, OpenRouter, OpenCode Zen):
  the runner uses a person's before the workspace's; the person pays them, outside the budgets of the organization.
- A runner: a pencil next to its title opens its settings (address, version and update, Coolify, default and draining
  each explained in a line, Disconnect); its accounts are in its providers.

### Added
- The address of a runner can be changed (`PATCH runners/<id>` with `url`, `backend.setRunnerUrl`): kept only when the
  same runner answers there with its platform key (`RUNNER_UNREACHABLE`, `INVALID_URL`, `RUNNER_ALREADY_CONNECTED`).

### Dependencies
- `@llmnative/runner` ^2.6.2.

## [0.47.2] - 2026-12-09

### Fixed
- Connections (CR-039, as the design): "+ Harness" is only on the runner of the workspace (where its harnesses are) and
  opens its harnesses (Claude Code, opencode) with their accounts and defaults, no longer the whole card of the runner;
  no intro text; my subscriptions end with a link to Workspace → Chats, where the default model of my chats is picked.
- `docs/architettura-agentico.md`: runner (the machine), harness (the agent program on it) and provider (the Cloud)
  defined apart.

## [0.47.1] - 2026-12-08

### Fixed
- Settings panel (CR-039): on a wide screen the menu of the tabs stays where it is and the tab scrolls on its own (the
  body of the modal no longer scrolls as a whole); below `md` it stays one column, as before.

## [0.47.0] - 2026-12-08

### Changed
- The settings panel as the prototype (CR-039, `docs/agentico-ui.html`): titled Agentico with the organization and the
  project the person works in; an icon for each tab and the number to review as a badge, a narrow menu split from the
  content by a line, the content without a box around it.
- Overview: the three totals as tiles (activity of 30 days with how many projects, to review, spend of the month with
  the bar on the budget), what is to do with an icon and its action on the right, and the table of the projects (the
  one the person works in marked "here", where they run, activity, to review, spend on the budget of the month).
  `GET overview` gives the runs of each project (`activity.byProject`).
- Connections in sections: my subscriptions, the Cloud (a card for each provider with its keys), one per runner (online,
  version, the projects on it, the subscriptions and defaults of the runner of the workspace), Add a runner; the
  sections and their cards open the modals as before.

## [0.46.0] - 2026-12-08

### Added
- `createAgenticoServer({ chats: 'person' })`: the chats kept on the server are only of who wrote them (an app whose
  chats are private, as the CMS); `'organization'` (the default) shares them with the people of the organization.

## [0.45.0] - 2026-12-07

### Added
- The models of a project (CR-038, architettura §6.8): in Projects, for the chat and each agent on the server, model,
  fallback, effort, confidence threshold, retries and daily cap of fallbacks; an empty field keeps what the card
  recommends, and each row says where its values come from; a warning for models outside the EU. Kept in
  `agentico_models` (`GET|PUT agents/-/models`, admins of the organization); `createAgentRunner` uses them: the
  request, then the project, then the `settings` hook of the app, then the card. Past the daily cap of fallbacks a run
  keeps the first answer (below the threshold, to review).
- The agents on the server answer with the Cloud keys kept in Agentico (`createConnectionsModelPort`, the default when
  the app passes no `agents.model`): the keys of the organization of the run in their order, skipping a key at its
  monthly limit and one that fails; who paid is the account (`provider:account`). The modal of a Cloud provider shows
  the spend of the month of each key and its limit, changed by an admin.
- The settings of the chats of each person (`agentico_settings`, `GET|PUT me/settings`) and the chats of the scopes of
  the organization (`agentico_chats`, `GET|PUT|DELETE chats`) on the server of Agentico: with a backend and no store of
  the app they are kept there and follow the person to another browser; what this browser had is moved there once.
- The Pages of the app on the server (`agentico_routing`, `GET|PUT routing`): the same for all its organizations,
  changed by the platform, read-only for the others (`AgenticoRoutingStore.canSave`).
- `GET|PUT agents/-/currency`: the currency of the organization, read by everyone in it, set by its admins. The spend
  alerts carry the amounts in it too (`AgentAlert.display`), for the mails of the app.
- `importFromHost({ app, keys, projectModels, chatSettings, routing, currency })` on the server: what an app had in its
  stores, moved into Agentico; it may run at every start and never overwrites a value already there.

### Changed
- `AgentModelPort` gets the `context` of the run.

## [0.44.0] - 2026-12-07

### Added
- The settings modal in groups (CR-037, architettura §6.2), with the vertical tabs of @llmnative/react 3.24: on top
  Overview, Activity ("My activity" for a member) and To review with its count; then `Workspace · <organization>`
  (Connections, Memory, Projects, Budgets and alerts, Chat) and `App` (Subagents, Tools, Pages); the tabs of the host
  last. Each tab only to who can use it.
- Projects shows the spend of the month of each project of the organization on its budget, and an admin changes it
  (`<AgenticoProjectBudgets>`, exported).
- The currency of the organization: `AgentBudgets.currency` (`{ code, perUsd }`), set by an admin in Budgets and alerts
  ("Currency"), given by `GET overview` to every viewer; the views show the amounts in it when the app passes no
  `currency`. Amounts stay in USD.
- `useAgenticoSettings().open(tab?)` (`AgenticoPanelTab`) and the link `#agentico/<tab>` (`AGENTICO_HASH`): the app opens
  the panel on a tab, from its pages too.

### Changed
- Peer `@llmnative/react` ^3.24.0 (for `TabGroup`).
- The settings modal is wider (`2xl`) and opens with the chat of Agentico closed too.

### Fixed
- The overview of the platform working in an organization (the Admin of an app that is the platform) counted no
  spend nor budget: it now has the organization it works in.

## [0.43.0] - 2026-12-07

### Added
- `currency?: AgenticoCurrency` (`{ code, perUsd }`, exported type) on `<AgenticoBudgets>`, `<AgenticoOverview>` and
  `<AgenticoActivityView>`: the amounts, always kept and computed in USD, are shown in that currency at the rate the
  app gives (e.g. `{ code: 'EUR', perUsd: 0.92 }`). The budgets editor shows and takes the amounts in it and saves them
  back in USD; a field left as it was keeps the amount it had. None, USD as before.
- `activity.budgets?: 'stop' | 'alert'` (default `'stop'`, as before): with `'alert'` the budget of a project only
  raises its alerts, a trigger's runs go on past it (an app whose agents must not stop).

## [0.42.0] - 2026-12-07

### Added
- `<AgenticoBudgets backend locale agents? />` (CR-036, §6.8): the spend of the month in USD, the budget of each
  project and the limit of each key that pays with what they spent and the share used (a key at its limit marked
  exhausted), the alert thresholds and the fallback rates per agent, edited by an admin in one form; then the alerts,
  open ones to close and the closed ones with who closed them.
- `<AgenticoGuidelines backend agents agent? locale />` (CR-036, §6.7): for an agent of the app, the guidelines approved
  in the project (an admin removes them), the open proposals with their reason, errors and trial on the decided cases,
  current and proposed side by side (approve, reject), those decided before, a person's proposal and the Reviewer to
  run, saying why it proposed nothing.
- `<AgenticoOverview onOpenGuidelines? />`: a proposal to decide opens the guidelines of its agent.

### Fixed
- A spend alert kept its amount to the cent: a budget of a few cents warned of a spend of $0 (now to the millionth).

## [0.41.1] - 2026-12-05

### Added
- `agents.activity.queue: false` (and `createActivity({ queue: false })`): the run of a trigger below the threshold or
  with writes held back is written to the activity log without entering the review queue (no `reviewId`), for an app
  that keeps its own queue of those cases (CR-036).

## [0.41.0] - 2026-12-05

### Added
- CR-036 (phase 4): what Agentico keeps of the runs of the agents on the server.
  - **Activity log** (`agentico_activity`): one row per run of `createAgentRunner` (`activity`, on by default in
    `createAgenticoServer`, `agents.activity: false` turns it off) with caller, context, input bounded to the schema,
    outcome, attempts, who paid, tokens, cost, duration and fingerprint; not for a dryRun, a replay or an error of the
    request; trials marked. `purge()` (retention, default 90 days) and `forget(refs)` (rows, corrections, reviews).
  - **Costs**, always in USD: from the model port (`costUsd`) or the price list of the app (`pricing.models`, USD per
    million tokens); budgets and alerts in USD too; a subscription is a fixed cost, outside the spend; a model without a price is
    counted apart.
  - **Budgets and alerts**: monthly limit per key (`keyAvailable(paidBy)`) and per project — at the cap a trigger gives
    the new error `over-budget` without calling the model, a person runs only with `options.confirmOverBudget`; alerts
    of spend (thresholds 50/90/100%) and fallbacks (rate per agent, the day before), written once, told to the app
    first (`onAlert`), from `checkAlerts()`.
  - **Review queue**: a trigger's `below-threshold` and `needs-approval` enter it; approve (the writes held back run
    with the tools of the server), correct (checked against the output schema), discard; `onReview`.
  - **Corrections as examples**: the approved guidelines and the most alike corrections (5 of the latest 60,
    `similarity` hook) go in the system prompt of the next runs of the agent in the project; a trial gets none.
  - **Guidelines and the Reviewer**: proposals `open → approved | rejected | superseded`; `reviewAgent()` asks the
    declarative `agenticoReviewer` for guidelines from the errors (at least 3, `choiceOf` hook) and tries them on the
    decided cases.
  - Routes `agents/-/activity`, `reviews`, `budgets`, `alerts`, `overview`, `guidelines/:agent`, `proposals/:agent`,
    `review/:agent`, `purge`, `forget`, filtered by who asks; the server returns `activity` and `agents` for the cron of
    the app.
  - `AgenticoRecords.query?` (optional, for a host with a database) and `queryRecords`; `AgentRun.activityId` and
    `reviewId`; `backend.activity`; the views `AgenticoActivityView`, `AgenticoReviewQueue`, `AgenticoOverview` (en, it,
    de); `agenticoLearningPromptsEn|It`.

## [0.40.4] - 2026-12-04

### Fixed
- `startOrchestrator(goal, opts)` while the main chat is already open no longer does nothing: the goal is sent there as
  the person's next message (once the turn that runs ends), and `opts.extraDestinations` and `opts.scopedSubagentId`
  become the chat's own (a destination with the same id replaces the chat's). Before, a page button that starts a chat
  (e.g. "Import HTML/JSX") only focused the open chat, and the result could not reach the page. The context exposes the
  request as `pendingFollowUp`.

## [0.40.3] - 2026-12-04

### Fixed
- What the person did with a card (a draft opened as a CR, discarded) reaches the model: with the next message of the
  chat, and in the chat so far given back to a model when a chat starts again (`harnessTranscript`). Before, the model
  went on taking an opened draft for a draft. `cardOutcomeNote(card, actionLabel?)` says it.

## [0.40.2] - 2026-12-04

### Added
- `AgentDefinition.replyText(text, params)`: a reply of the agent as the chat shows and keeps it (e.g. without the
  signature a model writes when the chat shows the name of who speaks). Applied as the text streams, at the end of the
  turn, to the history kept, and to the replies of the chat so far given back to a model (`harnessTranscript` takes it
  too), the saved ones included.

## [0.40.1] - 2026-12-04

### Fixed
- An agent with an executor of its own alongside the AI catalog (`executor.alongside`) is offered the models of the
  harness too (the runner of the namespace), and its turns on one of them go to the harness. Before, an agent whose
  catalog providers were only on the runner had no model and could not send.

## [0.40.0] - 2026-12-03

### Added
- CR-035, step 4: a subagent of the browser is its card plus the part of the browser. `subagentSpec(manifest)` gives the
  card of a `SubagentManifest` (its Zod schemas in the subset of JSON Schema: what the subset cannot say is left out),
  `subagentFingerprint(manifest)` its `id@version#hash`; `SubagentManifest.version` (absent: `'1'`).
- `registerSubagents(manifests, options)`: what the app decides about each subagent, by its id — `indexPath`,
  `destinationIds`, `autoApplyDestinationIds` (`SubagentAppOptions`); `subagentAppOptions(manifest)` reads them.

### Deprecated
- `indexPath`, `destinationIds` and `autoApplyDestinationIds` in a `SubagentManifest`: still read for a minor (now
  optional), with one warning per subagent. Give them to `registerSubagents` instead.

## [0.39.0] - 2026-12-03

### Added
- CR-035, steps 1 and 2: the card of an agent and one contract to run it on the server.
  - `AgentSpec`: id, label, version, commands with their input and output schemas (a subset of JSON Schema,
    `AgentSchema`: `checkAgentSchema`, `agentSchemaError`, `toAgentSchema` from Zod), tools, memory, defaults (model,
    effort, threshold, fallback model, retries), triggers, pages. Its fingerprint `id@version#hash` (`agentFingerprint`);
    the same version with another content is taken and logged.
  - `AgentRunRequest` → `AgentRun` (`ok`, `below-threshold`, `needs-approval`, `error` with why), with usage, attempts and
    fingerprint. `createAgentRunner` runs a declarative agent (its instruction, the input bounded to its schema, the
    answer in an envelope with confidence and reason, retries, a fallback model under the threshold, trial and dry run)
    or an agent written in code; hooks of the app (`settings`, `sections`, `onAttempt`, `earlierRun`, `writeRule`); the
    outcome kept for its `runId` (`agentico_runs`) and given back the second time.
  - The registry on the server: agents written in code (option `agents` of `createAgenticoServer`) and agents made from
    data registered for the app, an organization or a project (`agentico_agents`), the most specific seen.
  - Routes `GET agents`, `GET agents/:id` (instructions only for admins), `POST agents/:id/:command` (the context from
    the session; only the app says a run comes from a trigger; the model chosen by admins), `PUT|DELETE agents/:id`.
  - Tools of the server with their effect (`AgentServerTool`, `createToolGate`): an agent calls only those of its card;
    a write launched by a trigger with the rule `queue` is not done and comes back in `writes` (`needs-approval`).

## [0.38.1] - 2026-12-03

### Fixed
- While a runner updates, the card no longer says "The runner does not answer: http-502": it restarts, and its proxy
  answers 502 for a few seconds. Once the update is over, a runner that does not answer is said again.

## [0.38.0] - 2026-12-03

### Added
- CR-034, step 5: runners on Coolify (runner 2.6). The card of a runner that does not update itself can be linked to its
  resource of Coolify (address, UUID of the resource, a token of the API of Coolify — checked there, kept as a secret of
  the server, never sent back); then "Update to x.y.z" sets the version in Coolify and deploys the resource again, and the
  card follows it until the runner answers with the new version (15 minutes, then it says to look at the deployment in
  Coolify). Routes `PUT|DELETE runners/:id/coolify`; `AgenticoBackend.runnerUpdates.linkCoolify`, `unlinkCoolify`.

## [0.37.0] - 2026-12-03

### Added
- CR-034, step 4: the update of a runner from the panel (runner 2.5). The card of the runner shows its version and,
  when npm has a newer one and the runner can update itself, "Update to x.y.z" (an admin of the runners); then how it
  goes (it restarts, its chats start again by themselves) and how it went (done, or failed with why: the previous version
  back). A runner it cannot update (Coolify, by hand) says the new version is out. Routes `GET runners/latest`,
  `POST|GET runners/:id/update`; `AgenticoBackend.runnerUpdates`; fleet `selfUpdate`, `selfUpdateState`.
- "Saved" next to the default of a subscription once it is saved (the fields save as they change).

### Changed
- "Remove" of a runner is "Disconnect", and says what it does: it leaves the workspace, its platform key is revoked, the
  runner and its data stay on its server.

## [0.36.0] - 2026-12-03

### Changed
- CR-034, step 3: the defaults of the subscriptions (CR-030) are kept on the runner (2.4), so that every app of the
  organization reads the same. `runner-defaults` reads and writes them there (`reasoning` of Agentico = `effort` of the
  runner); the first time a runner has none, those set before in the record of the namespace go there; the record stays
  as the copy for a runner before 2.4, or when there is none. Dependency `@llmnative/runner` ^2.4.0.

## [0.35.0] - 2026-12-03

### Added
- CR-034, step 2: the context and the system prompt of a launch (runner 2.3).
  - The server says the context of every message of a chat and every answer it forwards to the runner: the app, the
    organization, the project, its memory (from the identity, never from the browser; of the client only `runId` and
    `agent`).
  - `AgentDefinition.buildSystemPrompt` (the instructions that stay the same) and `buildFirstMessage` (the first message
    without them): on a harness that takes a system prompt they go there on every turn (`AgenticoHarnessTurn.system`,
    sent by the runner harness). The orchestrator puts who it is and how it answers there; the page, the request and
    the tools stay in the message. The AI catalog keeps the message as it is (it takes no system prompt yet).
- The name of the account that paid also for an account of the organization: the server lists the names of the
  accounts of the namespace to its people (`GET runner-account-names`: provider, id, name), the runner harness reads
  them next to those of the person (`AgenticoBackend.runnerAccountNames`).

### Changed
- Dependency `@llmnative/runner` ^2.3.0.

## [0.34.0] - 2026-12-03

### Added
- CR-034, step 1: the outcome of a turn (`AgentRunOutcome`: status, tokens with the cache apart, who paid, model). An
  executor and a harness may return it with the reply (`outcome`); the runner harness reads it from the runner (2.2)
  and names the provider and the account (the runner says only the id of the account, the name is read from its list
  of accounts). The turn keeps it (`AgentActivityEntry.outcome`, saved with the chat) and the chat shows it under the
  reply: "Claude Code · Max · 12k in · 310 out (11k from the cache)"; without the name of the account, its kind.

### Changed
- Dependency `@llmnative/runner` ^2.2.0.

## [0.33.1] - 2026-12-03

### Added
- The line that ends a step of the session is a link to the entity the step saved: a destination may return `href`
  (where the entity opens in the host app) next to `id`, and `<AgenticoProvider navigate>` opens it with the router of
  the host, without a reload (absent: a plain link). Event entries keep it (`AgentActivityEntry.href`).

## [0.33.0] - 2026-12-03

### Added
- CR-033: one session that follows the page.
  - Each message carries where the person is now (page rule, live anchors, what the routing offers there) in a block
    at the head of the message, and the tools of that page (`useAgent.sendMessage(text, { params })`,
    `AgenticoTask.turnParams`). A page change is a line of the chat (activity entry `kind: 'event'`, `useAgent.note`).
  - Tools on two levels: the page offers its own; `load_tools` loads the others on an explicit request of the
    person, for the rest of the session, shown as chips above the composer that can be taken away
    (`createLoadedToolsStore`, `AgentDefinition.reloadTools`: on the AI catalog the tools are read again before the
    next call of the model, on a harness the turn goes on once more with them).
  - The runner harness sends the tools of each message (runner 2.1).
  - Sessions with the orchestrator are saved in the history (`ORCHESTRATOR_CHAT_ID`, `session-<uuid>`), titled, and
    reopened with their chat; "New chat" closes the session.
  - A subagent is a step of the session: its report and destinations in the step; the step ends when a destination
    the person clicks writes an entity, or with "Back to the chat"; its messages join the session, the model hears
    how it went with the next message (`useAgent.absorb`), the chat of the entity is still saved. The step runs on
    the model of the session.

### Changed
- Dependency `@llmnative/runner` ^2.1.0.

## [0.32.3] - 2026-12-02

The release of 0.32.2, which was never published (its tests did not pass the type check).

## [0.32.2] - 2026-12-02 (not published)

### Fixed

- A chat reopened from the history shows its result again: read from its last reply that holds one, with the report and the destinations under it, as when it ended.
- The destinations a result was applied to are kept with the chat (`EntityChatSnapshot.applied`): reopened, they show as done, and a second click does not write the entity again.

## [0.32.1] - 2026-12-02

### Fixed
- The model picked last is remembered for the next chat and after a reload, a model of the runner too: the catalog
  threw away a model it did not know (one of the harness) and cleared what was remembered, and a model of the runner
  picked in a chat was never remembered. A new chat starts on it while it is offered; else on the default of the
  settings. Tests clear the storage of the browser after each one.

## [0.32.0] - 2026-12-02

### Added
- CR-032 (#32): `AgenticoBackendOptions.id` (and `AgenticoBackend.id`): the models of the runner read last are shown at
  once next time, then read again (`cachedHarnessModels`). `HarnessChatGone`.

### Fixed
- A chat the runner no longer has (closed to make room, runner 2.0.1, or after a restart) starts again with the chat so
  far: the person sees only the answer.
- The model picked stays picked when a chat starts (the picker went back to the first model of the catalog; the
  question went to the model picked anyway).
- The models of the runner are read again when the settings close (a subscription connected or taken away) and when
  the person comes back to the tab: no reload needed.

## [0.31.0] - 2026-12-02

### Added
- CR-031 (#31): three levels, the app, the organization and its projects. Identity `{ user, role, app, organization?,
  project? }` (`AgenticoAppIdentity`; the shape before, `{ project, tenant? }`, is still read as app and organization).
  `projects?(identity)`: the projects of the organization, as the app knows them; `/me` and `/projects` give them, with
  the app, the organization, the project and the memory of the person.
- `naming: 'organization'`: the records of the server and the tenant on the runner are of the organization, the memory
  of a project is `<organization>:<project>` (`memoryNamespace`, `projectKey`, `organizationId`, `inOrganization`,
  `scopeOf`). The default, `legacy`, keeps the names before (`<app>[-<tenant>]`) until a host migrates.
- `migrateAgenticoNamespaces`: the data of a host to the names of the organization, a dry run unless `apply` (records,
  secrets, owners of runners and memories, chats going, a copy of each memory under its new name);
  `memories.documentIds`, `copyNamespace`, `removeMoved` (the old container goes only when the copy is whole).
- With the names of the organization the runner is paired for the app (runner 2.0); an organization another app made
  answers 409 `needs-grant`. Requests to the runner carry the app and the project (`x-runner-app`,
  `x-runner-project`), a label of its log.

### Changed
- The settings tab of the tools is called "Tools" in Italian too.
- Dependency `@llmnative/runner` ^2.0.0. `RunnerConnection.pair` and `requestPairing` take a scope (a string is the
  project, as before).

## [0.30.0] - 2026-11-28

### Added
- The keys of Cloud renamed: `renameAccount` of the connections (`PATCH …/accounts/<id>` `{ label }`).
- The namespaces a memory keeps (`GET /memories/<id>/namespaces`, from `GET /ns` of supermemory), with their
  documents and memories, listed in its modal; `backend.memories.namespaces(id)`.
- A memory changes address: the new one checked with the key kept (or the new one).

### Changed
- The name of a runner and of a memory comes from its address (`nameOfHost`: the main label of its domain; the IP of
  an address of sslip.io / nip.io), with no field to type; the modal of a runner has no Rename any more.
- The modal of a memory: MCP server (optional), address of the API, key in that order; a key kept shows as saved.
- Projects: a card per namespace with its runner and its memory.

## [0.29.0] - 2026-11-28

### Changed
- The connections as boxes everywhere (CR-157 of @llmnative/react 3.22.0): Cloud says on each box how many keys a
  provider has and lists them in its modal; the subscriptions of the runner (`RunnerAccounts` of @llmnative/runner 1.5.0)
  are a box per provider with its count, each opening its modal with its accounts in order. "My subscriptions" dims
  behind the modal of a subscription. Peer `@llmnative/react` `^3.22.0`, `@llmnative/runner` `^1.5.0`.

## [0.28.3] - 2026-11-28

### Fixed
- *Chats of Agentico* under a subscription of the runner said "not found": the models are asked to the runner as its
  people see them (`runner()`), not with the namespace alone, which the runner does not answer.
- *Rename* of a runner is the addon at the end of its field.

## [0.28.2] - 2026-11-27

### Added
- The modal of a runner renames it: the field *Name* with *Rename* (the server already accepted `name`); the title follows.

## [0.28.1] - 2026-11-27

### Fixed
- The settings modal is wider (`xl`): its seven tabs stay on one line.

## [0.28.0] - 2026-11-27

### Added
- The subscriptions on the runner (CR-030): in the runner of the namespace, `RunnerAccounts` of @llmnative/runner 1.4.0
  (one section per subscription, Claude Code and OpenCode Go, several accounts in order, their state and name) and,
  under each subscription, the model the chats start with on it and how much it reasons. `GET/PUT runner-defaults` on
  the server (read by the people of the namespace, set by its admin), `backend.runnerDefaults`. A chat starts on the
  default model of the first subscription that has one it runs (none: on the catalog), with its reasoning as the
  effort of Claude Code or the variant of opencode. `AgenticoHarness.defaultModel`.

### Changed
- The modals of the settings (Cloud, a runner, Add a runner, My runner, a memory) open on the right, over the
  settings, which dim behind them; the modal of a runner dims behind the name of an account.
- Dependency `@llmnative/runner` ^1.4.0.

## [0.27.1] - 2026-11-27

### Fixed
- The harness of the runner of the namespace read `/v1/models` without end when the host gave its own strings of
  Agentico: `useAgenticoI18n` built a new object at every render, the harness was made again and read the models again.
  The strings are now the same object while the host's are, and the harness follows the backend only.

## [0.27.0] - 2026-11-27

### Added
- Models of the host in the settings (CR-029): `settings.models` (`{ value, label, group? }`), the models of a host that
  keeps the AI providers on its server. The modal lists them for the default model instead of the AI catalog of the
  browser; the host reads `defaultModel` from its store and uses it on its server.

## [0.26.0] - 2026-11-26

### Added
- Runners owned by namespaces (CR-028): `owners` on a runner. Where the host lets its admins (`tenantOwned.runners`), the
  admin of a namespace connects (code, request, install), updates and removes the runners of its namespace and puts its
  namespace on one of them; the platform all of them; the default of the project only among the runners of the project.
  A namespace works only on runners of the project or its own, never on another's. A shared runner is left by one
  owner and kept for the others. The settings show an admin its runners and Add a runner.
- `tenantOwned: { runners?, memories? }`: whether the admins of a namespace administer runners and memories of their own
  (Playbook). `GET me` says what the person administers (`administers`).

### Changed
- Without `tenantOwned`, runners and memories are the platform's again (as up to 0.24): in 0.25.0 every admin could add
  memories; a host that wants it passes `tenantOwned.memories`.

## [0.25.0] - 2026-11-26

### Added
- Memories owned by namespaces (CR-027): `owners` on a memory. The admin of a namespace sees, adds, edits and assigns to
  its own namespace only the memories it owns; the platform all of them; a memory with several owners is shared (one
  owner leaving keeps it for the others). The tab Memory is for admins too; in Projects an admin chooses the memory of
  its own namespace. `createMemories` gains `share`, `unshare`, `put` and `keyOf` for a host that takes over its
  memories (the studio of Playbook).
- `GET me` says `hasRunner`: the box Runner of a person only when its namespace has a runner to work on.

## [0.24.1] - 2026-11-26

### Changed
- With `settings.backend` and `settings.connections` together, the box Cloud is on the connections of the host (its
  own store and the providers it allows): for a host that keeps its AI keys itself (the CMS), with its runners,
  memories and projects on the server of Agentico.

## [0.24.0] - 2026-11-26

### Added
- `@llmnative/agentico/server` (CR-025): the server of Agentico, pure Node, one `handle(Request)`. The host gives
  `identity` (person, role `platform` | `admin` | `member`, project, tenant), `records` and `secrets`; references in
  memory and in JSON files 0600. Namespace `<project>[-<tenant>]`. Cloud connections of the framework (the server side
  of `AIConnectionStore`, keys checked with the provider before they are kept, the proxy of the framework on
  `ai/proxy`, `ai/complete`); runners of the project (connected by asking the runner with the project or with a code,
  installed over SSH with their log, default and draining, a namespace put on one with a key of its own, the requests
  of a person forwarded as them, chats kept on their runner); memories (supermemory: checked, searched and written in
  `/ns/<namespace>`); projects (namespace → runner, memory).
- `createAgenticoBackend` (CR-025): the browser side — `AIConnectionStore`, the `RunnerFleet` of `@llmnative/runner/ui`,
  clients of the runner of the namespace, memories, projects.
- Settings on the server of Agentico (CR-026): `settings.backend` adds the tabs Connections (boxes that open a modal:
  Cloud, one per runner, Add a runner; a member's own subscriptions), Memory and Projects. The runner of the namespace
  becomes the harness when the host gives none.

### Changed
- The providers of the AI catalog in the settings are switches, no longer checkboxes.
- With `settings.backend`, the box Cloud takes the place of the tab Connectors.
- New dependency `@llmnative/runner` ^1.2.0 (client, UI and setup of the runner).

## [0.23.0] - 2026-11-26

### Added
- The harness of the host (CR-024): `<AgenticoProvider harness>` with `AgenticoHarness { models(), turn(), close?() }` —
  models that run their own loop of tools (e.g. Claude Code with the person's subscription on a runner of the host).
  They are offered next to the AI catalog for every agent without an executor of its own, the orchestrator included,
  and in the composer that starts a chat. Agentico composes the executor (`createHarnessExecutor`) from the agent:
  `buildPrompt` then `buildFollowUpPrompt` (micro-prompts applied), `getTools` as JSON Schema, `parseResponse`. A
  harness started in the middle of a chat, or taken back to a message (CR-016), gets the chat so far
  (`harnessTranscript`); files go to it (CR-017).
- `runHostTool(tools, name, input, turn, labels)`: a tool of the app called by a harness or any remote model,
  validated, approved by the person when it needs it (CR-008), shown as a step, its card added (CR-014). It never
  throws: errors are answers with `isError`.
- Tabs of the host in the settings modal: `settings.tabs` (`AgenticoSettingsTab { id, label, render }`), after
  Agentico's own (e.g. "My subscriptions").

## [0.22.1] - 2026-11-25

### Changed
- Routing settings (CR-023): "Try a path" is a button in the toolbar of Subagents, Tools and Pages. It opens a field
  prefilled with the current path and shows only the boxes that match it, with how many do. On Pages it shows every
  matching rule: the first is marked "Applies", with its context filled from the path, and the others "Overridden by #n".
  The field is no longer always open, the introductions are one line, and the summary box "On this page" is gone.
- The switch "Active" of a page rule is in the head of its editor, next to the title. The Flags field is no longer in the
  form; flags written in code are kept.

## [0.22.0] - 2026-11-25

### Added
- Routing (CR-023): `<AgenticoProvider route={{ path, defaults, store?, readOnly? }}>`, with `defaults: AgenticoRouting`:
  - `subagents[id].paths`: regular expressions on the path where the subagent is offered (absent = everywhere, `[]` =
    only when a chat is scoped to it); `subagents[id].tools`: the data-collection tools it uses (absent = its
    `crossAgentToolIds`);
  - `tools[name].everywhere`: a tool used by every subagent;
  - `pages`: the context for the model per path, an ordered list (the first matching rule wins, `{name}`/`{1}`/`{path}`
    from the pattern), placed before the context of the page.
  On a path the orchestrator offers the subagents whose paths match and the tools they use; no `route` = everything,
  as before. `useAgentico().route` (`resolveAgenticoRoute`), `useAgentico().routing`, `mergeAgenticoRouting`,
  `diffAgenticoRouting`, `validateAgenticoRouting`, `matchAgenticoPage`; changes kept by the host
  (`AgenticoRoutingStore`: `load`, `save` of what differs from the defaults).
- Settings › **Subagents**, **Tools**, **Pages** (CR-023): a box per subagent (where it is offered, what it does, the
  tools it uses) and per tool (the subagents that use it, or all); a click opens an editor on top of the settings.
  Pages: the context per path, tried on a path, edited, reordered, restored.

### Changed
- The settings modal is in tabs: Chats, Subagents, Tools, Pages, Connectors.

## [0.21.0] - 2026-11-15

### Added
- Settings of Agentico in one schema, with a modal (CR-022): the model the chats start with, the reasoning on the AI
  catalog, the providers the chats may use, the titles written by the model, the events of the other agents. The host
  decides in code which ones are shown, fixed or hidden (`<AgenticoProvider settings={{ store, fixed, hidden }}>`);
  the values go to its store (default: this browser). The modal holds the connectors of the AI providers
  (`connections`: `AIConnections` of `@llmnative/react` 3.2). `useAgenticoSettings`, `AgenticoSettingsModal`.

### Changed
- Peer `@llmnative/react` ^3.2.0 (was ^1.34 || ^2). The framework imports `firebase` and `@supabase/supabase-js`:
  the host installs them.

## [0.20.2] - 2026-11-13

### Fixed
- Answers no turn waits for any more (an approval the executor stopped waiting for, or questions of an agent alongside
  the AI catalog) no longer fail with "No active session": they go to the agent as a message of the person, and the
  questions show them as answered.

## [0.20.1] - 2026-11-13

### Changed
- Who speaks (CR-018): in a chat that shows who speaks, Edit and Retry of a message of the person are next to their
  name, as the steps of an agent next to its name, no longer under their picture.

## [0.20.0] - 2026-11-12

### Added
- Act on an event from the chat (CR-021, GH issue #21):
  - `ThreadEvent.actions`: buttons on the card of an event, run by `ThreadEventsSource.onAction(event, actionId, chat)`.
  - `ThreadEvent.open`: its body shown at once (e.g. the questions an agent waits on).
  - `chat.compose(text)` puts a text in the field of the chat open in the panel; `chat.send(text)` sends it as a message
    of the person (composed instead while a turn runs). `useAgentico().compose(text)` and `draft` for the host.
  - `ThreadEventAction`, `ThreadEventChat`.

## [0.19.1] - 2026-11-12

### Fixed
- What a card of a saved chat came to (an action of the host ran: a CR opened) is saved with the chat at once, not with
  the next turn (CR-014): a chat reopened before another turn showed the card as never clicked, and a second click ran
  the action again (a second CR).

## [0.19.0] - 2026-11-12

### Added
- Images in sight and events going on (CR-020, GH issue #20):
  - The images pasted or attached to a message of the person stay in sight after it is sent: small previews (JPEG,
    at most 480 px a side, the first 4) kept with the chat as `attachmentPreviews`, a click opens one larger. Other
    files stay as their names. `imagePreviews(files)`.
  - `ThreadEvent.running`: an event still going on (an agent at work on it) has a spinner in place of its icon.
  - i18n `eventRunning` (en, it, de).

## [0.18.0] - 2026-11-12

### Added
- What happened around a chat (CR-019, GH issue #19):
  - `<AgenticoProvider threadEvents>`: a `ThreadEventsSource` (`load(thread, from, to)`, `subscribe`) gives the events of
    the host for a chat with a `thread` (the work of other agents on a project…).
  - The panel shows them among the turns, by time, as compact cards: who did it in the column on the left, what
    happened next to their name, its time; opened, what it said; a link to where it is kept. In the open session from
    the last message of the session before it, in each earlier session up to its last message.
  - A filter in the header ("Conversation only"), kept in this browser. The model never reads the events.
  - Every entry of a chat keeps when it was born (`at`), saved with the chat; entries saved before have none.
  - `ThreadEvent`, `ThreadEventsSource`, `placeEvents`; i18n `eventMore`, `eventLess`, `eventOpen`, `showEvents`,
    `hideEvents` (en, it, de).

## [0.17.2] - 2026-11-12

### Changed
- Who speaks (CR-018), laid out as the chats with several people do (one column on the left for everyone):
  - A turn of the agent: its picture in the column; next to it its name and, closed, a summary of the reasoning and
    steps it did before it wrote ("Reasoned for 4 s · 1 step"), opened with a click; under them what it wrote,
    the whole width. Steps after the text stay where they are.
  - A message of a person: their picture in the column, Edit and Retry under it; the name above the message,
    which takes the whole width. Without a `speaker` or an `author`, the panel is as before (bubble on the right).
  - i18n `reasoningNow`, `reasonedFor`, `reasoned`, `processDetails` (en, it, de).

## [0.17.1] - 2026-11-12

### Changed
- Who speaks (CR-018): the picture of the person is on the left of their message. In a chat that shows who speaks
  (a `speaker`, or a message with an `author`), a message saved without an author shows a person icon, so every
  message of a person has one. `AgentActivityLog showAuthors` forces it on or off.

## [0.17.0] - 2026-11-12

### Added
- Sessions of one chat and who speaks (CR-018, GH issue #18):
  - `SubagentManifest.thread(params)`: the saved chats of the scope with the same key are sessions of one chat.
    Above the open one the panel shows the earlier ones, read-only, one more each time the person scrolls to the
    top (or presses "Earlier session"), each opened by a separator with its title, its start and "Continue this
    session"; "This session" above the open one. The model reads only the open session.
  - `SubagentManifest.speaker(params)`: each turn of the agent starts with its picture and name.
  - `<AgenticoProvider person>`: the messages of the person carry `author` (name, picture), kept with the chat and
    shown next to the bubble in every browser. Without a picture, an `Identicon` of the name.
  - `chatThreadOf`, `earlierSessions`, `ChatAuthor`; i18n `earlierSession`, `thisSession`, `continueSession`,
    `sessionOf` (en, it, de).

## [0.16.1] - 2026-11-12

### Changed
- Peer dependency `@llmnative/react` `^1.34.0 || ^2.0.0`: 2.0 changes only the Form's action mode (`onSubmit`
  instead of `requireChanges`), which Agentico does not use.

## [0.16.0] - 2026-11-11

### Added
- Attachments for an executor (CR-017, GH issue #17): `executor.attachments: true` makes the composer offer files on
  its models too (chosen, dropped, pasted with Ctrl+V from @llmnative/react 1.48); they reach the turn of the
  message as `attachments` (`AIAttachment[]`: name, type, base64), their names on the message.
  `useAgent().executorAttachments`. Retry from here and Edit send the text again, not the files.

## [0.15.3] - 2026-11-11

### Changed
- The actions on a message of the person (CR-016): Edit only, shown on hover of the message, on every message the
  chat can go back to; Retry only on a message whose answer was cut (stopped, failed), always shown. The Retry of
  the error bar sends the last message again from where it was (when the chat can go back to it) instead of a new
  message "Retry.".

## [0.15.2] - 2026-11-11

### Fixed
- Retry from here and Edit on the last message of the person when the chat was saved while its turn ran and the
  turn was left (the page reloaded, the turn stopped): it was never recorded in the history, nor anything after
  it, so the chat goes back to the end of the history (CR-016).

## [0.15.1] - 2026-11-11

### Fixed
- Retry from here and Edit on the messages sent before 0.15.0 and on the opening one (CR-016): their place is the
  turn of the person in the history with the same text (the same occurrence); `useAgent().rewindable(entryId)`.
  The actions stay visible, faint, beside each message (clear on hover), so they are found.

## [0.15.0] - 2026-11-11

### Added
- Retry from here and Edit on a message of the person (CR-016, GH issue #16): beside each of their messages, on
  hover. Retry sends it again from there; Edit puts its text back in the composer, and once sent the chat goes back
  to it with the new text. What came after leaves the chat and the history of the model; when steps were done after
  it, a confirmation says they stay done. `useAgent().rewind(entryId, text?)`, `canRewind`; each message of the
  person keeps `historyAt`. An executor that starts again from the chat says so with `executor.canRewind` and gets
  `rewound: { activity }` on the next turn; without it, an agent with an executor offers no going back.

## [0.14.0] - 2026-11-06

### Added
- Continue without AI only for an agent that has a result without a model (CR-015, GH issue #15):
  `AgentDefinition.offersFallback` (default true); false = when the model fails only Retry is offered (a chat has
  nothing to give without a model). `useAgent().offersFallback`.

## [0.13.3] - 2026-11-06

### Fixed
- A chat saved while a turn ran (the page reloaded, the server went away) shows that turn as stopped when it is reopened, its running steps stopped and its streaming text done, instead of a turn still at work (`settleActivity`).

## [0.13.2] - 2026-11-06

### Fixed
- The actions of a card on one row: View and the secondary actions with an icon as icons (their name on hover and for screen readers), the primary one with its label on the right; what came of an action on a line under them.

## [0.13.1] - 2026-11-06

### Fixed
- While a turn of a remote executor runs, the spinner stays under what arrived (reasoning, steps, text), with the time it has been at it from 10 s on: a long reasoning or a slow tool is no longer mistaken for a turn that stopped.

## [0.13.0] - 2026-11-06

### Added
- Cards in the messages of a chat (CR-014, GH issue #14): a message part `card` (`AgentCardPart`: title, badge,
  body in Markdown, `details` opened with View in a side modal, the actions of the host, `data` of the host, its
  `outcome` once an action ran), saved with the chat. `AgentTool.card(input, output)` shows one after the tool ran;
  `AgentExecutorTurn.onCard(card)` for a remote executor; `AgentDefinition.onCardAction(params, card, actionId)`
  runs an action, its outcome goes into the card and its buttons are then off (also on a chat reopened);
  `useAgent().cardAction(entryId, partId, actionId)`. Rendered with Card, Badge, ChatMarkdown, LoadingButton and
  Modal of the framework; i18n `cardView`, `cardClose`.

## [0.12.0] - 2026-11-06

### Added
- Saved chats kept by the host too (CR-013, GH issue #13): `configureEntityChatStore({ storageKey, backend })` with
  an `EntityChatBackend` (`load(scopeId)`, `save(snapshot)`, `remove(...)`). The browser keeps its copy (reads stay
  synchronous); every save, rename and removal also goes to the backend in the background. `syncEntityChats(scopeId)`
  (run by `AgenticoProvider` when its scope changes) takes a newer copy from the backend, drops a chat gone from
  it, and sends the chats of the browser never sent (those from before the backend); a removal the backend refuses
  comes back with the next sync. `snapshot.changedAt` (the later copy wins), `hasEntityChatBackend()`.

## [0.11.0] - 2026-11-06

### Added
- How much the model reasons on the turns of a chat on the AI catalog (CR-012, GH issue #12):
  `executor.catalogReasoning(params, provider)` gives the level (`low`, `medium`, `high`, `max`); every request
  of the turn (its rounds and the closing one) carries it as `reasoning`, which `@llmnative/react` 1.46 (CR-122)
  sends in the format of each provider. An older framework ignores it.

## [0.10.3] - 2026-11-06

### Fixed
- A chat of a subagent with `chatEntityId` is saved when the person writes (the start of a turn) as well as when the reply ends: it is in the history and in the lists of the host while a long reply is being written, not only after it.

## [0.10.2] - 2026-11-06

### Fixed
- The message the Retry button sends is marked (`AgentActivityEntry.retry`, `sendMessage(text, { retry: true })`) and is never the title of a chat nor a message of the person (`chatHasPersonMessage`); in chats saved before, its text in en/it/de is recognized. The model writing a title leaves it out.

## [0.10.1] - 2026-11-06

### Fixed
- A chat reopened from the history is no longer saved again by the reopening: its last message stays when it was.
- `chatTitle`: without a title written (no model the chat may use), the first message of the person, before the title of its params.
- History: each chat shows its title only (which agent: its icon and the tooltip), and the chat open in the panel stands out.

## [0.10.0] - 2026-11-06

### Added
- Titles of the saved chats (CR-011, GH issue #11): with `SubagentManifest.autoTitle`, a chat with a message of
  the person and no title of its own gets one from the model after a turn, read from the whole chat (3-6 words
  in its language, prompt `chatTitle` en/it), with a model of the AI catalog the chat may run on (the one
  picked, else the first allowed by `executor.catalogProviders`; none: the title stays). Once per scope and
  session the chats saved before get one the same way, and a conversational one where the person never wrote
  is removed; such a chat is no longer saved at all.
- `EntityChatSnapshot.name` and `namedBy` (`'model' | 'person'`), kept across saves; `chatTitle(snapshot)`,
  `chatHasPersonMessage(snapshot)`, `renameEntityChat(scopeId, subagentId, entityId, title, by?)` (a title of
  the person is never replaced by the model's; empty: back to the automatic one) and
  `onEntityChatsChange(listener)`. The history shows `chatTitle` and has a Rename action.

## [0.9.0] - 2026-11-06

### Added
- The start of a saved chat (CR-010, GH issue #10): `EntityChatSnapshot.startedAt`, set at its first save and
  kept by every later one, read with `chatStartedAt(snapshot)` (a chat saved before: its `savedAt`).
  `listEntityChats` lists the last started first, and the history shows the time since the start, its start
  and its last message in the tooltip: reopening an old chat no longer moves it to now.
- The AI catalog limited per chat (CR-010): `executor.catalogProviders(params)` gives the providers of the
  catalog the chat may run on (absent: all). `useAgent().modelsByProvider` lists only their models, and a
  model of another provider is never used: the first model of the executor is picked instead (when the
  executor names no default), else the first allowed model of the catalog.

## [0.8.0] - 2026-11-06

### Added
- An executor alongside the AI catalog (CR-009, GH issue #9): with `executor.alongside: true` a subagent stays
  an agent of the AI catalog (its prompts, its tools, its approvals) and its executor answers only the turns
  whose model is one of `executor.models` (`first` on its first turn of the chat). The composer offers the
  models of the executor and those of the catalog together; `executor.catalogGroup(provider, label)` gives the
  group and badge the catalog models are listed under, and an executor model may carry `groupBadge` (shown on
  the right of its group header with `@llmnative/react` 1.45.0, CR-121). Attachments only on catalog models.
  `useAgent` exposes `alongside` and `catalogGroup`. Without `alongside` nothing changes.

## [0.7.0] - 2026-11-05

### Added
- Approval of the person for a tool (CR-008, GH issue #8): `AgentTool.needsApproval?: boolean |
  ((input) => boolean)` and `describeApproval?(input)`. Before a tool that needs it runs, the turn stops
  on a question of its own message (`approval-<call id>`, part `approval`), docked at the bottom of the
  chat like the other questions: "Approve? <action>" with Approve / Reject and a free-text reason; the
  calls of one round are asked one at a time, before any of them runs. Approved, the tool runs;
  rejected, it does not and the model reads `toolRejected` of the prompt pack (with the reason). A stop
  while waiting ends the turn. The answer stays in the chat. i18n: `approvalHeader`, `approve`,
  `reject`, `approveQuestion`.

## [0.6.0] - 2026-11-04

### Added
- Conversational subagents (CR-007, GH issue #7): `AgentDefinition.conversational?: boolean`. Each
  text reply of the model is a text part of its turn (`parts`, rendered with `ChatMarkdown` like the
  reply of a remote agent) instead of a detail under "Response received", and `SubagentRunner` keeps no
  result for it: no preview and no destinations ("Save result to… / Export as JSON") under the chat, on
  the first turn, on follow-ups and on Retry. `parseResponse` still runs (what `run`/`sendMessage`
  resolve to). For an agent that talks and uses tools with nothing to apply at the end. Agents without
  the flag are unchanged.

## [0.5.0] - 2026-10-27

### Added
- Slash commands of a subagent (CR-006, GH issue #6): `SubagentControls.commands?: EditorCommand[]`
  (the type of `@llmnative/react`), returned by the hook of `registerSubagentControls` next to
  `actions` and `content`, with the same rule (identity kept with `useMemo`), and given to the
  `Chatbot` of the task's composer (`commands`). Typing `/` opens the menu; a command without
  `handler` inserts `/name `; the message reaches the executor's turn as plain `text` (e.g.
  `"/to-spec checkout"`), with no meaning given by Agentico. No commands while docked questions
  (CR-005) take the place of the composer. `AgenticoTask.composerCommands`.

## [0.4.0] - 2026-10-27

### Added
- Resizable panel (CR-005, GH issue #5): the Agentico column is resized by dragging its inner edge
  (the one facing the page). The edge is a focusable `role="separator"` (`aria-orientation="vertical"`,
  `aria-valuenow/min/max`): arrow keys by 16 px (Shift: 64), Home/End to the minimum/maximum, double
  click back to the default. A thin primary line shows on hover, focus and drag (theme tokens only).
  The width is kept per browser in `localStorage` (`agentico:panel-width`, exported as
  `AGENTICO_WIDTH_STORAGE_KEY`).
- `<Agentico>` props `defaultWidth` (default `AGENTICO_WIDTH`, 420), `minWidth` (default
  `AGENTICO_MIN_WIDTH`, 320), `maxWidth` (px or `'<n>vw'`, default `AGENTICO_MAX_WIDTH`, `'60vw'`),
  `onWidthChange(width)`. Types `AgenticoProps`, `AgenticoPanelSize`.
- Docked questions (CR-005): unanswered questions of the latest message of the agent are shown at the
  bottom of the panel in place of the composer (as tall as needed up to the chat area, then scrolling
  inside, focused for the number keys), with a Stop button while the turn runs. Meanwhile the message
  of the person is not pinned at the top. Answered, or the turn stopped, they go back into the thread,
  read-only, and the composer returns. Unanswered questions of a reloaded chat are docked and answerable.
- Strings `resizePanel`, `resizePanelHint`, `pendingQuestions`, `stop` (en/it/de).

## [0.3.0] - 2026-10-26

Needs `@llmnative/react` 1.34 (`ChatMarkdown`, `ChatReasoning`, `ChatQuestions`).

### Added
- Messages in parts (CR-004, GH issue #4), on the model of the Vercel AI SDK / AG-UI: the reply of a
  remote subagent is a list of parts (`AgentMessagePart`: `text`, `reasoning`, `tool`, `questions`)
  in `AgentActivityEntry.parts`, in the order they arrive; `detail` still holds the text.
- `AgentExecutorTurn.onText(text, { id?, done? })`: without an id it is the one reply of CR-003 (kept
  below the steps); with an id, a text part of its own. `onReasoning(text, { id?, done?, duration? })`:
  the reasoning of the model, its duration measured when the executor does not give it.
  `onQuestions(questions, { id? })`: questions in the format of the `question` tool of opencode / MCP
  elicitation; the promise resolves with the answers (`[{ id?, header?, values }]`) when they come
  while the turn runs.
- `AgentExecutorTurn.answers` (`{ id, answers }`): answers given after their turn (or after the chat
  was reloaded) start a new turn that carries them structured, with empty `text`.
  `useAgent().answerQuestions(entryId, partId, answers)`.
- Exported helpers and types: `upsertMessagePart`, `messagePartsText`, `formatQuestionAnswers`,
  `DEFAULT_TEXT_PART_ID`, `DEFAULT_REASONING_PART_ID`, `AgentQuestion`, `AgentQuestionAnswer`,
  `AgentQuestionsAnswers`, `AgentExecutorPartOptions`, the part types.
- Strings `oneStep`, `steps`, `stepsLabel` (en/it/de).

### Changed
- Agent text is rendered with `ChatMarkdown` of the framework (GFM: tables, lists, headings, code with
  copy; `streaming` while a part arrives), in place of the hand-written inline Markdown. The reasoning
  with `ChatReasoning`, consecutive steps as one collapsible group (`Tree`), questions with
  `ChatQuestions`, read-only once answered (they stay in the history answered).
- The steps of a remote turn are parts of its message instead of separate `tool` entries of the log.
- The message of the person stays pinned at the top only within its own turn: it no longer peeks out
  from under the bubble of a later turn, over the text.
- Saved chats (`EntityChatSnapshot`) keep the parts; chats saved before 0.3.0 (text only) still load
  and show their text as Markdown.

## [0.2.0] - 2026-10-24

Needs `@llmnative/react` 1.31 (Chatbot actions with `onClick`, `DropdownItem.actions`).

### Added
- Remote subagents (CR-003, GH issue #3): `AgentDefinition.executor` (`AgentExecutor`,
  `AgentExecutorTurn`, `AgentExecutorStep`). `useAgent` gives each turn to the host. The host
  receives the text of the person as typed and streams back the reply (`onText`) and the steps
  of the agent (`onStep`). The conversation is `remote: true`: no model picker, no attachments,
  no "continue without AI".
- `useAgentico().startSubagent(subagentId, params, { taskId?, openingMessage? })`: a page starts
  a subagent directly, without the orchestrator. `entityChatTaskId(subagentId, entityId)` keeps
  one task per entity.
- `SubagentManifest.chatEntityId(params)`: the chat is saved after every turn under that entity,
  so it is in the history and can be resumed.
- `SubagentManifest.onlyWhenAnchored`: the orchestrator offers the subagent only when the
  conversation is scoped to it.
- `AgentExecutor.models` and `defaultModel`: a remote subagent offers its own models in the
  composer, at any time; the turn receives the one picked (`AgentExecutorTurn.model`).
- `registerSubagentControls` (`UseSubagentControls`): a hook of the host per subagent that gives
  the actions of the prompt (`ChatbotAction` with `onClick`, e.g. "Finish and open the PR") and the
  content shown above the composer while the task is open.
- History: archive a chat on hover (`SubagentManifest.onArchive`, `confirmArchive`), the chat open
  in the panel marked, times as "2 h ago" (full date on hover).

### Fixed
- The panel follows a reply that grows in place (streamed text, Markdown laid out after it).

## [0.1.0] - 2026-10-05

### Added
- First release, extracted from the `llmnative-cms` `src/agentico` module (CR-001, GH issue #1):
  orchestrator panel (`Agentico`, `AgenticoToggle`, `AgenticoProvider`), subagent contract
  (`defineSubagent`, `registerSubagents`, `SubagentManifest`, `AgentDefinition`), result
  destinations, reports, saved entity chats, page and component context hooks, `useAgent`.
- `AgenticoScope` (`<AgenticoProvider scope>`) replaces the CMS tenant: destinations receive
  `scopeId`, saved chats are keyed by scope (`configureEntityChatStore` sets the storage key; chats
  saved with the old `tenantId` field are still read).
- `registerCrossAgentTools` and `SubagentManifest.withCollected`: the host provides the
  data-collection tools and the per-conversation `collected` scratchpad reaches the handoff.
- `configureAgenticoPrompts` with `agenticoPromptsEn` (default) and `agenticoPromptsIt`:
  model-facing text, extended by the host with its own intro and rules.
- `agenticoTranslations` (en/it/de): user-facing strings in the `agentico` namespace of the
  `@llmnative/react` i18n dictionary, with English fallback and host overrides.
