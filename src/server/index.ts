// `@llmnative/agentico/server` (CR-025): the server of Agentico, pure Node. Connections of the AI providers, runners,
// memories and projects of a host, behind one `handle(Request)`; the host gives who asks and where it keeps data and
// secrets. No React and no browser API here.
export { createAgenticoServer, runnerChoicesOf, scopeOf } from './server';
export type { AgenticoScope, AgenticoServer, AgenticoServerOptions } from './server';
export type { AgenticoAppIdentity, AgenticoIdentity, AgenticoKnownProject, AgenticoKnownTenant, AgenticoLegacyIdentity, AgenticoRecords, AgenticoRecordsQuery, AgenticoRole, AgenticoSecrets } from './ports';
export { memoryNamespace, organizationId, projectKey, inOrganization, APP_ID, ORGANIZATION_ID, PROJECT_REF, namespaceOf, inProject, tenantOf, PROJECT_ID, TENANT_ID, NamespaceError } from './namespace';
export { memoryStores, fileStores, queryRecords, applyRecordsQuery } from './stores';
export { createConnections, defaultAdapterFactory, CONNECTIONS } from './connections';
export type { AdapterFactory, Connections, ConnectionsSnapshot, ConnectionResult } from './connections';
export { createFleet, FleetError, normalizeRunnerUrl, NAMESPACE_KEY_PERMISSIONS, RUNNERS, NAMESPACES } from './runners';
export type { Fleet, RunnerEntry, RunnerRecord, NamespaceRecord, RunnerDefault, RunnerConnection, RunnerTarget } from './runners';
export { createMemories, MemoryError, MEMORIES, administers } from './memories';
export type { Memories, MemoryEntry, MemoryCheck, MemoryHit, MemoryRecord, MemoryViewer } from './memories';
export { migrateAgenticoNamespaces } from './migrate';
// CR-035: the executor of the declarative agents, through the one contract.
export { AGENT_RUNS, boundedInput, createAgentRunner, createToolGate, envelopeSchema } from './agents';
export type { AgentCodeExecutor, AgentCodeOutcome, AgentModelPort, AgentRunHooks, AgentRunner, AgentRunnerDeps, AgentServerTool, AgentToolGate } from './agents';
export { AGENTS, AgentRegistryError, createAgentRegistry } from './agentRegistry';
export type { AgentCode, AgentEntry, AgentRegistry, AgentScope, AgentViewer } from './agentRegistry';
export { AGENT_SCHEMA_KEYWORDS, agentSchemaError, checkAgentSchema, toAgentSchema, type AgentSchema } from '../domain/agentSchema';
export { agentSpecContent, agentSpecHash, agentFingerprint, canonicalJson, checkAgentSpec, DEFAULT_ENVELOPE } from '../domain/agentSpec';
export type { AgentSpec, AgentSpecCommand, AgentDefaults, AgentEnvelope, AgentTrigger } from '../domain/agentSpec';
export type { AgentAttempt, AgentCaller, AgentPaidBy, AgentRun, AgentRunContext, AgentRunError, AgentRunRequest, AgentRunStatus, AgentRunUsage, AgentRunnerRef, AgentWrite } from '../domain/agentRun';
export type { AgenticoMigration, AgenticoMigrationOptions, MemoryMove, NamespaceMove } from './migrate';
export { ACTIVITY, ALERTS, BUDGETS, CORRECTIONS, GUIDELINES, MODELS, PROPOSALS, REVIEWS, REVIEWER_AGENT, AgentActivityError, createActivity, reviewerCard } from './activity';
export type { AgentActivityFilter, AgentActivityLog, AgentActivityOptions, AgentActivityViewer } from './activity';
export { dayOf, fallbackRates, inputSimilarity, learningScope, learningSections, monthOf, monthlySpend, paidByKey, pickExamples, priceOf, projectBudgetKey, runCost } from '../domain/agentActivity';
export type { AgentActivity, AgentAlert, AgentAlertKind, AgentBudgets, AgentCorrection, AgentGuidelines, AgentModelPrice, AgentPricing, AgentProposal, AgentProposalStatus, AgentReview, AgentReviewStatus } from '../domain/agentActivity';
export { agenticoLearningPromptsEn, agenticoLearningPromptsIt, type AgenticoLearningPrompts } from '../domain/prompts';
export { createConnectionsModelPort, splitModelReference, type ConnectionsModelPortOptions } from './modelPort';
export { CHATS, ROUTING, SETTINGS, PersonalError, cleanSettings, createPersonal, type Personal } from './personal';
export { importFromHost, type AgenticoHostImport, type AgenticoHostImportReport } from './importFromHost';
// CR-052: the accesses of the MCP server of an app (public, keys kept by their fingerprint).
export { MCP_ACCESS, MCP_KEY_PREFIX, createMcpAccess, mcpKeyHash, type McpAccess } from './mcpAccess';
export { McpAccessError, cleanMcpKeyInput, cleanMcpPublic, mcpKeyExpired, mcpReach, publicReaders } from '../domain/mcpAccess';
export type { McpAccessItems, McpAccessView, McpClientKind, McpKeyInput, McpKeyView, McpPublicAccess } from '../domain/mcpAccess';
// CR-053: the MCP endpoint of an app (JSON-RPC over HTTP), at `<basePath>/mcp` with the option `mcpApp`.
export { MCP_COMMAND_SEPARATOR, MCP_PROTOCOL_VERSIONS, agentWrites, createMcpEndpoint, type McpEndpoint } from './mcpEndpoint';
export type { McpCatalog } from '../domain/mcpAccess';
// CR-054: the packages of the app on its runners (runner 2.7): declared, packed, brought to the runners, switched on per organization.
export { AGENT_CHATS, PACKAGE_ACTIVATION, PACKAGE_SYNC, PROJECT_CONFIGS, PROJECT_NAME, PackagesError, WORKFLOW_SYNC, checkProjectConfig, choiceContext, createPackages, notifySecret, type AgenticoPackages } from './packages';
export type { AgentChatClient, AgentChatMessage, AgentChatRecord, AgentChatStart, AgentChatsMoved, ProjectConfigRecord } from './packages';
export { agentChatRoute, readSendBody, type AgentChatPrepared, type AgentChatRequestInfo, type AgentChatsHooks, type AgentChatTurn } from './agentChatRoute';
export { agentChatFirstMessage, type AgentChatAction, type AgentChatSendBody } from '../domain/agentChat';
export { digestOf, packPackage, tarOf } from './packing';
export { mcpPackageId, type McpRemotePackages } from './mcpEndpoint';
export type { AppWorkflow, AppWorkflows, AppWorkflowView, WorkflowOff } from '../domain/appWorkflows';
export { activationKey, agentPackageOf, checkPackage, defineAgentPackage, defineGitHubIssuesPackage, defineToolPackage, defineWorkflowPackage, envelopeOf, GITHUB_ISSUES, GITHUB_ISSUES_AGENT, GITHUB_ISSUES_WEBHOOK, isGitHubIssues, MIGRATION_STEPS, isActive, isCron, needsToolFields, packageFiles, packageName, packageVersion, PACKAGE_MAX_BYTES, PACKAGE_MAX_FILES, TOOL_CONNECTIONS, TOOL_FIELDS_RUNNER, versionAtLeast } from '../domain/runnerPackages';
export type { AgentPackage, AgentSkillFiles, AppPackage, GitHubIssuesConnection, GitHubIssuesMigration, GitHubIssuesPackage, GitHubIssuesState, MigrationStep, PackageKind, PackageSyncReport, PackageView, PackagesState, ToolConfigField, ToolConnection, ToolPackage, ToolRuntime, WorkflowPackage, WorkflowState, WorkflowTrigger, WebhookFollowed } from '../domain/runnerPackages';
