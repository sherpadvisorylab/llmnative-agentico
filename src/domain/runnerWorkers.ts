// #44 (runner 2.14): the workers of the machine of a runner — the agents of the runs of the workflows at work at once,
// every organization together, and the memory and the cores of each. What a machine suggests, and the checks of the
// values before they go to the runner (which checks them again).

/** What a runner says of its machine (`GET /v1/platform/status`): its memory, all of it and free now, and its cores. */
export type RunnerMachineInfo = { totalBytes: number; availableBytes: number; cpus: number };

export type RunnerWorkersValue = { maxRuns: number; agentMemory: string; agentCpus: number };

const GB = 1024 ** 3;
/** What a worker takes: the agent, its tools, a build or the tests of a repository, with room to spare. */
const WORKER_GB = 3;
/** Of the memory left free, what the workers may take: the rest stays for the peaks of the services. */
const WORKER_SHARE = 0.7;
/** The cores left to the system and the services of the machine. */
const SYSTEM_CPUS = 1;

/**
 * The workers a machine suggests: as many as its free memory holds (one each 3 GB, never more than its cores), each
 * with its share of that memory (whole GB, at least 3) and of the cores but one (in halves, at least half a core).
 * 12 GB with 8 free and 6 cores: two workers of 3 GB and 2.5 cores.
 */
export function suggestedWorkers(machine: RunnerMachineInfo): RunnerWorkersValue {
    const free = machine.availableBytes / GB;
    const maxRuns = Math.max(1, Math.min(machine.cpus, Math.floor(free / WORKER_GB)));
    const memory = Math.max(WORKER_GB, Math.floor((free * WORKER_SHARE) / maxRuns));
    const agentCpus = Math.max(0.5, Math.floor((Math.max(1, machine.cpus - SYSTEM_CPUS) / maxRuns) * 2) / 2);
    return { maxRuns, agentMemory: `${memory}g`, agentCpus };
}

/** A memory as Docker takes it: a whole number with m or g (`512m`, `3g`). */
export const WORKER_MEMORY = /^[1-9]\d{0,5}[mg]$/;

/** Whether the values are the runner's: workers 1-1000, a memory as Docker takes it, cores in halves 0.5-64. */
export function workersValid(value: { maxRuns?: number | null; agentMemory?: string | null; agentCpus?: number | null }): boolean {
    const { maxRuns, agentMemory, agentCpus } = value;
    if (maxRuns != null && !(Number.isInteger(maxRuns) && maxRuns >= 1 && maxRuns <= 1000)) return false;
    if (agentMemory != null && !WORKER_MEMORY.test(agentMemory)) return false;
    if (agentCpus != null && !(agentCpus >= 0.5 && agentCpus <= 64 && Number.isInteger(agentCpus * 2))) return false;
    return true;
}
