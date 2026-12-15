import { createHash } from "node:crypto";
import mongoose from "mongoose";
import { routeWrittenRequest } from "../services/guestRequestRouting.js";
import { GuestMap } from "../models/GuestMap.js";
import Issue, { ISSUE_STATUSES } from "../models/Issue.js";
import IssueCatalog, { ISSUE_SEVERITIES, RESPONSIBLE_TEAMS } from "../models/IssueCatalog.js";
import Room from "../models/Room.js";
import User from "../models/User.js";
import { recordActivity } from "../utils/activityFeed.js";
import { recordAudit } from "../utils/permissions.js";
import { emitStayEvent } from "../utils/socketEmitter.js";
import { guestIssue } from "../utils/guestResponses.js";
import { issuePhoto } from "../utils/rasterImage.js";
import { isValidDateYYYYMMDD } from "../utils/hotelTime.js";
import {
  availableForAssignment, issueLocation, issueSLAPolicy, issueTiming, managesIssues, servesTeam, workerTeams,
} from "../utils/issueOperations.js";

export const issueStatusLabels = {
  open: "Reported", accepted: "Accepted", assigned: "Staff Assigned",
  on_the_way: "On the Way", in_progress: "In Progress", resolved: "Resolved",
};
const issuePopulates = [
  { path: "room", select: "name floor status kind buildingId" },
  { path: "catalogEntry", select: "category issue severity responsibleTeam timeLimitMinutes" },
  { path: "assignedTo", select: "name role department availability" },
];
const idOf = (value) => value?._id || value;
const isAssignee = (issue, user) => String(idOf(issue.assignedTo)) === user.id;
const canSeeWork = (issue, user) => servesTeam(user, issue.assignedTeam) &&
  (!issue.assignedTo || isAssignee(issue, user));
const trimmed = (value) => typeof value === "string" ? value.trim() : "";

function staffIssue(issue, timing) {
  const { _id, ticketCode, __v, category, issue: title, note, imageUrl, room, amenity, status, severity, priority,
    assignedTeam, assignedTo, assignedToName, createdAt, acceptedAt, assignedAt, assignmentAcceptedAt, resolvedAt,
    resolutionDurationMs, guestResolution } = issue;
  return {
    _id, ticketCode, __v, category, issue: title, note, imageUrl, room, amenity, status, severity, priority,
    assignedTeam, assignedTo, assignedToName, createdAt, acceptedAt, assignedAt, assignmentAcceptedAt, resolvedAt,
    resolutionDurationMs, guestResolution, isGuestReport: Boolean(issue.stay), location: issueLocation(issue), ...timing,
    history: issue.history.map(({ status, timestamp, action, durationMs }) => ({ status, timestamp, action, durationMs })),
  };
}

function managerIssue(issue, timing) {
  return { ...issue, location: issueLocation(issue), ...timing };
}

function notifyIssue(io, issue, data, event, { guestProgress = false, previousQueue } = {}) {
  io?.to("ticket-managers").emit(event, data);
  io?.to("ticket-dispatch").emit("issue:queue_changed");
  const queue = issue.assignedTo ? "ticket-user:" + idOf(issue.assignedTo) + ":" + issue.assignedTeam : "ticket-team:" + issue.assignedTeam;
  io?.to(queue).emit(event, staffIssue(issue, issueTiming(issue)));
  if (previousQueue && previousQueue !== queue) io?.to(previousQueue).emit("issue:queue_changed");
  if (issue.room) io?.to("operations-map").emit("issue:map_changed");
  if (guestProgress) emitStayEvent(io, issue.stay, event, guestIssue(issue));
}

function queueFor(issue) {
  return issue.assignedTo ? "ticket-user:" + issue.assignedTo + ":" + issue.assignedTeam : "ticket-team:" + issue.assignedTeam;
}

