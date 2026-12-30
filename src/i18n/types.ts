// User-facing strings of Agentico, as a namespace of the @llmnative/react i18n dictionary.
// Hosts merge `agenticoTranslations` into <App i18n={{ translations }}> and may override any key.

export interface AgenticoDict {
    // Model picker / AI controls
    modelLabel: string;
    modelsLoading: string;
    noModelsAvailable: string;
    noProviderConnected: string;
    selectModelPlaceholder: string;
    // Orchestrator starter composer
    orchestratorStarterHint: string;
    orchestratorStarterPlaceholder: string;
    // Result destinations
    destinationPickerTitle: string;
    destinationApplying: string;
    destinationNoScope: string;
    exportJson: string;
    /** `{id}` = destination id */
    unknownDestination: string;
    // Orchestrator (see OrchestratorLabels)
    orchestratorUnavailable: string;
    orchestratorContinueWithoutAi: string;
    /** `{label}` = subagent label */
    orchestratorPreparing: string;
    /** CR-060: tool call label while a sub agent runs in line — `{label}`. */
    orchestratorRunning: string;
    /** CR-060: the button of the composer of the main chat that opens the menu of the sub agents. */
    slashSubagents: string;
    /** `{label}` = subagent label */
    orchestratorCollecting: string;
    // Activity log and run state
    thinking: string;
    stopped: string;
    toolRequest: string;
    modelRequestError: string;
    noProviderResponse: string;
    noActiveSession: string;
    approvalHeader: string;
    approve: string;
    reject: string;
    approveQuestion: string;
    /** CR-094: an approval in an agent chat: until when it waits ({time}), and how it ended. */
    approvalWaitsUntil: string;
    approvalApproved: string;
    approvalApprovedBy: string;
    approvalRejected: string;
    approvalRejectedBy: string;
    approvalExpired: string;
    requestInProgress: string;
    invalidResponse: string;
    responseReceived: string;
    noProviderAvailable: string;
    tooManyToolTurns: string;
    aiDisabledFallback: string;
    continueWithoutAiFallback: string;
    // Parts of a message (CR-004)
    /** The group of the steps of the agent, when it holds one step. */
    oneStep: string;
    /** The group of the steps of the agent. `{count}` = number of steps */
    steps: string;
    /** CR-018: next to the name of the agent while it reasons. */
    reasoningNow: string;
    /** CR-018: next to the name of the agent once it reasoned; `{seconds}`. */
    reasonedFor: string;
    /** CR-018: the same without a duration. */
    reasoned: string;
    /** CR-018: the tooltip of the summary that opens the reasoning and the steps. */
    processDetails: string;
    /** Accessible name of the group of the steps. */
    stepsLabel: string;
    // Panel
    /** `{label}` = subagent label */
    newInstance: string;
    chatHistory: string;
    /** CR-018: the button that loads the session before (also loaded by scrolling to the top). */
    earlierSession: string;
    /** CR-018: the separator above the open session, once earlier ones are shown. */
    thisSession: string;
    /** CR-018: takes up an earlier session (its own context). */
    continueSession: string;
    /** CR-018: the separator of an earlier session without a title; `{at}` its start. */
    sessionOf: string;
    /** CR-019: opens and closes what an event of the host said. */
    eventMore: string;
    eventLess: string;
    /** CR-019: opens the event where the host keeps it. */
    eventOpen: string;
    /** CR-020: an event still going on (its spinner). */
    eventRunning: string;
    /** CR-022: the settings modal of Agentico. */
    settingsTitle: string;
    settingsSave: string;
    settingsClose: string;
    settingsChats: string;
    settingsDefaultModel: string;
    settingsDefaultModelNone: string;
    settingsReasoning: string;
    settingsReasoningDefault: string;
    settingsReasoningLow: string;
    settingsReasoningMedium: string;
    settingsReasoningHigh: string;
    settingsReasoningMax: string;
    settingsProviders: string;
    settingsChatTitles: string;
    settingsThreadEvents: string;
    settingsConnectors: string;
    // CR-023: the tabs Subagents, Tools and Pages of the settings modal
    settingsSubagents: string;
    settingsTools: string;
    settingsWorkflows: string;
    settingsPages: string;
    routingContext: string;
    routingNoContext: string;
    routingOnlyAnchored: string;
    routingNoRouting: string;
    routingNowhere: string;
    routingNoTools: string;
    routingModified: string;
    routingAllSubagents: string;
    routingNoSubagents: string;
    routingPagesIntro: string;
    routingOriginModified: string;
    routingOriginAdded: string;
    routingRuleOff: string;
    routingRestore: string;
    routingRemove: string;
    routingNewRule: string;
    routingReadOnly: string;
    routingLoadError: string;
    routingSaveError: string;
    // CR-026: Connections, Memory and Projects
    connectionsTab: string;
    memoryTab: string;
    projectsTab: string;
    cloudTitle: string;
    cloudDescription: string;
    cloudConnected: string;
    cloudNone: string;
    runnerAdd: string;
    runnerAddDescription: string;
    /** CR-034: the update of a runner by itself (runner 2.5). */
    runnerUpdateManual: string;
    runnerUpdating: string;
    runnerUpdateFailed: string;
    runnerUpdateError_pull: string;
    runnerUpdateError_unhealthy: string;
    runnerUpdateError_start: string;
    /** CR-034: said next to a default of a subscription once it is saved (they save as they change). */
    /** CR-034 (runner 2.6): a runner on Coolify, updated through Coolify. */
    runnerUpdateTimeout: string;
    runnerCoolifyHint: string;
    runnerCoolifyLinked: string;
    runnerCoolifyLink: string;
    runnerCoolifyEdit: string;
    runnerCoolifyUnlink: string;
    runnerCoolifyUrl: string;
    runnerCoolifyService: string;
    runnerCoolifyServiceHint: string;
    runnerCoolifyToken: string;
    runnerCoolifyTokenHint: string;
    runnerCoolifySave: string;
    runnerCoolifyError: string;
    runnerRemove: string;
    runnerRemoveConfirm: string;
    runnerUnreachable: string;
    runnerOfProject: string;
    runnerOfProjectDescription: string;
    memoryIntro: string;
    memoryAdd: string;
    memoryAddDescription: string;
    memoryName: string;
    memoryApiUrl: string;
    memoryMcpUrl: string;
    memoryMcpUrlHint: string;
    memoryKeySaved: string;
    memoryColNamespace: string;
    memoryColMemory: string;
    memoryColDocuments: string;
    memoryColMemories: string;
    memoryNamespacesLoading: string;
    memoryNamespacesNone: string;
    memoryKey: string;
    memoryKeyKeep: string;
    memoryKeyCopy: string;
    memoryKeyCopied: string;
    memoryKeyCopyFailed: string;
    memoryCheck: string;
    memorySave: string;
    memoryRemove: string;
    memoryRemoveConfirm: string;
    memoryOk: string;
    memoryRejected: string;
    memoryUnreachable: string;
    memoryInvalid: string;
    memoryNone: string;
    connectionsError: string;
    harnessGroup: string;
    harnessNoCredit: string;
    harnessNoProvider: string;
    harnessFailed: string;
    harnessNoRunner: string;
    /** CR-102: the row of a subscription whose models the runner could not read from the provider, and its badge. */
    harnessModelsUnavailable: string;
    harnessModelsUnavailableBadge: string;
    // CR-036: activity, review queue, overview
    activityTitle: string;
    activityEmpty: string;
    activityWhen: string;
    activityAgent: string;
    activityCaller: string;
    activityOutcome: string;
    activityModel: string;
    activityCost: string;
    activityDuration: string;
    activityProject: string;
    activityAllAgents: string;
    activityAllCallers: string;
    activityAllOutcomes: string;
    activityAllProjects: string;
    activityFrom: string;
    activityCallerTrigger: string;
    /** `{id}` = who chatted */
    activityCallerChat: string;
    /** `{id}` = the person */
    activityCallerUser: string;
    activityStatusOk: string;
    activityStatusBelow: string;
    activityStatusApproval: string;
    activityStatusError: string;
    activityStatusQueued: string;
    activityStatusRunning: string;
    activityStatusCancelled: string;
    /** CR-067: the turns of a workflow on the object of a card of the chat. */
    workflowRunsWaiting: string;
    workflowRunsNext: string;
    /** CR-068: the box of a run whose turn the app did not tell yet (`{agent}`). */
    workflowRunAtWork: string;
    /** CR-080: the boxes of the workers of an organization (`{n}`: the number of a worker of a runner). */
    workersSlot: string;
    workersFree: string;
    workersLoading: string;
    workersNone: string;
    workersOffline: string;
    workersRunnerUnknown: string;
    workersQueued: string;
    workersRunning: string;
    workersEnded: string;
    workersAgent: string;
    workersRole: string;
    workersObject: string;
    workersWorkflow: string;
    workersProject: string;
    workersRunner: string;
    workersStatus: string;
    workersStarted: string;
    workersModel: string;
    activityTrial: string;
    activityFallback: string;
    /** `{agent}` = agent */
    activityDetailOf: string;
    activityInput: string;
    activityContext: string;
    activityResult: string;
    activityReason: string;
    activityWrites: string;
    activityAttempts: string;
    activityPaidBy: string;
    activityTokens: string;
    activityVersion: string;
    activityErrorDetail: string;
    activityRerun: string;
    /** `{status}` = outcome */
    activityRerunDone: string;
    activityCorrect: string;
    activityCorrectHelp: string;
    activityCorrectInvalid: string;
    activityCorrected: string;
    /** `{error}` = reason */
    activityLoadError: string;
    /** `{error}` = reason */
    activityActionError: string;
    activityUnpriced: string;
    /** CR-069: the cost of use of a run on a subscription (not real), its label; `{amount}` not real; the month's. */
    activitySubscriptionCost: string;
    /** In the column of the cost, a run on a subscription (its real cost is fixed). */
    activitySubscription: string;
    activityNotReal: string;
    overviewSubscriptionLine: string;
    reviewsTitle: string;
    /** CR-072: the button of the guidelines in To review, with the proposals to decide. */
    reviewsGuidelinesCount: string;
    reviewsEmpty: string;
    reviewsBelow: string;
    reviewsApproval: string;
    reviewsApprove: string;
    reviewsDiscard: string;
    /** `{ok}`, `{total}` = counts */
    reviewsApplied: string;
    overviewTitle: string;
    overviewActivity: string;
    /** `{runs}` = count */
    overviewRuns: string;
    overviewToReview: string;
    overviewSpend: string;
    /** `{spend}`, `{budget}` = amounts */
    overviewOfBudget: string;
    overviewNoBudget: string;
    overviewTodo: string;
    overviewNothing: string;
    /** `{count}`, `{project}` */
    overviewTodoReview: string;
    /** `{target}`, `{threshold}`, `{value}`, `{limit}` */
    overviewTodoSpend: string;
    /** `{target}`, `{value}`, `{limit}` */
    overviewTodoFallbacks: string;
    /** `{agent}` */
    overviewTodoProposal: string;
    overviewCloseAlert: string;
    // CR-036: budgets, alerts, guidelines and the Reviewer
    budgetsKeys: string;
    budgetsInvalid: string;
    guidelinesTitle: string;
    guidelinesAgent: string;
    guidelinesNoAgents: string;
    guidelinesApproved: string;
    guidelinesNone: string;
    guidelinesApprovedBy: string;
    guidelinesClear: string;
    guidelinesClearConfirm: string;
    guidelinesProposals: string;
    guidelinesNoProposals: string;
    guidelinesProposedBy: string;
    guidelinesReviewer: string;
    guidelinesErrors: string;
    guidelinesTrial: string;
    guidelinesCurrent: string;
    guidelinesProposed: string;
    guidelinesApprove: string;
    guidelinesReject: string;
    guidelinesPropose: string;
    guidelinesProposeLines: string;
    guidelinesProposeReason: string;
    guidelinesProposeEmpty: string;
    guidelinesRunReviewer: string;
    guidelinesReviewerDone: string;
    guidelinesReviewerSkipped: string;
    guidelinesSkipFewErrors: string;
    guidelinesSkipNotDeclarative: string;
    guidelinesSkipNoneProposed: string;
    guidelinesHistory: string;
    guidelinesStatusApproved: string;
    guidelinesStatusRejected: string;
    guidelinesStatusSuperseded: string;
    // CR-037: the currency of the organization and the panel in groups.
    currencyTitle: string;
    currencyHelp: string;
    currencyCode: string;
    currencyRate: string;
    currencyInvalid: string;
    currencyShown: string;
    panelWorkspace: string;
    panelWorkspaceOf: string;
    panelApp: string;
    panelMyActivity: string;
    projectsBudget: string;
    projectsBudgetNone: string;
    projectsBudgetSpent: string;
    projectsBudgetSpentOnly: string;
    projectsBudgetAtLimit: string;
    /** CR-038: the spend and limit of each Cloud key. */
    keysSpendTitle: string;
    keysSpendAccount: string;
    keysSpendLimit: string;
    keysSpendAtLimit: string;
    keysSpendHelp: string;
    // CR-039
    panelTitle: string;
    panelContext: string;
    overviewProjectsCount: string;
    overviewWaiting: string;
    overviewReview: string;
    overviewProjects: string;
    overviewProject: string;
    overviewWhere: string;
    overviewRunsColumn: string;
    overviewHere: string;
    overviewOf: string;
    overviewOfBudgetLine: string;
    overviewCloud: string;
    connMineTitle: string;
    connMineDescription: string;
    connCloudDescription: string;
    connSubscription: string;
    connApiKey: string;
    connByUse: string;
    connDefault: string;
    modelEffortTitle: string;
    modelEffortOfModel: string;
    /** CR-070: the choice of no effort in the menu, with the effort it means. */
    modelEffortDefaultIs: string;
    modelEffortSaved: string;
    modelEffortNone: string;
    modelEffortSearch: string;
    modelEffortNoMatch: string;
    modelEffortAdd: string;
    modelEffortRemove: string;
    connDefaultTitle: string;
    connDefaultHelp: string;
    connDefaultNone: string;
    connDefaultRequired: string;
    packagesRunnerNoDefault: string;
    connRunnerDefaultMissing: string;
    connAddProvider: string;
    runnerNameLabel: string;
    runnerNameHelp: string;
    runnerAvailable: string;
    /** #50: a runner built FROM llmnative-runner: its image and the version of the base. */
    runnerImageOf: string;
    runnerUpdateBox: string;
    runnerUpdateButton: string;
    /** CR-066: the updates available in the header of the settings. */
    updatesAll: string;
    updatesAllCount: string;
    updatesTitle: string;
    updatesRunner: string;
    updatesOpen: string;
    updatesRunning: string;
    // CR-075: what is installed on a runner, and where
    runnerPackagesTitle: string;
    runnerPackagesHelp: string;
    runnerPackagesTooOld: string;
    runnerPackagesUnreachable: string;
    runnerPackagesReady: string;
    runnerPackagesOutdated: string;
    runnerPackagesNotInstalled: string;
    runnerPackagesInstall: string;
    runnerPackagesUninstall: string;
    runnerPackagesInstallConfirm: string;
    runnerPackagesUninstallConfirm: string;
    runnerPackagesInUse: string;
    runnerPackagesNeededBy: string;
    runnerPackagesWorkflowOn: string;
    runnerPackagesOtherApp: string;
    runnerPackagesRefused: string;
    runnerPackagesOneOther: string;
    runnerPackagesOthers: string;
    runnerPackagesOtherPackage: string;
    runnerPackagesOtherPackages: string;
    packagesInstalledOn: string;
    packagesInstalledNowhere: string;
    packagesInstalledUnread: string;
    packagesOpenRunner: string;
    packagesNotInstalledNeeds: string;
    organizationMissing: string;
    organizationMissingInstall: string;
    organizationMissingAsk: string;
    organizationMissingOthers: string;
    runnerWorkersTitle: string;
    runnerWorkersHelp: string;
    runnerWorkersMachine: string;
    runnerWorkersCount: string;
    runnerWorkersMemory: string;
    runnerWorkersCpus: string;
    runnerWorkersFrom_saved: string;
    runnerWorkersFrom_environment: string;
    runnerWorkersFrom_none: string;
    runnerWorkersEmpty: string;
    runnerWorkersSuggested: string;
    runnerWorkersSuggest: string;
    runnerWorkersReset: string;
    runnerWorkersTooOld: string;
    runnerWorkersInvalid: string;
    runnerWorkersCountInvalid: string;
    runnerWorkersMemoryInvalid: string;
    runnerWorkersCpusInvalid: string;
    runnerDisconnectTitle: string;
    runnerDisconnectUsed: string;
    runnerDisconnectFree: string;
    connRunnerOf: string;
    connRunnerProjects: string;
    connOnline: string;
    connOffline: string;
    connNone: string;
    connOpen: string;
    connMineFooter: string;
    connMineFooterLink: string;
    connNoRunner: string;
    runnerUrlLabel: string;
    runnerUrlHelp: string;
    runnerUrlCheck: string;
    runnerUrlChecked: string;
    runnerUrlUnreachable: string;
    runnerUrlInvalid: string;
    runnerUrlTaken: string;
    routingFieldAllSubagents: string;
    routingFieldLabel: string;
    routingFieldPatterns: string;
    routingFieldPatternFeedback: string;
    routingIssueMissingPattern: string;
    routingFieldContextFeedback: string;
    routingFieldActive: string;
    routingFieldActiveFeedback: string;
    routingIssueInvalidPattern: string;
    routingIssueDuplicateId: string;
    routingIssueMissingId: string;
    routingIssueUnknownSubagent: string;
    routingIssueUnknownTool: string;
    routingIssueAnchoredSubagent: string;
    routingRulesTitle: string;
    routingAddRule: string;
    routingColRule: string;
    routingColContext: string;
    routingColSubagents: string;
    routingFallbackLabel: string;
    routingFallbackHint: string;
    routingFallbackText: string;
    routingFallbackSubtitle: string;
    routingRuleSubtitle: string;
    routingFieldSubagents: string;
    routingFieldSubagentsPlaceholder: string;
    routingNoneOffered: string;
    routingAgentOffInChat: string;
    routingDeleteTitle: string;
    routingDeleteText: string;
    routingDeleteConfirm: string;
    routingRestoreRuleTitle: string;
    routingRestoreRuleText: string;
    routingRestoreRuleConfirm: string;
    subagentsWhereHelp: string;
    /** CR-011: renaming a saved chat. */
    /** CR-014: the whole text of a card, and closing it. */
    cardView: string;
    cardClose: string;
    renameChat: string;
    chatTitleLabel: string;
    chatTitleHint: string;
    /** CR-010: the tooltip of a chat of the history, `{at}` its start and its last message. */
    chatStarted: string;
    chatLastMessage: string;
    /** CR-033: the step of `load_tools`; `{names}` = what it loads. */
    orchestratorLoading: string;
    /** CR-033: the chips of the tools loaded in the session: the button that takes one away. */
    unloadTool: string;
    /** The X of the band of the agent of the chat: `{name}`. */
    leaveAgent: string;
    /** A message of the person without a name, in what is told to the agent that takes the chat over. */
    transcriptPerson: string;
    /** The heading of "/" over the agent the person left in this chat (it talked here before). */
    slashBack: string;
    /** CR-033: the button that ends a step (a subagent at work in the session) and goes back to the chat. */
    stepBack: string;
    /** CR-033: the line in the chat when a step ends; `{label}` = the subagent, `{outcome}` = stepSaved or stepClosed. */
    stepDone: string;
    stepSaved: string;
    stepClosed: string;
    /** CR-034: under a reply, who paid: `{provider}` and `{account}` (its name, else turnPaidSubscription or turnPaidKey). */
    turnPaidBy: string;
    turnPaidSubscription: string;
    turnPaidKey: string;
    /** CR-034: the tokens of a reply, `{input}` and `{output}`; turnCache: `{cache}` read from the cache. */
    turnTokens: string;
    turnCache: string;
    /** CR-068: the technical sheet of a reply, opened from the name of the agent, and its rows. */
    turnSheetTitle: string;
    turnSheetModel: string;
    turnSheetProvider: string;
    turnSheetAccount: string;
    turnSheetInput: string;
    turnSheetOutput: string;
    turnSheetCacheRead: string;
    turnSheetCacheWrite: string;
    turnSheetReasoning: string;
    turnSheetCost: string;
    /** CR-068: how the run was paid (a subscription: its cost is what it would have cost, not paid) and how long it took. */
    turnSheetBilling: string;
    turnSheetSubscription: string;
    turnSheetPayPerUse: string;
    turnSheetCostNotional: string;
    turnSheetDuration: string;
    /** CR-033: the line in the chat when the person moves to another page; `{page}` = its name or path. */
    pageChanged: string;
    newChat: string;
    searchChats: string;
    messagePlaceholder: string;
    unsavedConversationConfirm: string;
    noSavedChats: string;
    /** Archives a chat of the history (CR-003). */
    archiveChat: string;
    noResults: string;
    retry: string;
    /** User message sent to the model by the retry button */
    retryMessage: string;
    /** CR-016: the actions on a message of the person, the composer while editing one, the confirmation. */
    editMessage: string;
    editingMessage: string;
    cancelEdit: string;
    rewindTitle: string;
    /** Followed by the steps done after the message. */
    rewindText: string;
    continueWithoutAi: string;
    resumeWithAi: string;
    openPanel: string;
    closePanel: string;
    // Resizable panel and docked questions (CR-005)
    /** Accessible name of the edge that resizes the panel. */
    resizePanel: string;
    /** Tooltip of that edge. */
    resizePanelHint: string;
    /** Accessible name of the questions docked at the bottom of the panel. */
    pendingQuestions: string;
    /** CR-088, CR-089: next to Next in the docked questions: leaves them for the composer, to write in one's own words. */
    skipQuestions: string;
    /** Its tooltip: the key that does the same. */
    skipQuestionsHint: string;
    /** Above the composer while the questions left are still open: docks them again. */
    backToQuestions: string;
    /** Stops the turn while its questions are docked (the composer, with its stop button, is hidden). */
    stop: string;
    // CR-047: the projects page
    projectsCurrencyUsd: string;
    projectsNone: string;
    projectsColProject: string;
    projectsColWhere: string;
    projectsColMemory: string;
    projectsCol30: string;
    projectsDefaultLine: string;
    projectsReadsLine: string;
    projectsReadsNone: string;
    projectsBudgetOf: string;
    projectsRuns: string;
    projectsToReview: string;
    projectsNothingToReview: string;
    projectsChatRow: string;
    projectsOriginPlace: string;
    projectsOriginAgent: string;
    projectsOriginProject: string;
    projectsEffortProject: string;
    /** CR-070: where the effort of a row comes from, when not from the source of its model. */
    projectsEffortFrom: string;
    /** CR-070: the effort at the end of the chain (no level says one). */
    projectsEffortEnd: string;
    projectsCurrent: string;
    projectsNoProviders: string;
    projectsCloudHelp: string;
    projectsModelsTitle: string;
    projectsDefaultBadge: string;
    projectsNoModel: string;
    projectsPlaceNoDefault: string;
    projectsSetPlaceDefault: string;
    projectsUseDefault: string;
    projectsMemoryTitle: string;
    projectsMemoryReadWrite: string;
    projectsReadsTitle: string;
    projectsReadsPlaceholder: string;
    projectsBudgetTitle: string;
    projectsBudgetMonth: string;
    projectsLaunches: string;
    projectsBudgetCapHelp: string;
    projectsThresholdsTitle: string;
    projectsThresholdsPlaceholder: string;
    projectsThresholdsHelp: string;
    projectsResetTitle: string;
    projectsResetText: string;
    projectsResetButton: string;
    projectsResetConfirm: string;
    memoryColUsedBy: string;
    memoryUsedWrites: string;
    memoryUsedReads: string;
    projectsWhereNone: string;
    organizationTitle: string;
    organizationBackground: string;
    organizationBackgroundHelp: string;
    organizationChat: string;
    organizationChatHelp: string;
    organizationSame: string;
    organizationCloudHelp: string;
    organizationDefault: string;
    organizationLeft: string;
    organizationWorkflowsOn: string;
    projectsOriginOrganization: string;
    // The Chat tab as the prototype
    chatsYours: string;
    chatsYoursNote: string;
    chatsModel: string;
    chatsModelHelp: string;
    chatsTitles: string;
    chatsTitlesHelp: string;
    chatsEvents: string;
    chatsEventsHelp: string;
    chatsAgents: string;
    chatsAgentsNote: string;
    chatsAgentsNoteMember: string;
    chatsAgentsCount: string;
    chatsAgentsAll: string;
    chatsAgentsAllLabel: string;
    chatsAgentIn: string;
    chatAgentEverywhere: string;
    chatAgentNowhere: string;
    chatsRunner: string;
    // The Subagents tab as the prototype
    subagentsIntro: string;
    subagentsNone: string;
    subagentsColAgent: string;
    subagentsColModel: string;
    subagentsColWhere: string;
    subagentsColTools: string;
    subagentsVersion: string;
    subagentsRecommended: string;
    subagentsModel: string;
    subagentsThreshold: string;
    subagentsThresholdHelp: string;
    subagentsCommand: string;
    subagentsField: string;
    subagentsType: string;
    subagentsRequired: string;
    subagentsNotes: string;
    subagentsYes: string;
    subagentsNo: string;
    subagentsNoFields: string;
    subagentsWhereTitle: string;
    subagentsToolsTitle: string;
    subagentsToolEverywhere: string;
    subagentsRestoreTitle: string;
    subagentsRestoreText: string;
    subagentsRestoreConfirm: string;
    guidelinesProposeLinePlaceholder: string;
    // CR-049: the Tools tab as the prototype
    toolsTool: string;
    toolsEffect: string;
    toolsUsedBy: string;
    toolsRead: string;
    toolsWrite: string;
    toolsAll: string;
    toolsSearch: string;
    toolsNone: string;
    toolsNoMatch: string;
    toolsParams: string;
    toolsResult: string;
    toolsCli: string;
    // CR-052: the page MCP
    settingsMcp: string;
    mcpIntro: string;
    mcpAddress: string;
    mcpPublicBadge: string;
    mcpKeyOnlyBadge: string;
    mcpCopy: string;
    mcpCopied: string;
    mcpCountSubagents: string;
    mcpCountTools: string;
    mcpCountWriters: string;
    mcpAccessTitle: string;
    mcpAddKey: string;
    mcpAccessHelp: string;
    mcpColWho: string;
    mcpColSees: string;
    mcpColExpires: string;
    mcpColLastUse: string;
    mcpPublicRow: string;
    mcpPublicKind: string;
    mcpOff: string;
    mcpNothing: string;
    mcpChatRow: string;
    mcpInternal: string;
    mcpChatSees: string;
    mcpNow: string;
    mcpAllItems: string;
    mcpSomeItems: string;
    mcpNever: string;
    mcpNeverUsed: string;
    mcpExpired: string;
    mcpFootnote: string;
    mcpFootnoteReadOnly: string;
    mcpKindRunner: string;
    mcpKindIde: string;
    mcpKindApp: string;
    mcpPublicTitle: string;
    mcpPublicActive: string;
    mcpPublicActiveHelp: string;
    mcpPublicSees: string;
    mcpPublicReadersOnly: string;
    mcpListSubagents: string;
    mcpListTools: string;
    mcpListCount: string;
    mcpListAll: string;
    mcpListAllOf: string;
    mcpWrites: string;
    mcpWritesNotPublic: string;
    mcpNewKey: string;
    mcpNewKeySubtitle: string;
    mcpKeySubtitle: string;
    mcpFieldName: string;
    mcpFieldNamePlaceholder: string;
    mcpFieldKind: string;
    mcpKeySees: string;
    mcpWritersApproval: string;
    mcpFieldExpires: string;
    mcpExpires30: string;
    mcpExpires90: string;
    mcpExpires365: string;
    mcpExpiresKeep: string;
    mcpCreateKey: string;
    mcpRevokeTitle: string;
    mcpRevokeText: string;
    mcpRevoke: string;
    mcpRevokeConfirm: string;
    mcpSecretTitle: string;
    mcpSecretSubtitle: string;
    mcpCopyKey: string;
    mcpSecretHelp: string;
    mcpSecretDone: string;
    mcpLoadError: string;
    mcpSaveError: string;
    mcpOnMcp: string;
    mcpKeysCount: string;
    mcpOneKey: string;
    mcpNo: string;
    mcpReachPublic: string;
    mcpNotPublic: string;
    mcpReachKeys: string;
    mcpNoKeys: string;
    mcpFieldOrganization: string;
    mcpOrganizationApp: string;
    mcpOrganizationHelp: string;
    mcpListEmpty: string;
    // CR-076: one table and one sheet of the sub agents, the tools by name, the workflows of the app
    toolOpen: string;
    toolsOne: string;
    toolsCount: string;
    agentsGroupApp: string;
    agentsGroupOther: string;
    agentsColActive: string;
    agentsAlwaysActive: string;
    agentsWhereMenu: string;
    agentsWhereWorkflow: string;
    /** CR-084: an agent of the sessions of the app (an agent chat of the runner the app opens). */
    agentsWhereSessions: string;
    agentsWhereOff: string;
    /** CR-090: how an agent is used, in the table of the subagents. */
    agentsUseChat: string;
    agentsUseBackground: string;
    agentsUseBoth: string;
    agentsUseOwnPage: string;
    agentsUseOff: string;
    agentsUseNowhere: string;
    agentsOrchestrator: string;
    workflowColProjects: string;
    workflowNoProjects: string;
    workflowNoAgents: string;
    workflowActiveHelp: string;
    workflowEngine: string;
    workflowEngineHelp: string;
    githubIssuesTitle: string;
    githubIssuesHelp: string;
    githubIssuesConnectionGithub: string;
    githubIssuesConnectionMemory: string;
    githubIssuesComplete: string;
    githubIssuesMissing: string;
    githubIssuesConnectionsHelp: string;
    githubIssuesConnectionMissing: string;
    githubIssuesWebhook: string;
    githubIssuesWebhookHelp: string;
    githubIssuesWebhookNone: string;
    githubIssuesRotate: string;
    githubIssuesUnrouted: string;
    githubIssuesUnroutedNew: string;
    githubIssuesSeen: string;
    githubIssuesMovedOn: string;
    githubIssuesMoveDetails: string;
    githubIssuesContract: string;
    githubIssuesContractRepositories: string;
    githubIssuesLast: string;
    githubIssuesTooOld: string;
    githubIssuesUnreachable: string;
    githubIssuesMove: string;
    githubIssuesMoveHelp: string;
    githubIssuesStepPrepare: string;
    githubIssuesStepStop: string;
    githubIssuesStepWebhook: string;
    githubIssuesStepStart: string;
    githubIssuesStepReconcile: string;
    githubIssuesStepRemove: string;
    githubIssuesStepPending: string;
    githubIssuesStepRunning: string;
    githubIssuesStepDone: string;
    githubIssuesStepFailed: string;
    githubIssuesStepSkipped: string;
    githubIssuesMoveDone: string;
    githubIssuesMoveFailed: string;
    githubIssuesWebhookByHand: string;
    githubIssuesEngine: string;
    githubIssuesToUpdate: string;
    githubIssuesMoves: string;
    workflowCheckNowOwn: string;
    workflowEngineTooOld: string;
    workflowNotSwitched: string;
    packagesIntroAgents: string;
    packagesIntroTools: string;
    packagesColPackage: string;
    packagesColApp: string;
    packagesColState: string;
    packagesOwn: string;
    /** CR-093: the apps that installed a package on the runner, with their versions. */
    packagesInstalledBy: string;
    packagesActive: string;
    packagesInactive: string;
    packagesBroken: string;
    packagesNotRegistered: string;
    packagesNeedsRunner: string;
    packagesLatestBadge: string;
    packagesNoRunner: string;
    packagesLoadError: string;
    // CR-077: "Update" from the sheet of a package
    packagesUpdateAvailable: string;
    packagesUpdateOn: string;
    packagesUpdated: string;
    packagesUpdateAsk: string;
    packagesActiveHelp: string;
    packagesConfig: string;
    packagesConfigHelp: string;
    packagesGiven: string;
    packagesMissing: string;
    packagesKeep: string;
    packagesNeedsConfig: string;
    packagesNeedsConfirmation: string;
    packagesNeedsConfirmationOn: string;
    packagesNeedsConfirmationWorkflows: string;
    packagesWorkflowIncomplete: string;
    workflowsIntro: string;
    workflowsEmpty: string;
    workflowAgents: string;
    workflowAgentsHelp: string;
    workflowRunnerTooOld: string;
    workflowReadOnly: string;
    workflowTriggers: string;
    workflowWebhook: string;
    workflowSchedule: string;
    workflowManual: string;
    workflowOff: string;
    workflowWebhookHelp: string;
    workflowRotate: string;
    workflowRotated: string;
    /** CR-073 */
    workflowCheckNow: string;
    workflowCheckNowHelp: string;
    workflowChecked: string;
    workflowCheckedNothing: string;
    workflowRotatedFollowed: string;
    workflowRotatedNotFollowed: string;
    workflowTimezone: string;
    workflowTimezoneHelp: string;
    workflowSaveSchedules: string;
    workflowSaved: string;
    workflowLaunch: string;
    workflowLaunchHelp: string;
    workflowEvent: string;
    workflowEventInvalid: string;
    workflowLaunched: string;
    workflowRuns: string;
    workflowRunsEmpty: string;
    workflowRunsHelp: string;
    workflowPrepares: string;
    workflowPreparesHelp: string;
    workflowRules: string;
    workflowMaxPerGroup: string;
    workflowFailuresToError: string;
    workflowRunMinutes: string;
    workflowMaxPerGroupOne: string;
    workflowFailuresToErrorOne: string;
    workflowRunMinutesOne: string;
    workflowMaxChanges: string;
    workflowMaxChangesOne: string;
    workflowFailuresToBlock: string;
    workflowFailuresToBlockOne: string;
    workflowRulesHelp: string;
    workflowRetry: string;
    workflowWaitsCredit: string;
    workflowWaitsCreditUntil: string;
    workflowFailedAfter: string;
    workflowPendingApplies: string;
    workflowColWhen: string;
    workflowColAgent: string;
    workflowColObject: string;
    workflowColStatus: string;
    packagesConfirm: string;
    packagesConfirmOn: string;
    packagesSwitchOnSaveConfirms: string;
    packagesSwitchingOn: string;
    packagesInput: string;
    packagesOutput: string;
    packagesChatRunning: string;
    packagesChatFailed: string;
    packagesChatOnce: string;
    packagesChatBelowThreshold: string;
    packagesChatConfidence: string;
    packagesChatDone: string;
    packagesWithTools: string;
    packagesAgentToolsHelp: string;
    packagesRunQueued: string;
    packagesRunRunning: string;
    packagesRunDone: string;
    packagesRunFailed: string;
    packagesRunCancelled: string;
    packagesRunNeedsApproval: string;
    packagesRunBackground: string;
    packagesRunCancel: string;
    packagesRunApprove: string;
    packagesRunReject: string;
    packagesRunRejectReason: string;
    packagesRunWritePending: string;
    packagesRunWriteDone: string;
    packagesRunWriteFailed: string;
    packagesRunWriteRejected: string;
    packagesRunLaunched: string;
    packagesRunBackgroundParam: string;
    packagesRunResumeParam: string;
}

declare module '@llmnative/react' {
    interface I18nDict {
        agentico: AgenticoDict;
    }
}
