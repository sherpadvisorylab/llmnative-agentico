# Project status

> Snapshot verified against the real codebase.
> Last reviewed: 2026-12-06

## General state

| Area | Verified real state | Target / gap |
|------|---------------------|--------------|
| Package | `@llmnative/agentico` 0.64.0 (published on npm on 2026-12-11), entries `.` and `./server`. Peers: `@llmnative/react` ^3.24.0, `react`/`react-dom` ^19.2, `zod` ^3.24; dependencies `zod-to-json-schema`, `@llmnative/runner` ^2.7.0. | — |
| Host contract | Registration APIs (subagents, destinations, reports, cross-agent tools), prompt pack, chat store key, `<AgenticoProvider scope>`, `agentico` i18n namespace. No host-specific code in the package. | — |
| Hosts | `llmnative-cms` (migrated from its internal `src/agentico`), `llmnative-playbook` (planned). | Playbook integration. |
| UI | Composed with `@llmnative/react` components, except three hand-rolled controls inherited from the CMS. | CR-002. |
| Tests | 44 files / 245 tests (Vitest, happy-dom; the server in node), 2026-12-07. | — |

## Completed change requests

| CR | State | Evidence |
|----|-------|----------|
| CR-034 | Done | Runner agnostico: esito strutturato (chi ha pagato, token, credito), contesto del lancio e system prompt, default per tenant, aggiornamento dal pannello, Coolify. Released in 0.34.0–0.38.1. Issue #34 (closed; the `done` label is missing). |
| CR-033 | Done | Una sessione che segue la pagina: contesto e strumenti a ogni messaggio, `load_tools`, storico delle sessioni, sotto agenti come passi. Released in 0.33.0–0.33.1. Issue #33 (closed; the `done` label is missing). |
| CR-032 | Done | Harness del runner: `HarnessChatGone` (chat riaperta con la chat fin lì), modello scelto tenuto alla partenza di una chat, modelli riletti alla chiusura delle impostazioni e al ritorno sulla scheda, `AgenticoBackendOptions.id` con i modelli letti l'ultima volta subito visibili. 158 test. Released in 0.32.0. Issue #32. |
| CR-031 | Done | Three levels: identity app/organization/project, `projects` of the app, `naming` legacy (default) / organization, `scopeOf`, memory `<organization>:<project>`, runner paired `{ app }` (runner 2.0.0) with `needs-grant` and labels, `migrateAgenticoNamespaces` with the memory moved by copy. 32 files / 154 tests; Playbook 698/698, CMS 575/575, CRM 976/981 (baseline) against the local packages. Released in 0.31.0. Issue #31. |
| CR-030 | Done | The subscriptions on the runner: `RunnerAccounts` 1.4.0 in the runner of the namespace with, under each subscription, its default model and reasoning (`runner-defaults`, `backend.runnerDefaults`, `AgenticoHarness.defaultModel`); the modals of the settings on the right, stacked; PATCH forwarded. Verified in Playbook against the local builds. Released in 0.28.0. Issue #30. |
| CR-029 | Done | Models of the host in the settings (`settings.models`): the default model among the models of a host that keeps the AI providers on its server, kept by its store. Verified in the CRM against the local build (typecheck, 899 tests, build). Released in 0.27.0. Issue #29. |
| CR-028 | Done | Runners owned by namespaces (`owners`), a namespace only on runners of the project or its own; `tenantOwned` of the host (Playbook on, CMS off); `me.administers`; settings for admins. Verified in Playbook. Released in 0.26.0. Issue #28. |
| CR-027 | Done | Memories owned by namespaces (`owners`): admins administer their own, the platform all, shared memories left not removed; Memory tab for admins; `share`/`unshare`/`put`/`keyOf`; `me.hasRunner`. Verified in Playbook (memories of the organizations taken over, tests, build). Released in 0.25.0. Issue #27. |
| CR-025 | Done | `@llmnative/agentico/server`: identity, records, secrets; connections (checked keys, proxy, complete), runners (pairing with the project, install, assign, forward), memories, projects; `createAgenticoBackend`. Tests: server end to end and the client against it. Released in 0.24.0. Issue #25. |
| CR-026 | Done | Settings with `backend`: Connections boxes (Cloud, runners, Add a runner), Memory, Projects; switches; the runner as harness. Verified in the CMS against the local build (typecheck, 569 tests, build). Released in 0.24.0. Issue #26. |
| CR-024 | Done | Harness of the host (`<AgenticoProvider harness>`, `AgenticoHarness`): models with their own loop of tools next to the AI catalog for every agent without an executor, orchestrator included (`createHarnessExecutor`: brief, follow-ups, tools as JSON Schema, parsing, chat so far on rewind or mid-chat); `runHostTool`; host tabs in the settings (`settings.tabs`). Tests: 6 new (130 green). Verified in the CMS against the local build (typecheck, 569 tests, build). Released in 0.23.0. Issue #24. |
| CR-022 | Done | Settings of Agentico in one schema (`defaultModel`, `reasoning`, `providers`, `chatTitles`, `threadEvents`), shown/fixed/hidden by the host, kept by its store; gear in the panel header opens `AgenticoSettingsModal` with the connectors of the AI providers (`AIConnections`, @llmnative/react 3.2). Tests: 5 new (104 green). Released in 0.21.0. Issue #22. |
| CR-021 | Done | Act on an event from the chat: `ThreadEvent.actions`/`open`, `ThreadEventsSource.onAction` with `chat.compose`/`chat.send`, `useAgentico().compose`. 98 tests. Version 0.20.0, verified in Playbook against the local build. Issue #21. |
| CR-020 | Done | Images in sight (`attachmentPreviews`, `imagePreviews`: previews kept with the chat, opened larger) and events going on (`ThreadEvent.running`, a spinner). 96 tests. Version 0.19.0, verified in Playbook against the local build. Issue #20. |
| CR-019 | Done | What happened around a chat: `at` on every entry, `<AgenticoProvider threadEvents>` (`ThreadEventsSource`), events among the turns by time as cards with who did it, header filter, never read by the model; `placeEvents`. 93 tests. Version 0.18.0, verified in Playbook against the local build. Issue #19. |
| CR-018 | Done | Sessions of one chat and who speaks: `SubagentManifest.thread`/`speaker`, `<AgenticoProvider person>`, `author` on messages of the person, `EarlierSessions` (read-only, loaded as the person scrolls up, Continue this session), `chatThreadOf`, `earlierSessions`. 88 tests. Version 0.17.0 (0.17.1-0.17.2: one column on the left for people and agents, the reasoning and steps summed up next to the name of the agent), verified in Playbook against the local build. Issue #18. |
| CR-017 | Done | Attachments for an executor: `executor.attachments`, `AgentExecutorTurn.attachments`, the composer offers them on its models. 83 tests. Version 0.16.0. Issue #17. |
| CR-016 | Done | Retry from here and Edit on a message of the person: `rewind`, `historyAt`, `executor.canRewind`, `rewound` on the next turn of the executor, a confirmation listing the steps done after it. 79 tests. Version 0.15.0. Issue #16. |
| CR-015 | Done | `AgentDefinition.offersFallback: false` hides Continue without AI when the model fails. 75 tests. Version 0.14.0. Issue #15. |
| CR-014 | Done | Cards in the messages of a chat: part `card` with View and the actions of the host, `AgentTool.card`, `turn.onCard`, `onCardAction` (outcome kept in the card). 73 tests. Version 0.13.0, verified in Playbook against the local build. Issue #14. |
| CR-013 | Done | Saved chats kept by the host too: `EntityChatBackend` (load, save, remove), writes sent in the background, `syncEntityChats` on scope change (later copy wins, gone ones dropped, unsent ones sent). 71 tests. Version 0.12.0. Issue #13. |
| CR-012 | Done | Reasoning level of the turns on the AI catalog: `executor.catalogReasoning(params, provider)`, sent as `reasoning` on every request of a turn (@llmnative/react 1.46, CR-122). 68 tests. Version 0.11.0. Issue #12. |
| CR-011 | Done | Titles of the saved chats: `autoTitle` (written by the model from the whole chat after a turn and once per session for older ones, with a model the chat may use), empty conversational chats not kept, `name`/`namedBy`, `chatTitle`, `renameEntityChat` (the person's wins), `onEntityChatsChange`, Rename in the history. 68 tests. Version 0.10.0, verified in Playbook against the local build. Issue #11. |
| CR-010 | Done | Start of a chat: `startedAt` kept across saves (`chatStartedAt`), history shown and sorted by it, last message in the tooltip; `executor.catalogProviders(params)` limits the AI catalog of a chat (composer and turns). 65 tests. Version 0.9.0, verified in Playbook (typecheck, tests, build against the local build). Issue #10. |
| CR-009 | Done | An executor alongside the AI catalog: `executor.alongside`, `catalogGroup`, `groupBadge`; one picker with the executor's models and the catalog's; turns of the executor's models only to it. 61 tests. Version 0.8.0. Issue #9. |
| CR-008 | Done | Approval of the person for a tool: `AgentTool.needsApproval`, `describeApproval`; a docked question Approve / Reject with a reason before it runs; rejected, the model reads why. 60 tests. Version 0.7.0, verified in Playbook. Issue #8. |
| CR-007 | Done | Conversational subagents: `AgentDefinition.conversational`, each reply a text part of its turn, no result panel (preview, destinations). 56 tests. Version 0.6.0, verified in Playbook. Issue #7. |
| CR-006 | Done | Slash commands of a subagent: `SubagentControls.commands` (`EditorCommand[]`) given to the task's `Chatbot`; the command reaches the executor as plain text; none while questions are docked. 54 tests. Version 0.5.0 (Playbook verification and npm publish by the main session). Issue #6. |
| CR-005 | Done | Resizable panel (drag, keyboard separator, double click reset, width per browser, `defaultWidth`/`minWidth`/`maxWidth`/`onWidthChange`); questions of the latest agent message docked at the bottom in place of the composer, person's message unpinned meanwhile, back inline read-only once answered; reloaded chats answerable. 52 tests. Version 0.4.0 (Playbook verification and npm publish by the main session). Issue #5. |
| CR-004 | Done | Messages in parts (text, reasoning, steps, questions) with `ChatMarkdown`, `ChatReasoning`, grouped steps, `ChatQuestions`; `onReasoning`, `onQuestions`, structured `answers`; sticky message per turn; saved chats with parts. 44 tests. Version 0.3.0 (npm publish and Playbook verification by the main session). Issue #4 closed. |
| CR-003 | Done | Remote subagents (executor with streaming, steps and its own models), `startSubagent`, chat per entity, `onlyWhenAnchored`, subagent controls in the prompt, history with archive and relative times, panel following streamed text. 35 tests. Published in 0.2.0. Issue #3 closed. |
| CR-001 | Done | Extraction from the CMS with scope, cross-agent tools, prompt pack and i18n. 31 tests. Published in 0.1.0. Issue #1 closed. |

## Open change requests

| CR | Real state | What is missing |
|----|-----------|-----------------|
| CR-054 | 🔄 | Packages on the runner (runner 2.7.0): server (sync, activation, tool config, run, `where`, MCP) and the section *On the runner* in Sub agents and Tools, done locally on 2026-12-11 with tests. Missing: the packages of other apps in the chat (AC4), a real Docker run of a tool. Released in 0.64.0. |
| CR-036 | 🔄 | Phase 4 (activity log, costs and budgets, alerts, review queue, corrections as examples, guidelines and Reviewer, routes, views): done locally on 2026-12-05, AC1–AC9 with tests and a real Node host. D1–D6 confirmed on 2026-12-05 (D1: all in USD). Released in 0.41.0–0.41.1 (2026-12-05; 0.41.1: `activity.queue: false` for the CRM). Missing: the gaps listed in the CR (views not mounted in an app yet, UIs for budgets and guidelines, form from the output schema). Issue #36. |
| CR-035 | 🔄 | AC1–AC6 and AC8 done (0.39.0–0.40.4). AC7: the CRM on the contract — merge, release and the measure per attempt (window from 2026-12-04). Issue #35 (no `in-progress` label). |
| CR-023 | Done (should move to the completed table) | Routing: paths and tools per subagent, tools used everywhere, context per page; settings tabs Subagents, Tools, Pages. Tests: 122 green. Released in 0.22.0, settings polish in 0.22.1. Issue #23. |
| CR-002 | ⬜ | Replace hand-rolled `<button>`, `<input>` and switch with framework components. Issue #2. |
