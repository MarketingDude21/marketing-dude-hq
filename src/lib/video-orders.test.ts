import { describe, expect, it } from "vitest";
import {
  LONG_TAKE_SECONDS,
  MAX_ORDERS_PER_DAY,
  MAX_TAKE_BYTES,
  MAX_TAKES,
  SHORT_TAKE_SECONDS,
  TUS_CHUNK_BYTES,
  UPLOAD_RETRY_DELAYS_MS,
  adminOrderChange,
  canAddTake,
  clientCanSeeFinishedVideo,
  clientOrderDecision,
  clientOrderRows,
  clientOrderStatusLabel,
  clientOrderStep,
  ownedBy,
  pathBelongsToAgent,
  planOrder,
  recordingPath,
  scriptRecordingStatus,
  takeCapSeconds,
  takeClock,
  takeProblem,
} from "./video-orders";

const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";
const NOW = "2027-01-05T12:00:00.000Z";

describe("take limit and length caps", () => {
  it("allows up to 3 takes per order", () => {
    expect(MAX_TAKES).toBe(3);
    expect(canAddTake(0)).toBe(true);
    expect(canAddTake(2)).toBe(true);
    expect(canAddTake(3)).toBe(false);
  });

  it("caps a short take at 90 seconds and long-form at 6 minutes", () => {
    expect(SHORT_TAKE_SECONDS).toBe(90);
    expect(LONG_TAKE_SECONDS).toBe(360);
    expect(takeCapSeconds("short")).toBe(90);
    expect(takeCapSeconds("long")).toBe(360);
  });

  it("warns 10 seconds before the cap and stops at it", () => {
    expect(takeClock(79, "short")).toEqual({ remaining: 11, warn: false, stop: false });
    expect(takeClock(80, "short")).toEqual({ remaining: 10, warn: true, stop: false });
    expect(takeClock(90, "short")).toEqual({ remaining: 0, warn: false, stop: true });
    expect(takeClock(90, "long").stop).toBe(false);
    expect(takeClock(350, "long").warn).toBe(true);
    expect(takeClock(360, "long").stop).toBe(true);
  });

  it("refuses takes over 500 MB, over 6 minutes, empty, or not video", () => {
    expect(MAX_TAKE_BYTES).toBe(500 * 1024 * 1024);
    expect(takeProblem({ sizeBytes: MAX_TAKE_BYTES, durationSeconds: 90, mimeType: "video/mp4" })).toBeNull();
    expect(takeProblem({ sizeBytes: MAX_TAKE_BYTES + 1, durationSeconds: 90 })).toMatch(/500 MB/);
    expect(takeProblem({ sizeBytes: 1000, durationSeconds: 361 })).toBeNull();
    expect(takeProblem({ sizeBytes: 1000, durationSeconds: 400 })).toMatch(/6 minutes/);
    expect(takeProblem({ sizeBytes: 0 })).toMatch(/empty/);
    expect(takeProblem({ sizeBytes: 1000, mimeType: "image/png" })).toMatch(/not a video/);
    // Some phones report no length at all; that is not a reason to refuse.
    expect(takeProblem({ sizeBytes: 1000, durationSeconds: null })).toBeNull();
    expect(takeProblem({ sizeBytes: 1000, durationSeconds: Infinity })).toBeNull();
  });

  it("uploads in 6 MB chunks with growing waits", () => {
    expect(TUS_CHUNK_BYTES).toBe(6 * 1024 * 1024);
    expect(UPLOAD_RETRY_DELAYS_MS).toEqual([0, 3000, 5000, 10000, 20000]);
  });
});

