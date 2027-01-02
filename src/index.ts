// Public API of @llmnative/agentico. Hosts import from the package root only.
//
// The host provides everything concrete — subagents (registerSubagents), result destinations
// (registerDestinations), reports (registerSubagentReports), cross-agent tools
// (registerCrossAgentTools), model-facing prompts (configureAgenticoPrompts), user-facing strings
// (agenticoTranslations / I18nDict.agentico) and the current scope (<AgenticoProvider scope>).
// Agentico itself only orchestrates.
import './i18n/types';

// ── Adapter contract (see subagentManifest.ts for the two halves) ─────────────────────────────
export type { AgentDefinition, AgentTool, AgentToolWork, LatestAttachmentsRef, AgentExecutor, AgentExecutorTurn, AgentExecutorFollow, AgentExecutorStep, AgentExecutorPartOptions, AgentExecutorModel, AgentModelGroupBadge, AgentRunOutcome } from './domain/agentDefinition';
export {
    DEFAULT_TEXT_PART_ID,
    DEFAULT_REASONING_PART_ID,
    upsertMessagePart,
    messagePartsText,
    cardOutcomeNote,
    formatQuestionAnswers,
    skippedQuestionsNote,
    type AgentMessagePart,
    type AgentTextPart,
    type AgentReasoningPart,
    type AgentToolPart,
    type AgentQuestionsPart,
    type AgentCard,
    type AgentCardPart,
    type AgentCardAction,
    type AgentCardOutcome,
    type AgentQuestion,
    type AgentQuestionOption,
    type AgentQuestionAnswer,
    type AgentQuestionsAnswers,
} from './domain/messageParts';
export type { SubagentCommand, SubagentManifest, SubagentComponentContext } from './domain/subagentManifest';
export { speakerOf, authorLabel } from './domain/subagentManifest';
export { defineSubagent } from './domain/defineSubagent';
export { registerSubagents, getSubagentRegistry, findSubagentManifest, subagentAppOptions, getChatSubagents, registerPackageDestination, slashNameOf, newChatChanged, newChatSubagent, onNewChatChange, slashStartOf, type SubagentAppOptions, type NewChatStart } from './domain/subagentRegistry';
export { chatPackageId, reloadChatPackages, followRun, runCard, runCardData, getChatPackagesClient, type ChatRunCardData, type ChatPackagesClient } from './domain/chatPackages';
export { zodOfAgentSchema } from './domain/agentSchemaZod';
export { WORKFLOW_OBJECT_KEY, workflowObjectOf, roleLabel, followedObjects, splitObjectEvents, objectTurns, type ObjectTurns } from './domain/workflowObjectRuns';
export { workerTurnOf, isWorkerTurnLive, applyWorkerTurn, workerSlots, type WorkerTurn, type WorkersRunner, type WorkersState, type WorkersStreamItem, type WorkerSlot } from './domain/workerTurns';
export { AgenticoWorkers, useAgenticoWorkers, type AgenticoWorkersProps, type AgenticoWorkersValue } from './presentation/AgenticoWorkers';
export { subagentSpec, subagentFingerprint } from './domain/subagentSpec';
export { registerCrossAgentTools, createCrossAgentTools, type CrossAgentToolContext, type CrossAgentToolFactory } from './domain/crossAgentTools';
export { toJsonSchema, toMcpTool, type McpTool } from './domain/mcpTool';
// CR-035: the card of an agent, its schemas (a subset of JSON Schema) and the one contract of a run.
export { AGENT_SCHEMA_KEYWORDS, agentSchemaError, checkAgentSchema, toAgentSchema, type AgentSchema } from './domain/agentSchema';
export { agentSpecContent, agentSpecHash, agentFingerprint, canonicalJson, checkAgentSpec, DEFAULT_ENVELOPE } from './domain/agentSpec';
export type { AgentSpec, AgentSpecCommand, AgentDefaults, AgentEnvelope, AgentTrigger } from './domain/agentSpec';
export type { AgentAttempt, AgentCaller, AgentPaidBy, AgentRun, AgentRunContext, AgentRunError, AgentRunRequest, AgentRunStatus, AgentRunUsage, AgentRunnerRef, AgentWrite } from './domain/agentRun';
export { isRunSettled } from './domain/agentRun';
export { dayOf, fallbackRates, inputSimilarity, learningScope, monthOf, monthlySpend, paidByKey, pickExamples, priceOf, projectBudgetKey, runCost, withSubscriptionCost, type SubscriptionSpend } from './domain/agentActivity';
export { DEFAULT_EFFORT, checkModelChoice, cleanProjectModels, resolveAgentModel, resolveModelChoice, runnerDefaultModel } from './domain/projectModels';
export type { AgentEffort, AgentModelChoice, AgentModelField, AgentModelOrigin, AgentProjectModels, ResolvedAgentModel, AgentModelSource, ChatModelSource, ResolvedModelChoice } from './domain/projectModels';
export { cleanProjectSettings, CLOUD_PLACE } from './domain/projectSettings';
export type { MemoryPlace, ProjectSettings } from './domain/projectSettings';
export type { AgentActivity, AgentAlert, AgentAlertKind, AgentBudgets, AgentCorrection, AgentGuidelines, AgentModelPrice, AgentPricing, AgentProposal, AgentProposalStatus, AgentReview, AgentReviewStatus } from './domain/agentActivity';
export { renderSubagentCli, renderRegistryCli } from './domain/cli/renderManifestCli';
export { renderToolCli } from './domain/cli/renderToolCli';
export { toolOutputError } from './domain/agentDefinition';
export { applyMicroPrompts, MICRO_PROMPT_REGISTRY, SUMMARY_MICRO_PROMPT } from './domain/microPrompts';
export type { MicroPrompt } from './domain/microPrompts';
export {
    configureAgenticoPrompts,
    getAgenticoPrompts,
    resetAgenticoPrompts,
    agenticoPromptsEn,
    agenticoPromptsIt,
    type AgenticoPrompts,
} from './domain/prompts';
export { extractErrorMessage } from './domain/extractErrorMessage';
export { extractJsonBlock } from './domain/extractJsonBlock';
export type { ResultDestination, DestinationContext, ResultDestinationOutcome } from './domain/resultDestination';
export { jsonExportDestination, JSON_EXPORT_DESTINATION_ID } from './domain/jsonExportDestination';
export { registerDestinations, getDestinationRegistry } from './domain/destinationRegistry';
export {
    configureEntityChatStore,
    saveEntityChat,
    chatStartedAt,
    chatTitle,
    chatHasPersonMessage,
    renameEntityChat,
    onEntityChatsChange,
    syncEntityChats,
    hasEntityChatBackend,
    type EntityChatBackend,
    getEntityChat,
    listEntityChats,
    removeEntityChat,
    entityChatTaskId,
    type EntityChatSnapshot,
    type ChatAuthor,
} from './domain/entityChatStore';
export { chatThreadOf, earlierSessions } from './domain/chatThread';
export { placeEvents, type ThreadEvent, type ThreadEventAction, type ThreadEventChat, type ThreadEventsSource } from './domain/threadEvents';
export { imagePreviews, PREVIEW_MAX, PREVIEW_LIMIT, type AttachmentPreview } from './presentation/imagePreview';