async function publishIssue(req, issue, event, guestProgress, previousQueue) {
  await issue.populate(issuePopulates);
  const data = managerIssue(issue.toJSON(), issueTiming(issue));
  const io = req.app.get("io");
  notifyIssue(io, issue, data, event, { guestProgress, previousQueue });
  await recordActivity(io, {
    type: event.replace(":", "_"),
    roomId: idOf(issue.room), ticketId: issue.id, severity: issue.severity,
    message: [data.location.name, data.ticketCode, issueStatusLabels[issue.status]].filter(Boolean).join(" · "),
  });
  return data;
}

function track(issue, user, note, guestProgress = false, action, timestamp = new Date()) {
  issue.history.push({
    status: issue.status, actorName: user.name, actorRole: user.role, note, timestamp, action,
    ...(issue.status === "resolved" && issue.resolutionDurationMs != null && action !== "details_edited" ? { durationMs: issue.resolutionDurationMs } : {}),
    ...(guestProgress && issue.stay ? { guestEventId: new mongoose.Types.ObjectId() } : {}),
  });
}

function mutationError(res, error) {
  if (error.name === "VersionError" || error.name === "DocumentNotFoundError") {
    return res.status(409).json({ error: "This ticket has changed. Refresh and try again." });
  }
  return res.status(500).json({ error: "Could not save or read the ticket." });
}

export async function listIssues(req, res) {
  try {
    const user = req.user;
    const guest = user.role === "guest_stay";
    const manager = managesIssues(user) && req.operationsPermissions?.has("ops.tickets.read");
    const map = !guest && req.query.view === "map";
    const dispatch = user.role === "frontdesk" && req.operationsPermissions?.has("ops.tickets.read") &&
      req.operationsPermissions.has("ops.tickets.assign") && (map || req.query.view === "dispatch");
    const filter = {};
    if (guest) filter.stay = user.stayId;
    if (req.query.room) {
      if (guest && String(req.query.room) !== user.roomId) return res.status(403).json({ error: "Access denied for other rooms." });
      if (!mongoose.isValidObjectId(req.query.room)) return res.status(400).json({ error: "Invalid room id." });
      filter.room = req.query.room;
    }

    if (dispatch) {
      // Active requests need dispatch across teams. Retain only the usual
      // personal/team scope for historical work.
      filter.$or = [{ status: { $ne: "resolved" } },
        { assignedTeam: "frontdesk", assignedTo: { $in: [null, user.id] } }];
    } else if (!guest && !manager && !map) {
      filter.assignedTeam = { $in: workerTeams(user) };
      filter.$or = [{ assignedTo: null }, { assignedTo: user.id }];
    }
    if (map) filter.room = filter.room || { $type: "objectId" };
    if (map || req.query.activeOnly === "true") filter.status = { $ne: "resolved" };
    else if (ISSUE_STATUSES.includes(req.query.status)) filter.status = req.query.status;

    if (!guest && req.query.team) {
      const teams = String(req.query.team).split(",").map((item) => item.trim()).filter(Boolean);
      if (teams.length) filter.assignedTeam = { $in: filter.assignedTeam ? teams.filter((team) => workerTeams(user).includes(team)) : teams };
    }
    if (!guest && req.query.assignedTo && mongoose.isValidObjectId(req.query.assignedTo)) filter.assignedTo = req.query.assignedTo;
    if (ISSUE_SEVERITIES.includes(req.query.priority)) filter.severity = req.query.priority;
    if (req.query.category) filter.category = String(req.query.category).trim();
    if (trimmed(req.query.topic)) filter.issue = trimmed(req.query.topic);
    if (isValidDateYYYYMMDD(req.query.date)) {
      filter.createdAt = { $gte: new Date(req.query.date + "T00:00:00Z"), $lte: new Date(req.query.date + "T23:59:59.999Z") };
    }

    const query = Issue.find(filter).populate(issuePopulates).sort({ createdAt: -1 });
    if (guest || !manager) query.select("-internalNotes -resolutionNotes -reportedBy");
    if (guest || map) query.select("-imageUrl");
    const [issues, policy] = await Promise.all([query.lean(), issueSLAPolicy()]);
    const floor = trimmed(req.query.floor);
    const selected = floor && Number.isFinite(Number(floor))
      ? issues.filter((issue) => issueLocation(issue).floor === Number(floor))
      : issues;

    return res.json(selected.map((issue) => {
      if (guest) return guestIssue(issue);
      const timing = issueTiming(issue, policy.defaultMinutes);
      if (manager) return managerIssue(issue, timing);
      if (dispatch || (req.operationsPermissions?.has("ops.tickets.read") && canSeeWork(issue, user))) return staffIssue(issue, timing);
      return {
        _id: issue._id, room: issue.room, status: issue.status, severity: issue.severity,
        issue: "Active service ticket", startedAt: timing.startedAt, redacted: true,
      };
    }));
  } catch (error) {
    return mutationError(res, error);
  }
}

