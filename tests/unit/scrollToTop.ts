// The earlier sessions of a chat load when the person scrolls up to the top of the panel (no button): an
// IntersectionObserver that jsdom lacks, and a way to scroll up to what it watches.
import { act } from '@testing-library/react';

type Watch = { callback: IntersectionObserverCallback; root: Element | null; targets: Set<Element> };
const watches = new Set<Watch>();

class WatchStub {
    private readonly watch: Watch;
    constructor(callback: IntersectionObserverCallback, options?: IntersectionObserverInit) {
        this.watch = { callback, root: (options?.root as Element | null) ?? null, targets: new Set() };
        watches.add(this.watch);
    }
    observe(target: Element) { this.watch.targets.add(target); }
    unobserve(target: Element) { this.watch.targets.delete(target); }
    disconnect() { watches.delete(this.watch); }
    takeRecords() { return []; }
}
(globalThis as { IntersectionObserver?: unknown }).IntersectionObserver = WatchStub;

/** Scrolls the panel up until the top is in view: the session before loads. */
export async function scrollToTop() {
    for (const watch of [...watches]) {
        if (!watch.targets.size) continue;
        const root = watch.root as HTMLElement | null;
        if (root) {
            // Up from where it was: a scroll the person did, not the panel growing.
            Object.defineProperty(root, 'scrollTop', { configurable: true, get: () => -1, set: () => {} });
            root.dispatchEvent(new Event('scroll'));
            delete (root as { scrollTop?: number }).scrollTop;
        }
        const entries = [...watch.targets].map((target) => ({ target, isIntersecting: true }) as unknown as IntersectionObserverEntry);
        await act(async () => { watch.callback(entries, watch as unknown as IntersectionObserver); });
    }
}

/** Whether there is a session before still to load. */
export const moreToLoad = () => [...watches].some((watch) => watch.targets.size > 0);
