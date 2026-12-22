/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type RegisterOptions = {
  onNeedRefresh?: () => void;
  onNeedReload?: () => void;
  onRegisteredSW?: (url: string, registration: ServiceWorkerRegistration | undefined) => void;
  onRegisterError?: () => void;
};

type FakeWorker = ServiceWorker & { dispatch: (type: string) => void; state: ServiceWorkerState };
type FakeRegistration = ServiceWorkerRegistration & {
  dispatch: (type: string) => void;
  waiting: ServiceWorker | null;
  installing: ServiceWorker | null;
  update: ReturnType<typeof vi.fn>;
};

let captured: RegisterOptions | null = null;
const updateSW = vi.fn(async () => undefined);

vi.mock("virtual:pwa-register", () => ({
  registerSW: (options: RegisterOptions) => {
    captured = options;
    return updateSW;
  },
}));

function worker(state: ServiceWorkerState): FakeWorker {
  const listeners = new Map<string, Set<EventListener>>();
  return {
    state,
    addEventListener: (type: string, listener: EventListener) => {
      const set = listeners.get(type) ?? new Set();
      set.add(listener);
      listeners.set(type, set);
    },
    removeEventListener: (type: string, listener: EventListener) => {
      listeners.get(type)?.delete(listener);
    },
    dispatch: (type: string) => {
      for (const listener of listeners.get(type) ?? []) listener(new Event(type));
    },
  } as FakeWorker;
}

function registration(partial: Partial<FakeRegistration> = {}): FakeRegistration {
  const listeners = new Map<string, Set<EventListener>>();
  const update = partial.update ?? vi.fn(async () => undefined);
  return {
    waiting: null,
    installing: null,
    addEventListener: (type: string, listener: EventListener) => {
      const set = listeners.get(type) ?? new Set();
      set.add(listener);
      listeners.set(type, set);
    },
    removeEventListener: (type: string, listener: EventListener) => {
      listeners.get(type)?.delete(listener);
    },
    dispatch: (type: string) => {
      for (const listener of listeners.get(type) ?? []) listener(new Event(type));
    },
    ...partial,
    update,
  } as FakeRegistration;
}

function stubServiceWorker(reg: FakeRegistration | undefined): void {
  vi.stubGlobal("navigator", {
    serviceWorker: {
      getRegistration: async () => reg,
      addEventListener: (type: string, listener: EventListener) => {
        if (type === "controllerchange") listener(new Event("controllerchange"));
      },
    },
  });
}

async function loadRegister() {
  vi.resetModules();
  captured = null;
  return import("./register");
}

beforeEach(() => {
  updateSW.mockReset();
  sessionStorage.clear();
  Object.defineProperty(window, "location", {
    configurable: true,
    value: { reload: vi.fn() },
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("checkForPwaUpdate", () => {
  it("returns unavailable when the browser has no service worker", async () => {
    vi.stubGlobal("navigator", {});
    const { checkForPwaUpdate, isUpdateReady } = await loadRegister();
    await expect(checkForPwaUpdate()).resolves.toBe("unavailable");
    expect(isUpdateReady()).toBe(false);
  });

  it("returns ready immediately when a worker is already waiting", async () => {
    const waiting = worker("installed");
    const reg = registration({ waiting });
    stubServiceWorker(reg);
    const { checkForPwaUpdate, isUpdateReady } = await loadRegister();
    await expect(checkForPwaUpdate()).resolves.toBe("ready");
    expect(isUpdateReady()).toBe(true);
    expect(reg.update).not.toHaveBeenCalled();
  });

  it("asks the registration to update without using the visibility throttle", async () => {
    const reg = registration();
    stubServiceWorker(reg);
    vi.useFakeTimers();
    const { checkForPwaUpdate } = await loadRegister();
    const pending = checkForPwaUpdate();
    await vi.advanceTimersByTimeAsync(800);
    await expect(pending).resolves.toBe("current");
    expect(reg.update).toHaveBeenCalledTimes(1);
  });

  it("waits for a newly installing worker to reach installed", async () => {
    const installing = worker("installing");
    const reg = registration();
    reg.update = vi.fn(async () => {
      reg.installing = installing;
    });
    stubServiceWorker(reg);
    const { checkForPwaUpdate, isUpdateReady } = await loadRegister();
    const pending = checkForPwaUpdate();
    await vi.waitFor(() => expect(reg.installing).toBe(installing));
    installing.state = "installed";
    reg.waiting = installing;
    reg.installing = null;
    installing.dispatch("statechange");
    await expect(pending).resolves.toBe("ready");
    expect(isUpdateReady()).toBe(true);
  });
});

describe("applyPendingUpdate", () => {
  it("activates the waiting worker and reloads", async () => {
    stubServiceWorker(undefined);
    const { startPwaUpdates, applyPendingUpdate } = await loadRegister();
    startPwaUpdates();
    await applyPendingUpdate(5_000);
    expect(updateSW).toHaveBeenCalledWith(true);
    expect(window.location.reload).toHaveBeenCalledTimes(1);
  });

  it("does not reload the same build again", async () => {
    stubServiceWorker(undefined);
    const { startPwaUpdates, applyPendingUpdate } = await loadRegister();
    startPwaUpdates();
    await applyPendingUpdate(5_000);
    await applyPendingUpdate(5_000 + 20_000);
    expect(updateSW).toHaveBeenCalledTimes(1);
    expect(window.location.reload).toHaveBeenCalledTimes(1);
  });
});

describe("startPwaUpdates", () => {
  it("marks an already waiting worker as ready", async () => {
    stubServiceWorker(undefined);
    const { startPwaUpdates, isUpdateReady } = await loadRegister();
    startPwaUpdates();
    captured?.onRegisteredSW?.("/sw.js", registration({ waiting: worker("installed") }));
    expect(isUpdateReady()).toBe(true);
  });
});
