// @vitest-environment happy-dom
// A rejected action (the network drops mid-submit, a stale action after a deploy) shows the generic error under
// its row instead of reaching the error boundary.
import { jobsMessages } from "@softure-ai/jobs";
import { JobsPanel, type JobsPanelAction } from "@softure-ai/jobs/ui";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const en = jobsMessages.en;

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

async function submitForm(element: Element): Promise<void> {
  const form = element.closest("form");
  if (form === null) throw new Error("The element is not inside a form");
  await act(async () => {
    fireEvent.submit(form);
    await Promise.resolve();
  });
}

describe("JobsPanel with a rejected action", () => {
  it("shows the generic error under the queue whose Run now rejected", async () => {
    const idle: JobsPanelAction = () => Promise.resolve({ status: "idle" });
    const actions = { runNow: () => Promise.reject(new TypeError("Failed to fetch")), retryJob: idle, cancelJob: idle, retrySyncItem: idle };
    const queue = { queue: "reports.daily", details: [], health: null, healthLabel: null, isScheduled: true };
    render(<JobsPanel queues={[queue]} jobs={[]} syncSources={[]} actions={actions} messages={en} />);
    await submitForm(screen.getByRole("button", { name: en.queues.runNow }));
    expect(screen.getByRole("alert").textContent).toBe(en.errors.unexpected);
    expect(console.error).toHaveBeenCalled();
  });
});