// ── i18n ──────────────────────────────────────────────────────────────────────────────────────
export { agenticoTranslations, agenticoEn, agenticoIt, agenticoDe, useAgenticoI18n, type AgenticoDict } from './i18n';

// ── UI/React (panel, provider and hooks a host mounts once) ────────────────────────────────────
export { Agentico, AGENTICO_WIDTH, type AgenticoProps } from './presentation/Agentico';
export { AGENTICO_MIN_WIDTH, AGENTICO_MAX_WIDTH, AGENTICO_WIDTH_STORAGE_KEY, type AgenticoPanelSize } from './presentation/panelWidth';
export { AgenticoToggle } from './presentation/AgenticoToggle';
// ── Settings (CR-022): one schema, shown or fixed by the host, with the connectors of the AI providers ─────────────
export { useAgenticoSettings, AGENTICO_HASH, type AgenticoSettingsConfig, type AgenticoSettingsTab, type AgenticoPanelTab } from './presentation/AgenticoSettingsContext';
export { AgenticoSettingsModal } from './presentation/AgenticoSettingsModal';
export {
    AGENTICO_SETTING_KEYS,
    DEFAULT_AGENTICO_SETTINGS,
    effectiveSettings,
    shownSettings,
    browserSettingsStore,
    type AgenticoSettings,
    type AgenticoSettingKey,
    type AgenticoSettingsStore,
} from './domain/settings';
export {
    AgenticoProvider,
    useAgentico,
    ORCHESTRATOR_TASK_ID,
    type AgenticoScope,
    type AgenticoRoute,
    type AgenticoRoutingState,
    type AgenticoTask,
    type ComponentAnchor,
} from './presentation/AgenticoContext';
export {
    resolveAgenticoRoute,
    matchAgenticoPage,
    rulesOfferingSubagent,
    offerSubagentOn,
    FALLBACK_RULE_ID,
    subagentToolsOf,
    mergeAgenticoRouting,
    mergeAgenticoPageRules,
    diffAgenticoRouting,
    validateAgenticoRouting,
    compileRoutePattern,
    routePathOf,
    type AgenticoRouting,
    type AgenticoPageRule,
    type AgenticoFallbackPage,
    type AgenticoPageRuleWithOrigin,
    type AgenticoSubagentRouting,
    type AgenticoToolRouting,
    type AgenticoRoutingOrigin,
    type AgenticoRoutingChanges,
    type AgenticoRoutingStore,
    type AgenticoPageMatch,
    type AgenticoRouteMatch,
    type AgenticoRoutingIssue,
    type AgenticoRoutingIssueCode,
} from './domain/routing';
export { useAgent, type AgentActivityEntry, type AgentConversation, type UseAgentResult } from './presentation/useAgent';
export { useAgenticoPageContext } from './presentation/useAgenticoPageContext';
export { useSubagentComponentContext } from './presentation/useSubagentComponentContext';
export {
    registerSubagentReports,
    getSubagentReport,
    type EditableReportModule,
    type SubagentReportModule,
    type SubagentSelection,
} from './presentation/reports/subagentReportRegistry';
export { registerSubagentControls, getSubagentControls, type SubagentControls, type SubagentControlsProps, type UseSubagentControls } from './presentation/subagentControls';

