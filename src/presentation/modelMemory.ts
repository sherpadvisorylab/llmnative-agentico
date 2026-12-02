// The model the person picked last, in this browser (one key for every chat: the choice follows the person from a
// chat to the next and across a reload). Of the AI catalog or of a harness (a runner); best effort, never fatal.
const SELECTED_MODEL_STORAGE_KEY = 'llmnative-cms.selectedAIModel';

export function readStoredModel(): string {
    try {
        return localStorage.getItem(SELECTED_MODEL_STORAGE_KEY) ?? '';
    } catch {
        return ''; // storage non disponibile (privacy mode, ecc.) — nessuna persistenza, non un errore fatale
    }
}

export function writeStoredModel(id: string): void {
    try {
        if (id) localStorage.setItem(SELECTED_MODEL_STORAGE_KEY, id);
        else localStorage.removeItem(SELECTED_MODEL_STORAGE_KEY);
    } catch {
        // idem — persistenza best-effort
    }
}