const submissionPattern = /^[a-zA-Z0-9-]{16,100}$/;
const writtenFields = new Set(["title", "description", "imageUrl", "submissionKey", "facilityId", "facilityFloor", "catalogEntryId", "amenity"]);

export function createOrUpdateIssue(req, res) {
  return persistRequest(req, res, false);
}

export function createWrittenRequest(req, res) {
  const body = req.body;
  if (!body || typeof body !== "object" || Array.isArray(body) ||
    Object.keys(body).some((field) => !writtenFields.has(field))) {
    return res.status(400).json({ error: "Send request content and an optional configured facility or amenity." });
  }
  return persistRequest(req, res, true);
}

async function publishedLocation(facilityId, floor) {
  const map = await GuestMap.findOne({
    floor, publishedAt: { $type: "date" }, "publicMap.places._id": facilityId,
  }).select("floor publicMap.label publicMap.places").lean();
  const place = map?.publicMap.places.find((point) => String(point._id) === String(facilityId));
  return place ? { kind: "facility", facilityId, floor: map.floor, name: place.name, details: place.location || map.publicMap.label } : null;
}

async function persistRequest(req, res, written) {
  const body = req.body || {};
  const guest = req.user.role === "guest_stay";
  const submittedRoom = body.roomId || body.room;
  const roomId = guest ? req.user.roomId : submittedRoom;
  const stay = guest ? req.user.stayId : null;
  const catalogEntryId = body.catalogEntryId ?? body.catalogEntry;
  const amenity = trimmed(body.amenity);
  const note = trimmed(written ? body.description : body.note);
  const title = trimmed(body.title);
  const { submissionKey, facilityId, facilityFloor, imageUrl: photo } = body;
  const facility = facilityId !== undefined || facilityFloor !== undefined;

  if (guest && ((submittedRoom && String(submittedRoom) !== roomId) || (body.stayId && String(body.stayId) !== stay))) {
    return res.status(403).json({ error: "You can only report issues for your own stay." });
  }
  if (facility && (!guest || typeof facilityId !== "string" || !mongoose.isValidObjectId(facilityId) ||
    !Number.isInteger(facilityFloor) || submittedRoom || amenity)) {
    return res.status(400).json({ error: "Select a published facility without a room or room amenity." });
  }
  if ((!facility && !mongoose.isValidObjectId(roomId)) ||
    ((!written || catalogEntryId !== undefined) && !mongoose.isValidObjectId(catalogEntryId))) {
    return res.status(400).json({ error: "Invalid room or request category." });
  }
  if (title.length > 120 || note.length > 2000 || (guest && !note) || (written && !title)) {
    return res.status(400).json({ error: "Enter a description up to 2,000 characters and a title up to 120 characters." });
  }
  if ((written || submissionKey !== undefined) && (!guest || typeof submissionKey !== "string" ||
    !submissionPattern.test(submissionKey))) {
    return res.status(400).json({ error: "Invalid submission key." });
  }
  if (photo !== undefined && (typeof photo !== "string" || photo.length > 2_796_260)) {
    return res.status(400).json({ error: "Attach a JPEG, PNG, or WebP photo up to 2 MB." });
  }

  const contents = [title, note, photo || ""];
  if (facility || catalogEntryId || amenity) contents.push(facilityId || null, facilityFloor ?? null, catalogEntryId || null, amenity);
  const fingerprint = submissionKey ? createHash("sha256").update(JSON.stringify(contents)).digest("hex") : undefined;
  function replay(issue) {
    const legacySameRoom = !written && !facility && issue.location?.kind !== "facility" &&
      String(issue.catalogEntry) === String(catalogEntryId) && issue.amenity === amenity;
    if (issue.submissionFingerprint ? fingerprint !== issue.submissionFingerprint : !legacySameRoom) {
      return res.status(409).json({ error: "This submission key was used for a different request." });
    }
    return res.json(guestIssue(issue));
  }

  try {
    if (submissionKey) {
      const retry = await Issue.findOne({ stay, submissionKey }).select("+submissionFingerprint");
      if (retry) return replay(retry);
    }
    const [roomOrPlace, catalogEntry, policy] = await Promise.all([
      facility ? publishedLocation(facilityId, facilityFloor) : Room.findById(roomId).lean(),
      catalogEntryId ? IssueCatalog.findById(catalogEntryId).lean() : routeWrittenRequest(title, note),
      issueSLAPolicy(),
    ]);
    if (!roomOrPlace) return res.status(404).json({ error: facility ? "This facility is no longer published." : "Room not found." });
    if (roomOrPlace.status === "maintenance" && !guest) return res.status(400).json({ error: "Room is under maintenance." });
    if (!catalogEntry?.active) {
      return res.status(catalogEntryId ? 400 : 503).json({ error: catalogEntryId
        ? "Selected issue is unavailable." : "General service routing is unavailable. Please contact the front desk." });
    }
    if (catalogEntry.allowsCustomTitle && (!title || !note)) return res.status(400).json({ error: "Enter a title and description." });
    if (amenity && !roomOrPlace.amenities.some((item) => item.type === amenity)) {
      return res.status(400).json({ error: "That amenity is unavailable in this room." });
    }
    let imageUrl;
    try {
      imageUrl = await issuePhoto(photo);
    } catch {
      return res.status(400).json({ error: "Attach a readable JPEG, PNG, or WebP photo up to 2 MB." });
    }

    const now = new Date();
    const issue = new Issue({
      ticketCode: "TKT-" + new mongoose.Types.ObjectId().toHexString().slice(-12).toUpperCase(),
      room: facility ? null : roomOrPlace._id,
      location: facility ? roomOrPlace : { kind: "room", name: roomOrPlace.name, floor: roomOrPlace.floor },
      stay, submissionKey, submissionFingerprint: fingerprint, amenity, catalogEntry: catalogEntry._id,
      slaTargetMinutes: catalogEntry.timeLimitMinutes ?? policy.defaultMinutes,
      category: catalogEntry.category, issue: (written || catalogEntry.allowsCustomTitle) ? title : catalogEntry.issue,
      severity: catalogEntry.severity, priority: catalogEntry.severity, status: "open",
      reportedBy: req.user.name, assignedTeam: catalogEntry.responsibleTeam, note, imageUrl, startedAt: now,
    });
    track(issue, req.user, "Ticket submitted", guest, "reported", now);
    try {
      await issue.save();
    } catch (error) {
      if (submissionKey && error.code === 11000) {
        const retry = await Issue.findOne({ stay, submissionKey }).select("+submissionFingerprint");
        if (retry) return replay(retry);
      }
      throw error;
    }
    const data = await publishIssue(req, issue, "issue:created", guest);
    return res.status(201).json(guest ? guestIssue(issue) : managesIssues(req.user) ? data : staffIssue(issue, issueTiming(issue)));
  } catch (error) {
    return mutationError(res, error);
  }
}

