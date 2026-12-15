import bcrypt from "bcrypt";
import mongoose from "mongoose";
import BuffetMenu from "./models/BuffetMenu.js";
import HotelSetting from "./models/HotelSetting.js";
import IssueCatalog from "./models/IssueCatalog.js";
import RolePermission from "./models/RolePermission.js";
import Room from "./models/Room.js";
import Stay from "./models/Stay.js";
import User from "./models/User.js";
import { getHotelNow } from "./utils/hotelTime.js";
import { DEFAULT_ROLE_PERMISSIONS } from "./utils/permissions.js";

export const SEED_USERS = [
  {
    name: "Hotel Owner (Super Admin)",
    email: "owner@hotel3d.local",
    password: "password123",
    role: "super_admin",
    department: "management",
  },
  {
    name: "Hotel Admin",
    email: "admin@hotel3d.local",
    password: "password123",
    role: "admin",
    department: "management",
  },
  {
    name: "Executive Chef",
    email: "chef@hotel3d.local",
    password: "password123",
    role: "chef",
    department: "kitchen",
  },
  {
    name: "Front Desk Staff",
    email: "frontdesk@hotel3d.local",
    password: "password123",
    role: "frontdesk",
    department: "frontdesk",
  },
  {
    name: "Housekeeping Staff",
    email: "housekeeping@hotel3d.local",
    password: "password123",
    role: "housekeeping",
    department: "housekeeping",
  },
  {
    name: "Maintenance Engineer",
    email: "maintenance@hotel3d.local",
    password: "password123",
    role: "maintenance",
    department: "maintenance",
  },
  {
    name: "IT & Wi-Fi Specialist",
    email: "it@hotel3d.local",
    password: "password123",
    role: "maintenance",
    department: "it",
  },
  {
    name: "Electrical Technician",
    email: "electrician@hotel3d.local",
    password: "password123",
    role: "maintenance",
    department: "electrician",
  },
  {
    name: "Plumbing Specialist",
    email: "plumber@hotel3d.local",
    password: "password123",
    role: "maintenance",
    department: "plumber",
  },
  {
    name: "Hotel Guest",
    email: "guest@hotel3d.local",
    password: "password123",
    role: "guest",
    department: "management",
  },
];

export const SEED_CATALOG = [
  // Power
  {
    category: "Power",
    issue: "no electricity",
    severity: "critical",
    responsibleTeam: "electrician",
    timeLimitMinutes: 15,
  },
  {
    category: "Power",
    issue: "socket not working",
    severity: "medium",
    responsibleTeam: "electrician",
    timeLimitMinutes: 45,
  },
  {
    category: "Power",
    issue: "light fused",
    severity: "low",
    responsibleTeam: "electrician",
    timeLimitMinutes: 60,
  },
  // Wi-Fi
  {
    category: "Wi-Fi",
    issue: "no signal",
    severity: "high",
    responsibleTeam: "it",
    timeLimitMinutes: 20,
  },
  {
    category: "Wi-Fi",
    issue: "slow",
    severity: "medium",
    responsibleTeam: "it",
    timeLimitMinutes: 45,
  },
  {
    category: "Wi-Fi",
    issue: "wrong password",
    severity: "low",
    responsibleTeam: "it",
    timeLimitMinutes: 15,
  },
  // Cleaning
  {
    category: "Cleaning",
    issue: "bed not made",
    severity: "low",
    responsibleTeam: "housekeeping",
    timeLimitMinutes: 30,
  },
  {
    category: "Cleaning",
    issue: "washroom dirty",
    severity: "high",
    responsibleTeam: "housekeeping",
    timeLimitMinutes: 20,
  },
  {
    category: "Cleaning",
    issue: "dust",
    severity: "low",
    responsibleTeam: "housekeeping",
    timeLimitMinutes: 45,
  },
  {
    category: "Cleaning",
    issue: "trash not removed",
    severity: "medium",
    responsibleTeam: "housekeeping",
    timeLimitMinutes: 25,
  },
  {
    category: "Cleaning",
    issue: "towels needed",
    severity: "low",
    responsibleTeam: "housekeeping",
    timeLimitMinutes: 20,
  },
  // Wardrobe
  {
    category: "Wardrobe",
    issue: "door stuck",
    severity: "medium",
    responsibleTeam: "maintenance",
    timeLimitMinutes: 60,
  },
  {
    category: "Wardrobe",
    issue: "no hangers",
    severity: "low",
    responsibleTeam: "housekeeping",
    timeLimitMinutes: 20,
  },
  {
    category: "Wardrobe",
    issue: "damaged",
    severity: "high",
    responsibleTeam: "maintenance",
    timeLimitMinutes: 90,
  },
  // AC
  {
    category: "AC",
    issue: "not cooling",
    severity: "high",
    responsibleTeam: "maintenance",
    timeLimitMinutes: 30,
  },
  {
    category: "AC",
    issue: "noisy",
    severity: "medium",
    responsibleTeam: "maintenance",
    timeLimitMinutes: 45,
  },
  {
    category: "AC",
    issue: "remote missing",
    severity: "low",
    responsibleTeam: "housekeeping",
    timeLimitMinutes: 20,
  },
  // Water
  {
    category: "Water",
    issue: "no hot water",
    severity: "high",
    responsibleTeam: "plumber",
    timeLimitMinutes: 30,
  },
  {
    category: "Water",
    issue: "leakage",
    severity: "critical",
    responsibleTeam: "plumber",
    timeLimitMinutes: 15,
  },
  {
    category: "Water",
    issue: "low pressure",
    severity: "medium",
    responsibleTeam: "plumber",
    timeLimitMinutes: 45,
  },
];

