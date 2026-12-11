import Issue from "../models/Issue.js";
import IssueCatalog from "../models/IssueCatalog.js";
import Room from "../models/Room.js";
import Stay from "../models/Stay.js";

export async function getMyRoom(req, res) {
  try {
    const stay = await Stay.findOne({
      _id: req.user.stayId,
      active: true,
    });
    if (!stay) {
      return res.status(401).json({
        error: "Your stay has ended. Access code is no longer valid.",
      });
    }

    const [room, issues, catalog] = await Promise.all([
      Room.findById(stay.room),
      Issue.find({ room: stay.room })
        .populate("catalogEntry", "category issue severity responsibleTeam")
        .sort({ createdAt: -1 }),
      IssueCatalog.find({ active: true }).sort({ category: 1, issue: 1 }),
    ]);

    if (!room) {
      return res.status(404).json({ error: "Assigned room not found." });
    }

    return res.json({ stay, room, issues, catalog });
  } catch (error) {
    return res.status(500).json({ error: error.message || "Failed to load guest room." });
  }
}
