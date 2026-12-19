import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { createImageWorker, ImageError, type CompressResult } from "./index";
import type { WorkerRequest, WorkerResponse } from "./protocol";

const file = new Blob([new Uint8Array(8)], { type: "image/jpeg" });
const opts = { maxBytes: 1000 };
const result = { bytes: 1 } as CompressResult;

/** Stand-in worker: records messages and replies via `respond`, or never. */
class FakeWorker {
  onmessage: ((e: MessageEvent<WorkerResponse>) => void) | null = null;
  onerror: ((e: ErrorEvent) => void) | null = null;
  onmessageerror: (() => void) | null = null;
  posted: WorkerRequest[] = [];
  terminated = false;

  constructor(
    private respond?: (msg: WorkerRequest) => WorkerResponse | undefined,
  ) {}

  postMessage(msg: WorkerRequest) {
    this.posted.push(msg);
    const data = this.respond?.(msg);
    if (data) queueMicrotask(() => this.onmessage?.({ data } as MessageEvent));
  }

  terminate() {
    this.terminated = true;
  }
}

function fakeImageWorker(
  respond?: (msg: WorkerRequest) => WorkerResponse | undefined,
  timing = {},
) {
  const workers: FakeWorker[] = [];
  const image = createImageWorker({
    spawnWorker: () => {
      const w = new FakeWorker(respond);
      workers.push(w);
      return w as unknown as Worker;
    },
    ...timing,
  });
  return { image, workers };
}

const settle = (ms = 0) => new Promise((r) => setTimeout(r, ms));

describe("error codes", () => {
  test("without OffscreenCanvas (as in Bun) it runs on the main thread and reports unsupported_browser", async () => {
    const image = createImageWorker();
    const runs = [image.compress(file, opts), image.compress(file, opts)];
    for (const r of await Promise.allSettled(runs))
      expect(r).toMatchObject({ reason: { code: "unsupported_browser" } });
  });

  test("a real worker that can't draw hands the job to the main thread", async () => {
    const image = createImageWorker({
      spawnWorker: () =>
        new Worker(new URL("./worker.ts", import.meta.url), { type: "module" }),
    });
    try {
      const err = await image.compress(file, opts).catch((e: unknown) => e);
      expect(err).toBeInstanceOf(ImageError);
      expect(err).toMatchObject({ code: "unsupported_browser" });
    } finally {
      image.dispose();
    }
  });

  test("the worker's error code survives the boundary", async () => {
    const { image } = fakeImageWorker((msg) =>
      "cancel" in msg
        ? undefined
        : { id: msg.id, ok: false, code: "decode_failed", message: "bad file" },
    );
    const err = await image.compress(file, opts).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ImageError);
    expect(err).toMatchObject({ code: "decode_failed", message: "bad file" });
  });

  test("unsupported_browser from the worker switches later jobs to the main thread", async () => {
    const { image, workers } = fakeImageWorker((msg) =>
      "cancel" in msg
        ? undefined
        : { id: msg.id, ok: false, code: "unsupported_browser", message: "" },
    );
    const runs = [image.compress(file, opts), image.compress(file, opts)];
    for (const r of await Promise.allSettled(runs))
      expect(r).toMatchObject({ reason: { code: "unsupported_browser" } });
    expect(workers).toHaveLength(1);
    expect(workers[0]!.terminated).toBe(true);
    expect(workers[0]!.posted).toHaveLength(1);
  });
});

