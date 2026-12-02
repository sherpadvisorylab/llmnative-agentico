import '@testing-library/jest-dom/vitest';
import { afterEach } from 'vitest';

// What a test remembers in the browser (the model picked last, the models of the runner) never reaches the next one.
afterEach(() => {
    try {
        globalThis.localStorage?.clear();
    } catch {
        // A test without a browser.
    }
});
