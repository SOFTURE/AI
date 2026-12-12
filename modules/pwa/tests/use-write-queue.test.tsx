// @vitest-environment happy-dom
// The write queue hook: sends what was kept on mount and when the network returns, sends at once when online, and
// shows pending and refused entries for the UI.
import { useWriteQueue, type PendingWrite, type WriteQueueEnvironment, type WriteSendOutcome } from "@softure-ai/pwa/react";
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

interface Note {
  readonly text: string;
}

type Send = (entry: PendingWrite<Note>) => Promise<WriteSendOutcome>;

let isOnline = true;
let stored = new Map<string, string>();
let nextId = 0;

const environment: Partial<WriteQueueEnvironment> = {
  getStorage: () => ({
    getItem: (key) => stored.get(key) ?? null,
    setItem: (key, value) => {
      stored.set(key, value);
    },
    removeItem: (key) => {
      stored.delete(key);
    },
  }),
  getLocks: () => null,
  isOnline: () => isOnline,
  createId: () => {
    nextId += 1;
    return `note-${nextId}`;
  },
  onError: () => undefined,
};

function setOnline(value: boolean): void {
  isOnline = value;
  window.dispatchEvent(new Event(value ? "online" : "offline"));
}

let enqueueNote: (text: string) => void = () => undefined;

function Notes({ send }: { send: Send }) {
  const queue = useWriteQueue<Note>({ name: "notes", send, environment });
  enqueueNote = (text) => {
    queue.enqueue({ text });
  };
  return (
    <ul>
      {queue.pending.map((entry) => (
        <li key={entry.id}>pending {entry.payload.text}</li>
      ))}
      {queue.refused.map((entry) => (
        <li key={entry.id}>
          refused {entry.payload.text}: {entry.reason}
        </li>
      ))}
    </ul>
  );
}

async function settle(): Promise<void> {
  await act(async () => {
    for (let turn = 0; turn < 10; turn += 1) await Promise.resolve();
  });
}

describe("useWriteQueue", () => {
  beforeEach(() => {
    stored = new Map();
    isOnline = true;
    Object.defineProperty(navigator, "onLine", { configurable: true, get: () => isOnline });
  });

  afterEach(() => {
    cleanup();
  });

  it("sends what an earlier visit kept as soon as it mounts online", async () => {
    stored.set(
      "notes:pwa-write-queue",
      JSON.stringify([{ status: "pending", id: "kept", payload: { text: "kept" }, createdAt: "2026-12-12T09:00:00.000Z" }]),
    );
    const send = vi.fn<Send>(() => Promise.resolve({ status: "sent" }));

    render(<Notes send={send} />);
    await settle();

    expect(send.mock.calls.map(([entry]) => entry.id)).toEqual(["kept"]);
    expect(stored.has("notes:pwa-write-queue")).toBe(false);
    expect(screen.queryByText("pending kept")).toBeNull();
  });

  it("keeps a note added offline and sends it once when the network returns", async () => {
    setOnline(false);
    const send = vi.fn<Send>(() => Promise.resolve({ status: "sent" }));
    render(<Notes send={send} />);

    act(() => enqueueNote("taxi"));
    await settle();
    expect(screen.getByText("pending taxi")).toBeTruthy();
    expect(send).not.toHaveBeenCalled();

    act(() => setOnline(true));
    await settle();

    expect(send).toHaveBeenCalledTimes(1);
    expect(screen.queryByText("pending taxi")).toBeNull();
  });

  it("sends a note at once when online and shows a refused one", async () => {
    const send = vi.fn<Send>(() => Promise.resolve({ status: "refused", reason: "too_long" }));
    render(<Notes send={send} />);

    act(() => enqueueNote("x".repeat(3)));
    await settle();

    expect(send).toHaveBeenCalledTimes(1);
    expect(screen.getByText("refused xxx: too_long")).toBeTruthy();
  });

  it("uses the latest send", async () => {
    setOnline(false);
    const first = vi.fn<Send>(() => Promise.resolve({ status: "sent" }));
    const latest = vi.fn<Send>(() => Promise.resolve({ status: "sent" }));
    const shown = render(<Notes send={first} />);
    act(() => enqueueNote("bus"));
    shown.rerender(<Notes send={latest} />);

    act(() => setOnline(true));
    await settle();

    expect(first).not.toHaveBeenCalled();
    expect(latest).toHaveBeenCalledTimes(1);
  });
});