describe("watchdog", () => {
  test("a silent worker is killed, the job fails with timeout, and the queue moves on", async () => {
    let first = true;
    const { image, workers } = fakeImageWorker(
      (msg) => {
        if ("cancel" in msg) return undefined;
        if (first) return void (first = false);
        return { id: msg.id, ok: true, result };
      },
      { timeoutMs: 20 },
    );
    const hung = image.compress(file, opts);
    const queued = image.compress(file, opts);
    await expect(hung).rejects.toMatchObject({ code: "timeout" });
    expect(await queued).toBe(result);
    expect(workers).toHaveLength(2);
    expect(workers[0]!.terminated).toBe(true);
    image.dispose();
  });

  test("a worker that ignores cancel is killed after the grace period", async () => {
    const { image, workers } = fakeImageWorker(
      (msg) =>
        "cancel" in msg || msg.id === 1
          ? undefined
          : { id: msg.id, ok: true, result },
      { timeoutMs: 60_000, cancelGraceMs: 20 },
    );
    const ctrl = new AbortController();
    const cancelled = image.compress(file, opts, ctrl.signal);
    const queued = image.compress(file, opts);
    ctrl.abort();
    await expect(cancelled).rejects.toMatchObject({ name: "AbortError" });
    await settle(5);
    // Still within the grace period: the slot is held, nothing new is posted.
    expect(workers[0]!.posted.map((m) => m.id)).toEqual([1, 1]);
    expect(await queued).toBe(result);
    expect(workers[0]!.terminated).toBe(true);
    expect(workers[1]!.posted.map((m) => m.id)).toEqual([2]);
    image.dispose();
  });
});

test("abort and dispose reject with AbortError", async () => {
  const { image } = fakeImageWorker();
  await expect(
    image.compress(file, opts, AbortSignal.abort()),
  ).rejects.toMatchObject({ name: "AbortError" });

  const ctrl = new AbortController();
  const running = image.compress(file, opts);
  const queued = image.compress(file, opts, ctrl.signal);
  const pending = image.compress(file, opts);
  ctrl.abort();
  const queuedAborted = expect(queued).rejects.toMatchObject({
    name: "AbortError",
  });
  image.dispose();
  await Promise.all([
    queuedAborted,
    expect(running).rejects.toMatchObject({
      name: "AbortError",
      code: "aborted",
    }),
    expect(pending).rejects.toMatchObject({
      name: "AbortError",
      code: "aborted",
    }),
  ]);
});

test("a preview and a compress job share the queue, one at a time", async () => {
  const preview = {
    blob: file,
    width: 4000,
    height: 3000,
    previewSize: { width: 1600, height: 1200 },
    decodedSize: { width: 4000, height: 3000 },
  };
  const { image, workers } = fakeImageWorker();
  const w = () => workers[0]!;
  const shown = image.preview(file);
  const made = image.compress(file, opts);
  await settle();
  // Only the preview is posted until it answers.
  expect(w().posted).toEqual([{ id: 1, file, preview: true }]);
  w().onmessage?.({
    data: { id: 1, ok: true, result: preview },
  } as MessageEvent);
  expect(await shown).toEqual(preview);
  await settle();
  expect(w().posted[1]).toEqual({ id: 2, file, options: opts });
  w().onmessage?.({ data: { id: 2, ok: true, result } } as MessageEvent);
  expect(await made).toBe(result);
  image.dispose();
});

describe("preview abort", () => {
  test("a queued preview is dropped without reaching the worker", async () => {
    const { image, workers } = fakeImageWorker();
    const running = image.compress(file, opts);
    const ctrl = new AbortController();
    const queued = image.preview(file, ctrl.signal);
    ctrl.abort();
    await expect(queued).rejects.toMatchObject({ name: "AbortError" });
    await settle();
    expect(workers[0]!.posted.map((m) => m.id)).toEqual([1]);
    image.dispose();
    await running.catch(() => {});
  });

  test("a running preview is cancelled in the worker and frees the slot", async () => {
    const { image, workers } = fakeImageWorker((msg) =>
      "cancel" in msg
        ? { id: msg.id, ok: false, code: "aborted", message: "stopped" }
        : "preview" in msg
          ? undefined
          : { id: msg.id, ok: true, result },
    );
    const ctrl = new AbortController();
    const shown = image.preview(file, ctrl.signal);
    const next = image.compress(file, opts);
    await settle();
    ctrl.abort();
    await expect(shown).rejects.toMatchObject({ name: "AbortError" });
    expect(await next).toBe(result);
    expect(workers[0]!.posted).toEqual([
      { id: 1, file, preview: true },
      { id: 1, cancel: true },
      { id: 2, file, options: opts },
    ]);
    image.dispose();
  });
});