function acceptForAssignment(issue, actor, now) {
  if (issue.status !== "open") return;
  issue.acceptedAt = now;
  issue.status = "accepted";
  track(issue, actor, "Accepted for assignment", true, "accepted", now);
}

function assign(issue, staff, now) {
  issue.assignedTo = staff._id || staff.id;
  issue.assignedToName = staff.name;
  issue.assignedAt = now;
  issue.assignmentAcceptedAt = null;
  issue.status = "assigned";
}

function clearAssignment(issue) {
  issue.assignedTo = null;
  issue.assignedToName = "";
  issue.assignedAt = null;
  issue.assignmentAcceptedAt = null;
}

function resolve(issue, body, now) {
  issue.status = "resolved";
  issue.resolvedAt = now;
  issue.resolutionDurationMs = Math.max(0, now - (issue.startedAt || issue.createdAt || now));
  if (typeof body.resolutionNotes === "string") issue.resolutionNotes = body.resolutionNotes.trim();
  issue.guestResolution = trimmed(body.guestResolution).slice(0, 2000);
}

async function pinSLATarget(issue) {
  issue.startedAt ??= issue.createdAt;
  if (issue.slaTargetMinutes != null) return;
  const [entry, policy] = await Promise.all([
    IssueCatalog.findById(issue.catalogEntry).select("timeLimitMinutes").lean(), issueSLAPolicy(),
  ]);
  issue.slaTargetMinutes = entry?.timeLimitMinutes ?? policy.defaultMinutes;
}

