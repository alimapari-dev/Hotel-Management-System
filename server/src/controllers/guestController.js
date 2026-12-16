import Issue from "../models/Issue.js";
import IssueCatalog from "../models/IssueCatalog.js";
import HotelSetting from "../models/HotelSetting.js";
import Room from "../models/Room.js";
import Stay from "../models/Stay.js";
import { guestIssue, guestRoomFields } from "../utils/guestResponses.js";
import { arrivalFor } from "../utils/arrivalPlans.js";

export async function getMyRoom(req, res) {
  try {
    const stay = await Stay.findOne({
      _id: req.user.stayId,
      active: true,
    }).select("guestName room checkIn active demoGuest").lean();
    if (!stay) {
      return res.status(401).json({
        error: "Your stay has ended. Access code is no longer valid.",
      });
    }

    const [room, issues, catalog, settings] = await Promise.all([
      Room.findById(stay.room).select(guestRoomFields).lean(),
      Issue.find({ stay: stay._id }).select("-imageUrl -internalNotes -resolutionNotes")
        .populate("assignedTo", "name").sort({ createdAt: -1 }).lean(),
      IssueCatalog.find({ active: true }).select("category issue active allowsCustomTitle").sort({ category: 1, issue: 1 }).lean(),
      HotelSetting.findOne({ key: "default" }, "hotelName").lean(),
    ]);

    if (!room) {
      return res.status(404).json({ error: "Assigned room not found." });
    }

    if (stay.demoGuest) room.arrival = arrivalFor(room);
    delete stay.demoGuest;
    return res.json({ stay, room, issues: issues.map(guestIssue), catalog, hotelName: settings?.hotelName || "" });
  } catch (error) {
    return res.status(500).json({ error: error.message || "Failed to load guest room." });
  }
}