function buildTaggedWalls(points, types) {
  return points.map((pt, i) => {
    const nextIdx = (i + 1) % points.length;
    const next = points[nextIdx];
    return {
      fromIndex: i,
      toIndex: nextIdx,
      length: Number(Math.hypot(next.x - pt.x, next.y - pt.y).toFixed(4)),
      type: types[i] || "plain",
    };
  });
}

export const SEED_ROOMS = [
  {
    name: "Room 101",
    floor: 1,
    wallHeight: 3,
    status: "ready",
    points: [
      { x: 1, y: 1 },
      { x: 6, y: 1 },
      { x: 6, y: 5 },
      { x: 1, y: 5 },
    ],
    wallTypes: ["window", "washroom side", "door", "back side"],
    amenities: [
      { type: "bed", x: 2.5, y: 2.4, rotation: 0, status: "working" },
      { type: "TV", x: 4.8, y: 2.4, rotation: 90, status: "working" },
      { type: "AC", x: 3.5, y: 1.4, rotation: 0, status: "working" },
      { type: "WiFi router", x: 1.7, y: 4.3, rotation: 0, status: "working" },
      { type: "washroom unit", x: 5.2, y: 4.2, rotation: 0, status: "working" },
    ],
  },
  {
    // 5-sided pentagon suite
    name: "Room 102",
    floor: 1,
    wallHeight: 3,
    status: "occupied",
    points: [
      { x: 1, y: 1 },
      { x: 5.5, y: 1 },
      { x: 7, y: 3 },
      { x: 5.5, y: 5.5 },
      { x: 1, y: 5.5 },
    ],
    wallTypes: ["balcony side", "window", "window", "door", "washroom side"],
    amenities: [
      { type: "bed", x: 2.8, y: 3.2, rotation: 0, status: "working" },
      { type: "wardrobe", x: 1.6, y: 2.0, rotation: 90, status: "working" },
      { type: "minibar", x: 5.8, y: 3.0, rotation: 0, status: "working" },
      { type: "socket", x: 2.0, y: 4.8, rotation: 0, status: "working" },
      { type: "AC", x: 4.2, y: 1.5, rotation: 0, status: "working" },
    ],
  },
  {
    // L-shaped concave suite
    name: "Room 103",
    floor: 1,
    wallHeight: 3.2,
    status: "cleaning_requested",
    points: [
      { x: 1, y: 1 },
      { x: 7, y: 1 },
      { x: 7, y: 3.5 },
      { x: 4, y: 3.5 },
      { x: 4, y: 6.5 },
      { x: 1, y: 6.5 },
    ],
    wallTypes: [
      "window",
      "balcony side",
      "plain",
      "washroom side",
      "door",
      "back side",
    ],
    amenities: [
      { type: "bed", x: 5.2, y: 2.2, rotation: 0, status: "working" },
      { type: "TV", x: 2.2, y: 2.0, rotation: 0, status: "working" },
      { type: "washroom unit", x: 2.6, y: 5.4, rotation: 0, status: "working" },
      { type: "wardrobe", x: 1.7, y: 4.2, rotation: 0, status: "working" },
      { type: "WiFi router", x: 3.3, y: 2.8, rotation: 0, status: "working" },
    ],
  },
  {
    name: "Room 201",
    floor: 2,
    wallHeight: 3,
    status: "ready",
    points: [
      { x: 1, y: 1 },
      { x: 6.5, y: 1 },
      { x: 6.5, y: 5 },
      { x: 1, y: 5 },
    ],
    wallTypes: ["window", "balcony side", "door", "washroom side"],
    amenities: [
      { type: "bed", x: 2.7, y: 2.5, rotation: 0, status: "working" },
      { type: "AC", x: 3.8, y: 1.4, rotation: 0, status: "working" },
      { type: "TV", x: 5.4, y: 2.5, rotation: 90, status: "working" },
      { type: "WiFi router", x: 4.6, y: 4.2, rotation: 0, status: "working" },
      { type: "socket", x: 1.8, y: 4.2, rotation: 0, status: "working" },
      { type: "washroom unit", x: 1.8, y: 1.8, rotation: 0, status: "working" },
    ],
  },
  {
    name: "Room 202",
    floor: 2,
    wallHeight: 3,
    status: "cleaning_in_progress",
    points: [
      { x: 1, y: 1 },
      { x: 5.5, y: 1 },
      { x: 5.5, y: 4.8 },
      { x: 1, y: 4.8 },
    ],
    wallTypes: ["window", "plain", "door", "washroom side"],
    amenities: [
      { type: "bed", x: 2.6, y: 2.6, rotation: 0, status: "working" },
      { type: "minibar", x: 4.6, y: 1.8, rotation: 0, status: "working" },
      { type: "wardrobe", x: 4.6, y: 3.8, rotation: 0, status: "working" },
      { type: "AC", x: 3.2, y: 1.4, rotation: 0, status: "working" },
    ],
  },
  {
    name: "Room 203",
    floor: 2,
    wallHeight: 3,
    status: "do_not_disturb",
    points: [
      { x: 1, y: 1 },
      { x: 6, y: 1 },
      { x: 6, y: 4.8 },
      { x: 1, y: 4.8 },
    ],
    wallTypes: ["balcony side", "window", "door", "washroom side"],
    amenities: [
      { type: "bed", x: 2.6, y: 2.5, rotation: 0, status: "working" },
      { type: "TV", x: 5.0, y: 2.5, rotation: 90, status: "working" },
      { type: "WiFi router", x: 3.8, y: 4.1, rotation: 0, status: "working" },
      { type: "socket", x: 1.8, y: 4.0, rotation: 0, status: "working" },
    ],
  },
];

