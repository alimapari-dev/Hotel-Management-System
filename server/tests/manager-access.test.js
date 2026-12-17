import assert from "node:assert/strict";
import { test } from "node:test";
import issueRoutes from "../src/routes/issueRoutes.js";
import diningRoutes from "../src/routes/diningRoutes.js";
import { ticketAction } from "../../client/src/utils/ticketWorkflow.js";

function roleAccess(router, method, path, role) {
  const route = router.stack.find((layer) => layer.route?.path === path && layer.route.methods[method]).route;
  let result;
  const response = { status(code) { result = code; return this; }, json() {} };
  route.stack[1].handle({ user: { role } }, response, () => { result = 200; });
  return result;
}

test("managers can inspect and assign tickets but cannot create or progress them", () => {
  assert.equal(roleAccess(issueRoutes, "get", "/", "admin"), 200);
  assert.equal(roleAccess(issueRoutes, "get", "/assignees", "admin"), 200);
  assert.equal(roleAccess(issueRoutes, "patch", "/:id", "admin"), 200);
  assert.equal(roleAccess(issueRoutes, "post", "/", "admin"), 403);
  assert.equal(roleAccess(issueRoutes, "patch", "/:id/status", "admin"), 403);
  for (const role of ["frontdesk", "housekeeping", "maintenance", "super_admin"]) {
    assert.equal(roleAccess(issueRoutes, "patch", "/:id/status", role), 200);
  }
  assert.equal(roleAccess(issueRoutes, "post", "/", "guest_stay"), 200);
});

test("managers observe dining while chefs and owners retain kitchen controls", () => {
  for (const path of ["/menus", "/preorders", "/preorders/:id"]) {
    assert.equal(roleAccess(diningRoutes, "get", path, "admin"), 200);
  }
  for (const [method, path] of [["put", "/menus"], ["patch", "/menus/:id/publish"], ["patch", "/preorders/:id"]]) {
    assert.equal(roleAccess(diningRoutes, method, path, "admin"), 403);
    assert.equal(roleAccess(diningRoutes, method, path, "chef"), 200);
    assert.equal(roleAccess(diningRoutes, method, path, "super_admin"), 200);
  }
});

test("staff can claim team tickets and advance assigned work; managers only monitor", () => {
  const worker = { id: "staff-1", role: "housekeeping" };
  const ticket = { status: "open", assignedTeam: "housekeeping" };
  assert.deepEqual(ticketAction(ticket, worker, false), ["assigned", "Assign to me"]);
  assert.equal(ticketAction(ticket, { id: "manager-1", role: "admin" }, true), null);
  assert.equal(ticketAction(ticket, { ...worker, role: "frontdesk" }, false), null);
  assert.deepEqual(ticketAction({ ...ticket, assignedTo: worker.id, status: "in_progress" }, worker, false), ["resolved", "Resolve"]);
  assert.equal(ticketAction({ ...ticket, assignedTo: "staff-2" }, worker, false), null);
});