describe("order idempotency", () => {
  const uploaded = { upload_status: "uploaded", agent_id: A };

  it("creates an order once a chosen take is confirmed uploaded", () => {
    expect(planOrder({ agentId: A, existing: null, chosenTakes: [uploaded], ordersToday: 0 })).toEqual({ action: "create" });
  });

  it("returns the same order when Send is pressed again for the same submission", () => {
    const again = planOrder({ agentId: A, existing: { id: "order-1", agent_id: A }, chosenTakes: [uploaded], ordersToday: 0 });
    expect(again).toEqual({ action: "reuse", orderId: "order-1" });
    // Even at the daily limit, a retry of an order that exists is not refused.
    expect(planOrder({ agentId: A, existing: { id: "order-1", agent_id: A }, chosenTakes: [], ordersToday: MAX_ORDERS_PER_DAY })).toEqual({
      action: "reuse",
      orderId: "order-1",
    });
  });

  it("needs 1 to 3 chosen takes, all uploaded", () => {
    expect(planOrder({ agentId: A, existing: null, chosenTakes: [], ordersToday: 0 }).action).toBe("reject");
    expect(planOrder({ agentId: A, existing: null, chosenTakes: [uploaded, uploaded, uploaded], ordersToday: 0 }).action).toBe("create");
    expect(planOrder({ agentId: A, existing: null, chosenTakes: [uploaded, uploaded, uploaded, uploaded], ordersToday: 0 }).action).toBe("reject");
    expect(
      planOrder({ agentId: A, existing: null, chosenTakes: [uploaded, { upload_status: "uploading", agent_id: A }], ordersToday: 0 }).action,
    ).toBe("reject");
  });

  it("limits a client to 10 new orders a day", () => {
    expect(planOrder({ agentId: A, existing: null, chosenTakes: [uploaded], ordersToday: 9 }).action).toBe("create");
    expect(planOrder({ agentId: A, existing: null, chosenTakes: [uploaded], ordersToday: 10 }).action).toBe("reject");
  });
});

describe("access checks", () => {
  it("a review token cannot reach another client's order or file", () => {
    const order = { id: "o", agent_id: B };
    expect(() => ownedBy(order, A)).toThrow("We couldn't find that video.");
    expect(() => ownedBy(null, A)).toThrow();
    expect(ownedBy(order, B)).toBe(order);
  });

  it("another client's submission or takes never become this client's order", () => {
    expect(planOrder({ agentId: A, existing: { id: "o", agent_id: B }, chosenTakes: [], ordersToday: 0 }).action).toBe("reject");
    expect(
      planOrder({ agentId: A, existing: null, chosenTakes: [{ upload_status: "uploaded", agent_id: B }], ordersToday: 0 }).action,
    ).toBe("reject");
  });

  it("stores every file under its own client's folder", () => {
    const path = recordingPath(A, "sub", "file", "take-2", "video/webm;codecs=vp9");
    expect(path).toBe(`${A}/sub/file-take-2.webm`);
    expect(recordingPath(A, "sub", "file", "take-1", "video/mp4")).toBe(`${A}/sub/file-take-1.mp4`);
    expect(pathBelongsToAgent(path, A)).toBe(true);
    expect(pathBelongsToAgent(path, B)).toBe(false);
    expect(pathBelongsToAgent(`${A}/../${B}/x.mp4`, A)).toBe(false);
  });

  it("a client cannot approve or request changes on a video they cannot see", () => {
    const hidden = { status: "awaiting_approval", approved_at: null, editor_notes: null };
    expect(() => clientOrderDecision(hidden, "approve", "", "2027-01-05")).toThrow();
    expect(() => clientOrderDecision(hidden, "changes", "shorter", "2027-01-05")).toThrow();
  });
});