// CR-024: the harness of the host
export {
    createHarnessExecutor,
    HarnessChatGone,
    harnessTranscript,
    runHostTool,
    appDefault,
    type AgenticoHarness,
    type AgenticoHarnessTool,
    type AgenticoHarnessTurn,
    type HarnessExecutorOptions,
    type HostToolLabels,
    type HostToolTurn,
} from './domain/harness';
export { useAgenticoHarness } from './presentation/harnessContext';
// CR-091: the agent chats of a package as chats of Agentico
export { createAgentChatExecutor, type AgentChatExecutorOptions } from './backend/agentChatExecutor';
export { agentChatFirstMessage, AGENT_CHAT_ID, AGENT_CHAT_NAME, type AgentChatAction, type AgentChatSendBody } from './domain/agentChat';
export { useSubagentDefinition } from './presentation/agentChatDefinition';
// CR-036: the views of the activity log, the review queue and the overview
export { AgenticoActivityView, AgenticoReviewQueue, AgenticoOverview } from './presentation/AgenticoActivity';
export { AgenticoProjects, ORGANIZATION_TARGET, type AgenticoPlace } from './presentation/AgenticoProjects';
export type { OrganizationPlace, OrganizationPlacePatch, PlaceDefault } from './domain/organizationPlace';
// CR-065: the grouped model picker, for the apps (a pill, a form field, the groups of the Cloud).
export { ModelEffortPicker, ModelEffortPill, ModelEffortField, ModelEffortFormField, SEARCH_FROM, useEffortLabel, cloudModelGroups, useCloudModelGroups, cloudProviderLabel, cloudModelName, type ModelEffortPickerProps, type ModelEffortGroup, type ModelEffortModel, type ModelEffortWhere, type ModelEffortValue, type AgenticoEffort, type CloudModelGroupsOptions } from './presentation/ModelEffortPicker';
export { freshenCatalog, onCatalogFreshened } from './presentation/modelFreshness';
export { ChatModelPicker, chatModelGroups } from './presentation/ChatModelPicker';
export { AgenticoUpdatesMenu, useAgenticoUpdates, runnerUpdateOf, type AgenticoUpdate, type AgenticoUpdateOutcome } from './presentation/AgenticoUpdates';
export type { AgenticoCurrency } from './presentation/activityFormat';
export { AgenticoGuidelines, AgenticoGuidelinesTab } from './presentation/AgenticoGuidelines';