async function auditTicket(req, issue, action, details, reason = "") {
  await recordAudit({
    req, actionType: action, resourceType: "Issue", resourceId: issue._id,
    summary: action.replaceAll("_", " ") + " · " + (issue.ticketCode || issue.id), reason, details,
  });
}

export async function updateIssueStatus(req, res) {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ error: "Invalid issue id." });
  const body = req.body || {};
  const next = body.status;
  if (!ISSUE_STATUSES.includes(next)) return res.status(400).json({ error: "Invalid issue status." });

  try {
    const issue = await Issue.findById(req.params.id);
    if (!issue) return res.status(404).json({ error: "Issue not found." });
    const user = req.user;
    const manager = managesIssues(user);
    if (!manager && !canSeeWork(issue, user)) return res.status(403).json({ error: "This ticket is outside your team or assigned to someone else." });
    if ((body.version !== undefined && body.version !== issue.__v) ||
      (body.expectedStatus && body.expectedStatus !== issue.status)) {
      return res.status(409).json({ error: "This ticket has changed. Refresh and try again." });
    }

    const now = new Date();
    const sameAssignee = isAssignee(issue, user);
    const assigned = Boolean(issue.assignedTo);
    const previous = issue.status;
    const previousQueue = queueFor(issue);
    let action = "progress";
    let publicChange = true;
    if (next === "open" && previous === "resolved") {
      if (!manager) return res.status(403).json({ error: "Only management can reopen a resolved ticket." });
      const reason = trimmed(body.reason);
      if (!reason || reason.length > 500) return res.status(400).json({ error: "Enter a reopen reason up to 500 characters." });
      if (issue.resolvedAt && issue.history.at(-1)?.durationMs == null) {
        issue.resolutionDurationMs ??= Math.max(0, issue.resolvedAt - (issue.startedAt || issue.createdAt || issue.resolvedAt));
        track(issue, user, "Prior resolution retained", false, "resolved", issue.resolvedAt);
      }
      clearAssignment(issue);
      issue.acceptedAt = null;
      issue.resolvedAt = null;
      issue.resolutionDurationMs = null;
      issue.guestResolution = "";
      issue.resolutionNotes = "";
      issue.status = "open";
      action = "reopened";
    } else if (next === "accepted" && (previous === "open" || (previous === "assigned" && !issue.acceptedAt))) {
      issue.acceptedAt = now;
      issue.status = assigned ? "assigned" : "accepted";
      if (sameAssignee) issue.assignmentAcceptedAt = now;
      action = "accepted";
    } else if (next === "accepted" && previous === "assigned" && sameAssignee && !issue.assignmentAcceptedAt) {
      issue.assignmentAcceptedAt = now;
      action = "assignment_accepted";
      publicChange = false;
    } else if (next === "assigned" && previous !== "resolved" && !assigned && servesTeam(user, issue.assignedTeam)) {
      if (!availableForAssignment(user)) return res.status(409).json({ error: "Set your availability to available before claiming work." });
      acceptForAssignment(issue, user, now);
      assign(issue, user, now);
      if (previous === "on_the_way" || previous === "in_progress") issue.status = previous;
      issue.acceptedAt ||= now;
      issue.assignmentAcceptedAt = now;
      action = "claimed";
    } else if (["on_the_way", "in_progress", "resolved"].includes(next)) {
      const expected = { on_the_way: "assigned", in_progress: "on_the_way", resolved: "in_progress" }[next];
      const staffShortcut = !issue.stay && manager && next === "resolved" && previous !== "resolved";
      const legacyInProgress = !issue.stay && !assigned && previous === "in_progress" && servesTeam(user, issue.assignedTeam) && next === "resolved";
      if (!sameAssignee && !staffShortcut && !legacyInProgress) {
        return res.status(403).json({ error: "Only the assigned staff member can update this stage." });
      }
      if (!staffShortcut && (previous !== expected || (next === "on_the_way" && !issue.acceptedAt))) {
        return res.status(409).json({ error: "Complete the previous stage before moving this ticket." });
      }
      if (next === "on_the_way") issue.assignmentAcceptedAt ||= now;
      if (next === "resolved") resolve(issue, body, now);
      else issue.status = next;
    } else {
      return res.status(409).json({ error: "That stage is unavailable for this ticket." });
    }

    await pinSLATarget(issue);
    track(issue, user, action === "reopened" ? trimmed(body.reason) : trimmed(body.note) || issueStatusLabels[issue.status],
      publicChange, action, now);
    await issue.save();
    const [data] = await Promise.all([
      publishIssue(req, issue, "issue:updated", publicChange, previousQueue),
      auditTicket(req, issue, "TICKET_" + action.toUpperCase(), { previous, status: issue.status }, action === "reopened" ? trimmed(body.reason) : ""),
    ]);
    return res.json(manager ? data : staffIssue(issue, issueTiming(issue)));
  } catch (error) {
    return mutationError(res, error);
  }
}