async function seed() {
  if (!process.env.MONGODB_URI) {
    throw new Error("Set MONGODB_URI in server/.env.");
  }

  await mongoose.connect(process.env.MONGODB_URI, {
    serverSelectionTimeoutMS: 5000,
  });

  for (const account of SEED_USERS) {
    const passwordHash = await bcrypt.hash(account.password, 10);
    await User.findOneAndUpdate(
      { email: account.email },
      {
        name: account.name,
        email: account.email,
        passwordHash,
        role: account.role,
        department: account.department || "management",
        active: true,
      },
      { upsert: true, new: true, setDefaultsOnInsert: true },
    );
    console.log(`Seeded ${account.role}: ${account.email}`);
  }

  for (const [role, cfg] of Object.entries(DEFAULT_ROLE_PERMISSIONS)) {
    await RolePermission.findOneAndUpdate(
      { role },
      {
        role,
        label: cfg.label,
        permissions: cfg.permissions,
        locked: cfg.locked,
      },
      { upsert: true, new: true, setDefaultsOnInsert: true },
    );
  }

  await HotelSetting.findOneAndUpdate(
    { key: "default" },
    {
      key: "default",
      hotelName: "Grand Horizon 3D Hotel",
      escalationEnabled: true,
      defaultSlaMinutes: 30,
      allowGuestCustomDining: true,
    },
    { upsert: true, new: true, setDefaultsOnInsert: true },
  );

  for (const item of SEED_CATALOG) {
    await IssueCatalog.findOneAndUpdate(
      { category: item.category, issue: item.issue },
      { ...item, active: true },
      { upsert: true, new: true, setDefaultsOnInsert: true },
    );
  }
  console.log(`Seeded ${SEED_CATALOG.length} issue catalog entries.`);

  for (const roomDef of SEED_ROOMS) {
    const walls = buildTaggedWalls(roomDef.points, roomDef.wallTypes);
    await Room.findOneAndUpdate(
      { name: roomDef.name },
      {
        name: roomDef.name,
        floor: roomDef.floor,
        wallHeight: roomDef.wallHeight,
        status: roomDef.status,
        points: roomDef.points,
        walls,
        amenities: roomDef.amenities,
      },
      { upsert: true, new: true, setDefaultsOnInsert: true },
    );
  }
  console.log(`Seeded ${SEED_ROOMS.length} hotel rooms across 2 floors.`);

  // Seed active demo stay for Room 201 (access code: 201VIP) so Dining / Guest Portal works immediately
  const room201 = await Room.findOne({ name: "Room 201" });
  if (room201) {
    const existingStay = await Stay.findOne({ room: room201._id, active: true });
    if (!existingStay) {
      await Stay.create({
        guestName: "Room 201 Guest",
        room: room201._id,
        checkIn: new Date(),
        accessCode: "201VIP",
        active: true,
      });
    }
    room201.status = "occupied";
    await room201.save();
    console.log("Seeded active stay in Room 201 (accessCode: 201VIP).");
  }

  // Seed today's Breakfast, Lunch, and Dinner buffet menus
  const { date: today } = getHotelNow();
  const SEED_MENUS = [
    {
      date: today,
      service: "breakfast",
      serviceStartTime: "07:00",
      serviceEndTime: "10:30",
      preorderCutoffTime: "10:00",
      availableSlots: ["07:30", "08:00", "08:30", "09:00", "09:30", "10:00"],
      published: true,
      publishedAt: new Date(),
      updatedBy: "Executive Chef",
      dishes: [
        {
          name: "Masala Dosa & Sambar",
          dietary: "veg",
          description: "Crispy rice-lentil crepe with coconut chutney.",
          allergens: "Mustard",
        },
        {
          name: "Berry Oatmeal Bowl",
          dietary: "veg",
          description: "Rolled oats with seasonal berries and honey.",
          allergens: "Oats",
        },
        {
          name: "Scrambled Eggs & Chicken Sausage",
          dietary: "non_veg",
          description: "Free-range eggs with grilled herb chicken sausage.",
          allergens: "Eggs",
        },
      ],
    },
    {
      date: today,
      service: "lunch",
      serviceStartTime: "12:00",
      serviceEndTime: "15:00",
      preorderCutoffTime: "14:30",
      availableSlots: ["12:30", "13:00", "13:30", "14:00", "14:30"],
      published: true,
      publishedAt: new Date(),
      updatedBy: "Executive Chef",
      dishes: [
        {
          name: "Dal Makhani & Jeera Rice",
          dietary: "veg",
          description: "Slow-simmered black lentils with cumin basmati rice.",
          allergens: "Dairy",
        },
        {
          name: "Grilled Herb Chicken",
          dietary: "non_veg",
          description: "Roasted chicken breast with garlic mashed potatoes.",
          allergens: "Dairy",
        },
        {
          name: "Coastal Fish Curry",
          dietary: "non_veg",
          description: "Spiced coconut fish curry with steamed rice.",
          allergens: "Fish",
        },
      ],
    },
    {
      date: today,
      service: "dinner",
      serviceStartTime: "19:00",
      serviceEndTime: "23:30",
      preorderCutoffTime: "22:30",
      availableSlots: ["19:00", "19:30", "20:00", "20:30", "21:00", "21:30"],
      published: false,
      publishedAt: null,
      updatedBy: "Executive Chef",
      dishes: [
        {
          name: "Butter Chicken",
          dietary: "non_veg",
          description: "Tandoori chicken in rich tomato-butter gravy.",
          allergens: "Dairy, Nuts",
        },
        {
          name: "Grilled Lamb Chops",
          dietary: "non_veg",
          description: "Rosemary-marinated lamb chops with roasted vegetables.",
          allergens: "None",
        },
        {
          name: "Pan-Seared Salmon",
          dietary: "non_veg",
          description: "Atlantic salmon fillet with lemon caper butter.",
          allergens: "Fish, Dairy",
        },
      ],
    },
  ];

  for (const menuDef of SEED_MENUS) {
    await BuffetMenu.findOneAndUpdate(
      { date: menuDef.date, service: menuDef.service },
      menuDef,
      { upsert: true, new: true, setDefaultsOnInsert: true },
    );
  }
  console.log(`Seeded breakfast, lunch, and dinner buffet menus for ${today}.`);

  await mongoose.disconnect();
  console.log("Seed complete.");
}

seed().catch(async (error) => {
  console.error("Seed failed:", error.message);
  await mongoose.disconnect().catch(() => {});
  process.exitCode = 1;
});