describe("finished video hidden until admin approval", () => {
  const fresh = { status: "new", approved_at: null, started_at: null };

  it("is hidden while the team works, uploads, and marks it ready", () => {
    expect(clientCanSeeFinishedVideo(fresh)).toBe(false);
    const working = { ...fresh, ...adminOrderChange(fresh, "in_progress", false, NOW) };
    expect(working.status).toBe("in_progress");
    expect(working.started_at).toBe(NOW);
    expect(clientCanSeeFinishedVideo(working)).toBe(false);

    const ready = adminOrderChange(working, "ready_for_review", true, NOW);
    expect(ready).toEqual({ status: "awaiting_approval", approved_at: null });
    expect(clientCanSeeFinishedVideo({ status: ready.status, approved_at: null })).toBe(false);
  });

  it("cannot be marked ready or approved without a finished video", () => {
    expect(() => adminOrderChange(fresh, "ready_for_review", false, NOW)).toThrow(/Upload the finished video/);
    expect(() => adminOrderChange({ ...fresh, status: "awaiting_approval" }, "approve_for_client", false, NOW)).toThrow();
  });

  it("shows only after Approve for client, which records approved_at", () => {
    const waiting = { status: "awaiting_approval", approved_at: null, started_at: NOW };
    const approved = adminOrderChange(waiting, "approve_for_client", true, NOW);
    expect(approved).toEqual({ status: "ready_for_review", approved_at: NOW });
    expect(clientCanSeeFinishedVideo({ status: "ready_for_review", approved_at: NOW })).toBe(true);
    // The status alone is never enough.
    expect(clientCanSeeFinishedVideo({ status: "ready_for_review", approved_at: null })).toBe(false);
    expect(clientCanSeeFinishedVideo({ status: "delivered", approved_at: null })).toBe(false);
  });

  it("cannot skip approval: approve needs awaiting_approval, delivered needs approval", () => {
    expect(() => adminOrderChange({ ...fresh, status: "in_progress" }, "approve_for_client", true, NOW)).toThrow();
    expect(() => adminOrderChange({ ...fresh, status: "awaiting_approval" }, "delivered", true, NOW)).toThrow(/Approve the finished video/);
    expect(adminOrderChange({ status: "approved", approved_at: NOW, started_at: NOW }, "delivered", true, NOW)).toEqual({
      status: "delivered",
      delivered_at: NOW,
    });
  });

  it("a re-edit marked ready is hidden again until approved again", () => {
    const changed = { status: "changes_requested", approved_at: NOW, started_at: NOW };
    const ready = adminOrderChange(changed, "ready_for_review", true, NOW);
    expect(ready.approved_at).toBeNull();
    expect(clientCanSeeFinishedVideo({ status: ready.status, approved_at: ready.approved_at ?? null })).toBe(false);
  });

  it("a change request saves the client's note in editor notes", () => {
    const visible = { status: "ready_for_review", approved_at: NOW, editor_notes: "Trim the intro" };
    expect(clientOrderDecision(visible, "approve", "", "2027-01-05")).toEqual({ status: "approved" });
    expect(clientOrderDecision(visible, "changes", " Make it shorter ", "2027-01-05")).toEqual({
      status: "changes_requested",
      editor_notes: "Trim the intro\n\nClient change request (2027-01-05): Make it shorter",
    });
    expect(() => clientOrderDecision(visible, "changes", "  ", "2027-01-05")).toThrow(/what to change/);
  });

  it("labels each script for the picker", () => {
    expect(scriptRecordingStatus([])).toBe("Not recorded yet");
    expect(scriptRecordingStatus([{ status: "cancelled", approved_at: null }])).toBe("Not recorded yet");
    expect(scriptRecordingStatus([{ status: "new", approved_at: null }])).toBe("Sent to editor");
    expect(scriptRecordingStatus([{ status: "awaiting_approval", approved_at: null }])).toBe("Sent to editor");
    expect(scriptRecordingStatus([{ status: "ready_for_review", approved_at: NOW }])).toBe("Ready for review");
  });
});

describe("the client's own orders", () => {
  const row = (id: string, agent_id: string, status: string, approved_at: string | null, created_at: string) => ({
    id,
    agent_id,
    order_number: 1000 + Number(id),
    source_post_id: null,
    status,
    approved_at,
    created_at,
  });

  it("lists only that client's orders, newest first", () => {
    const rows = clientOrderRows(
      [row("1", A, "new", null, "2027-01-01T00:00:00Z"), row("2", B, "approved", NOW, "2027-01-02T00:00:00Z"), row("3", A, "in_progress", null, "2027-01-03T00:00:00Z")],
      A,
      () => "Script",
    );
    expect(rows.map((r) => r.id)).toEqual(["3", "1"]);
    expect(rows.map((r) => r.status)).toEqual(["Being edited", "Sent to editor"]);
  });

  it("puts each status in plain words, and never says ready before an admin approved", () => {
    const label = (status: string, approved_at: string | null = null) => clientOrderStatusLabel({ status, approved_at });
    expect(label("new")).toBe("Sent to editor");
    expect(label("notified")).toBe("Sent to editor");
    expect(label("in_progress")).toBe("Being edited");
    expect(label("awaiting_approval")).toBe("Waiting for approval");
    expect(label("ready_for_review", NOW)).toBe("Ready for review");
    expect(label("ready_for_review", null)).toBe("Waiting for approval");
    expect(label("changes_requested", NOW)).toBe("Changes requested");
    expect(label("approved", NOW)).toBe("Approved");
  });

  it("shows three dots, and lights Ready only after an admin approved the edit", () => {
    const step = (status: string, approved_at: string | null = null) => clientOrderStep({ status, approved_at });
    expect(step("new")).toBe(1);
    expect(step("notified")).toBe(1);
    expect(step("in_progress")).toBe(2);
    // The team finished, but Mike has not approved it for the client yet.
    expect(step("awaiting_approval")).toBe(2);
    expect(step("ready_for_review", null)).toBe(2);
    expect(step("ready_for_review", NOW)).toBe(3);
    expect(step("approved", NOW)).toBe(3);
    expect(step("delivered", NOW)).toBe(3);
    expect(step("changes_requested", NOW)).toBe(2);
    expect(step("cancelled", NOW)).toBe(0);
  });
});
