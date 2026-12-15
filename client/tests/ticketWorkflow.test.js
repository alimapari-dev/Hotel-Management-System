import test from "node:test";
import assert from "node:assert/strict";
import { ticketAction } from "../src/utils/ticketWorkflow.js";

const worker = { id: "staff", role: "maintenance", department: "plumber" };
const ticket = { status: "open", assignedTeam: "plumber" };

test("staff can claim unassigned work in their team, including a new ticket", () => {
  for (const status of ["open", "accepted", "assigned"]) {
    assert.deepEqual(ticketAction({ ...ticket, status }, worker, false), ["assigned", "Assign to me"]);
  }
  assert.equal(ticketAction({ ...ticket, assignedTo: "other" }, worker, false), null);
  assert.equal(ticketAction({ ...ticket, status: "resolved" }, worker, false), null);
  assert.equal(ticketAction({ ...ticket, assignedTeam: "it" }, worker, false), null);
});

test("dispatch is separate from the assignee's progress actions", () => {
  const task = { ...ticket, status: "assigned", assignedTo: { _id: worker.id }, acceptedAt: 1 };
  assert.deepEqual(ticketAction(task, worker, false), ["accepted", "Accept assignment"]);
  assert.deepEqual(ticketAction({ ...task, assignmentAcceptedAt: 2 }, worker, false), ["on_the_way", "On the way"]);
  assert.equal(ticketAction(task, { id: "desk", role: "frontdesk" }, false), null);
  assert.deepEqual(ticketAction(ticket, { id: "manager", role: "admin" }, true), ["accepted", "Accept"]);
});