describe("idle worker", () => {
  const ok = (msg: WorkerRequest): WorkerResponse | undefined =>
    "cancel" in msg ? undefined : { id: msg.id, ok: true, result };

  // A page: window events (pagehide) and a document with a visibility state.
  const g = globalThis as Record<string, unknown>;
  const saved = {
    add: g["addEventListener"],
    remove: g["removeEventListener"],
    document: g["document"],
  };
  let win: EventTarget;
  let doc: EventTarget & { visibilityState: string };
  beforeEach(() => {
    win = new EventTarget();
    doc = Object.assign(new EventTarget(), { visibilityState: "visible" });
    g["addEventListener"] = win.addEventListener.bind(win);
    g["removeEventListener"] = win.removeEventListener.bind(win);
    g["document"] = doc;
  });
  afterEach(() => {
    g["addEventListener"] = saved.add;
    g["removeEventListener"] = saved.remove;
    g["document"] = saved.document;
  });

  test("the worker is terminated shortly after the last job, not before", async () => {
    const { image, workers } = fakeImageWorker(ok, { idleMs: 30 });
    await image.compress(file, opts);
    await settle(10);
    expect(workers[0]!.terminated).toBe(false);
    await settle(50);
    expect(workers[0]!.terminated).toBe(true);
    await image.compress(file, opts);
    expect(workers).toHaveLength(2);
    image.dispose();
  });

  test("a job before the timer fires keeps the same worker (never two at once)", async () => {
    const { image, workers } = fakeImageWorker(ok, { idleMs: 30 });
    await image.compress(file, opts);
    await settle(15);
    await image.compress(file, opts);
    await settle(15);
    expect(workers).toHaveLength(1);
    expect(workers[0]!.terminated).toBe(false);
    image.dispose();
  });

  test("pagehide terminates an idle worker at once", async () => {
    const { image, workers } = fakeImageWorker(ok, { idleMs: 60_000 });
    await image.compress(file, opts);
    win.dispatchEvent(new Event("pagehide"));
    expect(workers[0]!.terminated).toBe(true);
    image.dispose();
  });

  test("hiding the tab terminates an idle worker; showing it does not", async () => {
    const { image, workers } = fakeImageWorker(ok, { idleMs: 60_000 });
    await image.compress(file, opts);
    doc.dispatchEvent(new Event("visibilitychange"));
    expect(workers[0]!.terminated).toBe(false);
    doc.visibilityState = "hidden";
    doc.dispatchEvent(new Event("visibilitychange"));
    expect(workers[0]!.terminated).toBe(true);
    image.dispose();
  });

  test("a running job is left alone, and the worker goes when it finishes in a hidden tab", async () => {
    let answer: (() => void) | undefined;
    const { image, workers } = fakeImageWorker((msg) => {
      if ("cancel" in msg) return undefined;
      answer = () =>
        workers[0]!.onmessage?.({
          data: { id: msg.id, ok: true, result },
        } as MessageEvent);
      return undefined;
    });
    const job = image.compress(file, opts);
    doc.visibilityState = "hidden";
    doc.dispatchEvent(new Event("visibilitychange"));
    win.dispatchEvent(new Event("pagehide"));
    expect(workers[0]!.terminated).toBe(false);
    answer!();
    expect(await job).toBe(result);
    expect(workers[0]!.terminated).toBe(true);
    image.dispose();
  });

  test("dispose removes the page listeners", async () => {
    let added = 0;
    let removed = 0;
    g["addEventListener"] = () => added++;
    g["removeEventListener"] = () => removed++;
    const { image } = fakeImageWorker(ok);
    await image.compress(file, opts);
    image.dispose();
    expect(added).toBe(1);
    expect(removed).toBe(1);
  });
});
