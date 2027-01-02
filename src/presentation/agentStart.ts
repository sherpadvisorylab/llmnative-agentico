// CR-086: a chat that starts with a sub agent the app gives the params of (its `slashStart`, or `newChat`): when the agent
// takes its models from the runner (`executor.modelChoice`, CR-085), the composer that starts it offers them, with the
// model and effort its project chose for it first, as the chat with it does.
import { useContext, useEffect, useMemo, useState } from 'react';
import type { AgentExecutorModel } from '../domain/agentDefinition';
import type { AgentEffort } from '../domain/projectModels';
import { findSubagentManifest, type NewChatStart } from '../domain/subagentRegistry';
import { appDefault } from '../domain/harness';
import { AgenticoProjectHarnessContext, useAgenticoHarness } from './harnessContext';

type AgentStart = NewChatStart & { subagentId: string; label: string };

/** The project of the app a chat with this agent is about: the one the app says, else `modelProject` of its params. */
export function startProject(start: AgentStart): string | undefined {
    if (start.project) return start.project;
    const manifest = findSubagentManifest(start.subagentId);
    if (!manifest?.definition.modelProject) return undefined;
    try {
        return manifest.definition.modelProject(manifest.toParams(start.start('').params)) || undefined;
    } catch {
        return undefined;
    }
}

export interface AgentModelChoice {
    models: AgentExecutorModel[];
    /** The model the first turn runs with: the one picked, else the project's for the agent, else the app's default for it (CR-107), else the runner's. */
    model: string;
    setModel: (model: string) => void;
    reasoning: AgentEffort | undefined;
    setReasoning: (reasoning: AgentEffort | undefined) => void;
}

/** The models of the runner for the agent a chat starts with, when it has `executor.modelChoice`; null otherwise. */
export function useAgentModelChoice(start: AgentStart | null): AgentModelChoice | null {
    const chatHarness = useAgenticoHarness();
    const projectHarness = useContext(AgenticoProjectHarnessContext);
    const manifest = start ? findSubagentManifest(start.subagentId) : undefined;
    const definition = manifest?.definition;
    const harness = definition?.executor?.modelChoice ? chatHarness ?? (definition.modelProject ? projectHarness : null) : null;
    const agent = harness && start ? start.subagentId : undefined;
    // Once per agent (and project the app says): `start('')` may make an id.
    const project = useMemo(() => (harness && start ? startProject(start) : undefined), [harness, start?.subagentId, start?.project]); // eslint-disable-line react-hooks/exhaustive-deps
    // What the person picked, for this agent only: another agent starts from its own default.
    const [picked, setPicked] = useState<{ agent: string; model?: string; reasoning?: AgentEffort; reasoningSet?: boolean } | null>(null);
    const [resolved, setResolved] = useState<{ key: string; model?: string; reasoning?: AgentEffort } | null>(null);
    const key = agent ? `${agent}|${project ?? ''}` : '';
    useEffect(() => {
        if (!harness || !agent) return undefined;
        let live = true;
        if (project && harness.resolveFor) {
            harness.resolveFor(project, agent).then(
                (choice) => { if (live) setResolved({ key, ...(choice?.model ? { model: choice.model } : {}), ...(choice?.reasoning ? { reasoning: choice.reasoning } : {}) }); },
                () => { if (live) setResolved({ key }); },
            );
        } else {
            const choice = harness.choiceFor?.(agent);
            setResolved({ key, ...(choice?.model ? { model: choice.model } : {}), ...(choice?.reasoning ? { reasoning: choice.reasoning } : {}) });
        }
        return () => { live = false; };
    }, [harness, agent, project, key]);
    if (!harness || !agent) return null;
    const own = picked?.agent === agent ? picked : null;
    const fromProject = resolved?.key === key ? resolved : null;
    const fromApp = appDefault(harness, manifest?.defaults);
    return {
        models: harness.models(),
        model: own?.model ?? fromProject?.model ?? fromApp?.model ?? harness.defaultModel?.() ?? '',
        setModel: (model) => setPicked({ ...(own ?? {}), agent, model }),
        reasoning: own?.reasoningSet ? own.reasoning : fromProject?.reasoning ?? fromApp?.reasoning,
        setReasoning: (reasoning) => setPicked({ ...(own ?? {}), agent, reasoning, reasoningSet: true }),
    };
}