export async function updateIssueDetails(req, res) {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ error: "Invalid issue id." });
  const body = req.body || {};
  const desk = req.user.role === "frontdesk";
  if (desk && (!req.operationsPermissions.has("ops.tickets.assign") ||
      (body.assignedTeam === undefined && body.assignedTo === undefined) ||
      Object.keys(body).some(key => !["assignedTeam", "assignedTo", "version"].includes(key)))) {
    return res.status(403).json({ error: "Front desk can only change the team or assignee." });
  }
  if (["priority", "internalNotes", "resolutionNotes"].some((key) => body[key] !== undefined) &&
    !req.operationsPermissions?.has("ops.tickets.update")) return res.status(403).json({ error: "You cannot edit ticket details." });
  if (body.status !== undefined) return res.status(400).json({ error: "Use the ticket status action to change progress." });
  if (body.priority !== undefined && !ISSUE_SEVERITIES.includes(body.priority)) {
    return res.status(400).json({ error: "Invalid priority." });
  }

  try {
    const issue = await Issue.findById(req.params.id);
    if (!issue) return res.status(404).json({ error: "Issue not found." });
    if (body.version !== undefined && body.version !== issue.__v) {
      return res.status(409).json({ error: "This ticket has changed. Refresh and try again." });
    }
    const previousQueue = queueFor(issue);
    const previousAssignee = issue.assignedTo;
    if (desk && issue.status === "resolved") return res.status(409).json({ error: "This ticket is closed." });
    const team = body.assignedTeam ?? issue.assignedTeam;
    const changedTeam = team !== issue.assignedTeam;
    if (!RESPONSIBLE_TEAMS.includes(team)) return res.status(400).json({ error: "Select a valid team." });
    const assignmentChanged = body.assignedTo !== undefined &&
      String(body.assignedTo || "") !== String(issue.assignedTo || "");
    if ((assignmentChanged || changedTeam || body.priority !== undefined) && issue.status === "resolved") {
      return res.status(409).json({ error: "Reopen the ticket before changing its assignment, team, or priority." });
    }
    if (changedTeam && issue.assignedTo && !assignmentChanged) {
      return res.status(409).json({ error: "Release the current assignment or choose staff from the new team." });
    }
    if (assignmentChanged) {
      if ((issue.status === "open" || desk) && body.version === undefined) {
        return res.status(409).json({ error: "Refresh the ticket before assigning staff." });
      }
      if (!body.assignedTo) {
        clearAssignment(issue);
        issue.status = "accepted";
      } else {
        if (!mongoose.isValidObjectId(body.assignedTo)) return res.status(400).json({ error: "Invalid staff user." });
        const staff = await User.findById(body.assignedTo).select("name role department active availability");
        if (!staff || staff.active === false || !servesTeam(staff, team)) {
          return res.status(400).json({ error: "Choose active staff from the responsible team." });
        }
        if (!availableForAssignment(staff)) {
          return res.status(409).json({ error: "Choose a staff member marked available." });
        }
        const now = new Date();
        acceptForAssignment(issue, req.user, now);
        assign(issue, staff, now);
      }
    }

    issue.assignedTeam = team;
    if (body.priority !== undefined) issue.priority = issue.severity = body.priority;
    if (typeof body.internalNotes === "string") issue.internalNotes = body.internalNotes.trim().slice(0, 5000);
    if (typeof body.resolutionNotes === "string") issue.resolutionNotes = body.resolutionNotes.trim().slice(0, 5000);
    await pinSLATarget(issue);

    const action = assignmentChanged ? (issue.assignedTo ? "assigned" : "unassigned") : "details_edited";
    track(issue, req.user, assignmentChanged ? "Staff assignment updated" : "Ticket details updated", assignmentChanged, action);
    await issue.save();

    const [data] = await Promise.all([
      publishIssue(req, issue, "issue:updated", assignmentChanged, previousQueue),
      auditTicket(req, issue, body.overrideReason && req.user.role === "super_admin" ? "TICKET_OVERRIDDEN" : "TICKET_" + action.toUpperCase(), {
        previousAssignee, assignedTo: issue.assignedTo, team, priority: issue.priority,
        notesEdited: body.internalNotes !== undefined || body.resolutionNotes !== undefined,
      }, req.user.role === "super_admin" ? trimmed(body.overrideReason) : ""),
    ]);
    return res.json(desk ? staffIssue(issue, issueTiming(issue)) : data);
  } catch (error) {
    return mutationError(res, error);
  }
}