// CR-025: the browser side of the server of Agentico (`@llmnative/agentico/server`)
export {
    createAgenticoBackend,
    AgenticoBackendError,
    type AgenticoBackend,
    type AgenticoMcpAccessClient,
    type AgenticoPackagesClient,
    type AgenticoPackageLaunch,
    type AgenticoRunEvent,
    type AgenticoRunStreamItem,
    type AgenticoToolConfig,
    type AgenticoActivityClient,
    type AgenticoActivityFilter,
    type AgenticoActivityOverview,
    type AgenticoBudgetsView,
    type AgenticoAgentCard,
    type AgenticoBackendOptions,
    type AgenticoMe,
    type AgenticoMemory,
    type AgenticoMemoryCheck,
    type AgenticoMemoryNamespace,
    type AgenticoMemoryHit,
    type AgenticoNamespaceRow,
    type AgenticoProjectPlace,
    type AgenticoResolvedModels,
    type AgenticoUsable,
    type AgenticoProject,
    type AgenticoRunnerDefault,
    type AgenticoRole,
} from './backend/agenticoBackend';
// CR-052: who reaches the MCP server of the app (the page MCP).
export { mcpKeyExpired, mcpReach } from './domain/mcpAccess';
// CR-054: the packages of an app for its runners (declared here, brought to the runners by the server).
export type { MissingPackages, PackageInstalledOn, PackageRef, PackagesInstalled, PackageUsers, RunnerPackageItem, RunnerPackagesState } from './domain/runnerInstalled';
export type { AppWorkflow, AppWorkflows, AppWorkflowView, WorkflowOff } from './domain/appWorkflows';
export { activationKey, defineAgentPackage, defineGitHubIssuesPackage, defineToolPackage, defineWorkflowPackage, GITHUB_ISSUES, isActive, isGitHubIssues, MIGRATION_STEPS, switchOnEffects } from './domain/runnerPackages';
export type { AgentPackage, AppPackage, GitHubIssuesConnection, GitHubIssuesMigration, GitHubIssuesPackage, GitHubIssuesState, MigrationStep, PackageKind, PackageSyncReport, PackageView, PackagesState, ToolConfigField, ToolPackage, ToolRuntime, WorkflowPackage, WorkflowRuleName, WorkflowRulesPatch, WorkflowRulesState, WorkflowState, WorkflowTrigger, WebhookFollowed } from './domain/runnerPackages';
export type { McpAccessItems, McpAccessView, McpCatalog, McpClientKind, McpKeyInput, McpKeyView, McpPublicAccess } from './domain/mcpAccess';
