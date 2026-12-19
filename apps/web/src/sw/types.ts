// The few service worker types we use. The DOM library this project compiles against has no
// ServiceWorkerGlobalScope, and adding the WebWorker library would clash with it.

export interface ExtendableEvent extends Event {
  waitUntil(work: Promise<unknown>): void;
}
export interface FetchEvent extends ExtendableEvent {
  readonly request: Request;
  readonly preloadResponse: Promise<Response | undefined>;
  respondWith(response: Response | Promise<Response>): void;
}
export interface ExtendableMessageEvent extends ExtendableEvent {
  readonly data: unknown;
}
interface WindowClientLike {
  readonly url: string;
  navigate(url: string): Promise<unknown>;
}
export interface WorkerScope {
  readonly registration: ServiceWorkerRegistration & {
    navigationPreload?: { enable(): Promise<void> };
  };
  readonly clients: {
    claim(): Promise<void>;
    matchAll(options: { type: "window" }): Promise<WindowClientLike[]>;
  };
  skipWaiting(): Promise<void>;
  addEventListener(
    type: "install" | "activate",
    fn: (e: ExtendableEvent) => void,
  ): void;
  addEventListener(type: "fetch", fn: (e: FetchEvent) => void): void;
  addEventListener(
    type: "message",
    fn: (e: ExtendableMessageEvent) => void,
  ): void;
}

export const getScope = () => self as unknown as WorkerScope;