export async function escalateOverdueIssues(io) {
  try {
    const policy = await issueSLAPolicy();
    if (!policy.enabled) return;
    const issues = await Issue.find({ status: { $ne: "resolved" }, escalated: { $ne: true } }).populate(issuePopulates);
    const now = Date.now();
    for (const issue of issues) {
      const timing = issueTiming(issue, policy.defaultMinutes, now);
      if (!timing.overdue) continue;
      const level = ISSUE_SEVERITIES.indexOf(issue.severity) + 1;
      issue.slaTargetMinutes = timing.slaTargetMinutes;
      issue.severity = issue.priority = ISSUE_SEVERITIES[level] || "critical";
      issue.escalated = true;
      issue.escalatedAt = new Date(now);
      track(issue, { name: "Escalation Engine", role: "system" }, "SLA exceeded", false, "escalated");
      try {
        await issue.save();
      } catch (error) {
        if (error.name === "VersionError" || error.name === "DocumentNotFoundError") continue;
        throw error;
      }
      const data = managerIssue(issue.toJSON(), timing);
      notifyIssue(io, issue, data, "issue:updated");
      const message = data.location.name + ": " + (issue.ticketCode || "ticket") + " escalated to " + issue.severity;
      io?.to("ticket-managers").emit("issue:escalated", { issue: data, message });
      await recordActivity(io, {
        type: "issue_escalated", roomId: idOf(issue.room), ticketId: issue.id, severity: issue.severity, message,
      });
    }
  } catch (error) {
    console.error("Escalation check error:", error.message);
  }
}
