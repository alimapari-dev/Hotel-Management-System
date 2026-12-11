import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { createWorker } from "tesseract.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SERVER_ROOT = path.resolve(__dirname, "..", "..");

const DEFAULT_PIXELS_PER_METER = 40;
const MAX_DOOR_GAP_PX = 60;
const MIN_WALL_RUN_PX = 12;

function simplifyRDP(points, epsilon) {
  if (points.length <= 3) return points;

  let maxDist = 0;
  let index = 0;
  const start = points[0];
  const end = points[points.length - 1];
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const lenSq = dx * dx + dy * dy;

  for (let i = 1; i < points.length - 1; i += 1) {
    const pt = points[i];
    let dist;
    if (lenSq === 0) {
      dist = Math.hypot(pt.x - start.x, pt.y - start.y);
    } else {
      const t = ((pt.x - start.x) * dx + (pt.y - start.y) * dy) / lenSq;
      const projX = start.x + t * dx;
      const projY = start.y + t * dy;
      dist = Math.hypot(pt.x - projX, pt.y - projY);
    }
    if (dist > maxDist) {
      maxDist = dist;
      index = i;
    }
  }

  if (maxDist > epsilon) {
    const left = simplifyRDP(points.slice(0, index + 1), epsilon);
    const right = simplifyRDP(points.slice(index), epsilon);
    return [...left.slice(0, -1), ...right];
  }

  return [start, end];
}

function traceRegionContour(mask, width, height, minX, minY, maxX, maxY, regionId) {
  let startX = -1;
  let startY = -1;
  for (let y = minY; y <= maxY && startX === -1; y += 1) {
    for (let x = minX; x <= maxX; x += 1) {
      if (mask[y * width + x] === regionId) {
        startX = x;
        startY = y;
        break;
      }
    }
  }
  if (startX === -1) return [];

  // Moore-Neighbor boundary trace (8-connected clockwise)
  const dirs = [
    [1, 0],
    [1, 1],
    [0, 1],
    [-1, 1],
    [-1, 0],
    [-1, -1],
    [0, -1],
    [1, -1],
  ];

  const boundary = [{ x: startX, y: startY }];
  let cx = startX;
  let cy = startY;
  let backtrackDir = 4; // came from left
  const maxSteps = (maxX - minX + maxY - minY) * 6 + 50;

  for (let step = 0; step < maxSteps; step += 1) {
    let found = false;
    for (let k = 0; k < 8; k += 1) {
      const dirIdx = (backtrackDir + 1 + k) % 8;
      const nx = cx + dirs[dirIdx][0];
      const ny = cy + dirs[dirIdx][1];
      if (
        nx >= 0 &&
        nx < width &&
        ny >= 0 &&
        ny < height &&
        mask[ny * width + nx] === regionId
      ) {
        cx = nx;
        cy = ny;
        backtrackDir = (dirIdx + 4) % 8;
        if (cx === startX && cy === startY && boundary.length > 4) {
          found = true;
          return boundary;
        }
        boundary.push({ x: cx, y: cy });
        found = true;
        break;
      }
    }
    if (!found) break;
  }

  return boundary;
}

function extractPolygonFromComponent(mask, width, height, comp) {
  const bboxW = comp.maxX - comp.minX + 1;
  const bboxH = comp.maxY - comp.minY + 1;
  const fillRatio = comp.area / (bboxW * bboxH);

  // Clean rectangular room/corridor
  if (fillRatio >= 0.82) {
    return [
      { x: comp.minX, y: comp.minY },
      { x: comp.maxX, y: comp.minY },
      { x: comp.maxX, y: comp.maxY },
      { x: comp.minX, y: comp.maxY },
    ];
  }

  const rawContour = traceRegionContour(
    mask,
    width,
    height,
    comp.minX,
    comp.minY,
    comp.maxX,
    comp.maxY,
    comp.id,
  );

  if (rawContour.length < 12) {
    return [
      { x: comp.minX, y: comp.minY },
      { x: comp.maxX, y: comp.minY },
      { x: comp.maxX, y: comp.maxY },
      { x: comp.minX, y: comp.maxY },
    ];
  }

  // Close contour before RDP, then drop duplicate closing vertex
  const closed = [...rawContour, rawContour[0]];
  const simplified = simplifyRDP(closed, 8);
  const poly = simplified.slice(0, -1);

  if (poly.length < 3) {
    return [
      { x: comp.minX, y: comp.minY },
      { x: comp.maxX, y: comp.minY },
      { x: comp.maxX, y: comp.maxY },
      { x: comp.minX, y: comp.maxY },
    ];
  }

  return poly;
}

function buildWallMasks(gray, width, height) {
  const total = width * height;
  const rawWall = new Uint8Array(total);
  for (let i = 0; i < total; i += 1) {
    if (gray[i] < 160) rawWall[i] = 1;
  }

  // Keep only connected dark components spanning >= 22px (excludes text characters)
  const visited = new Uint8Array(total);
  const structural = new Uint8Array(total);
  const queue = new Int32Array(total);

  for (let i = 0; i < total; i += 1) {
    if (!rawWall[i] || visited[i]) continue;
    let head = 0;
    let tail = 0;
    queue[tail++] = i;
    visited[i] = 1;

    let minX = width;
    let maxX = 0;
    let minY = height;
    let maxY = 0;

    while (head < tail) {
      const curr = queue[head++];
      const x = curr % width;
      const y = (curr - x) / width;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;

      const neighbors = [
        x > 0 ? curr - 1 : -1,
        x + 1 < width ? curr + 1 : -1,
        y > 0 ? curr - width : -1,
        y + 1 < height ? curr + width : -1,
      ];
      for (const n of neighbors) {
        if (n >= 0 && rawWall[n] && !visited[n]) {
          visited[n] = 1;
          queue[tail++] = n;
        }
      }
    }

    if (Math.max(maxX - minX, maxY - minY) >= 22) {
      for (let k = 0; k < tail; k += 1) {
        structural[queue[k]] = 1;
      }
    }
  }

  // Bridge horizontal & vertical doorway gaps up to MAX_DOOR_GAP_PX
  // Only bridge when BOTH sides of the gap are true horizontal/vertical wall runs (>= MIN_WALL_RUN_PX).
  const bridged = new Uint8Array(structural);

  for (let y = 0; y < height; y += 1) {
    const rowOff = y * width;
    let x = 0;
    const hRuns = [];
    while (x < width) {
      if (structural[rowOff + x]) {
        const start = x;
        while (x < width && structural[rowOff + x]) x += 1;
        if (x - start >= MIN_WALL_RUN_PX) {
          hRuns.push([start, x - 1]);
        }
      } else {
        x += 1;
      }
    }
    for (let r = 0; r + 1 < hRuns.length; r += 1) {
      const gapStart = hRuns[r][1] + 1;
      const gapEnd = hRuns[r + 1][0] - 1;
      const gapLen = gapEnd - gapStart + 1;
      if (gapLen >= 1 && gapLen <= MAX_DOOR_GAP_PX) {
        for (let gx = gapStart; gx <= gapEnd; gx += 1) {
          bridged[rowOff + gx] = 1;
        }
      }
    }
  }

  for (let x = 0; x < width; x += 1) {
    let y = 0;
    const vRuns = [];
    while (y < height) {
      if (structural[y * width + x]) {
        const start = y;
        while (y < height && structural[y * width + x]) y += 1;
        if (y - start >= MIN_WALL_RUN_PX) {
          vRuns.push([start, y - 1]);
        }
      } else {
        y += 1;
      }
    }
    for (let r = 0; r + 1 < vRuns.length; r += 1) {
      const gapStart = vRuns[r][1] + 1;
      const gapEnd = vRuns[r + 1][0] - 1;
      const gapLen = gapEnd - gapStart + 1;
      if (gapLen >= 1 && gapLen <= MAX_DOOR_GAP_PX) {
        for (let gy = gapStart; gy <= gapEnd; gy += 1) {
          bridged[gy * width + x] = 1;
        }
      }
    }
  }

  return { structural, bridged };
}

function detectEdgeDoorOrPlain(structural, width, height, a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy);
  if (len < 20) return "plain";

  const steps = Math.max(10, Math.floor(len / 2));
  let emptyStreak = 0;
  let maxEmptyStreakPx = 0;

  for (let i = 1; i < steps; i += 1) {
    const t = i / steps;
    const sx = Math.round(a.x + dx * t);
    const sy = Math.round(a.y + dy * t);

    let hitWall = false;
    for (let oy = -5; oy <= 5 && !hitWall; oy += 1) {
      for (let ox = -5; ox <= 5; ox += 1) {
        const nx = sx + ox;
        const ny = sy + oy;
        if (nx >= 0 && nx < width && ny >= 0 && ny < height) {
          if (structural[ny * width + nx]) {
            hitWall = true;
            break;
          }
        }
      }
    }

    if (!hitWall) {
      emptyStreak += len / steps;
      if (emptyStreak > maxEmptyStreakPx) {
        maxEmptyStreakPx = emptyStreak;
      }
    } else {
      emptyStreak = 0;
    }
  }

  return maxEmptyStreakPx >= 12 ? "door" : "plain";
}

function parseLabelCandidate(rawText) {
  const cleaned = String(rawText || "").replace(/\s+/g, " ").trim();
  if (!cleaned) return null;

  if (/corridor|hallway|hall|lobby|passage/i.test(cleaned)) {
    return { name: "Corridor", kind: "corridor", confident: true };
  }

  const roomMatch = cleaned.match(/(?:room|rm|suite)?\s*([1-9]\d{1,3}[a-z]?)/i);
  if (roomMatch) {
    return {
      name: `Room ${roomMatch[1].toUpperCase()}`,
      kind: "room",
      confident: true,
    };
  }

  return null;
}

async function runRegionOcr(worker, grayBuffer, width, height, comp) {
  const pad = 8;
  const left = Math.max(0, comp.minX + pad);
  const top = Math.max(0, comp.minY + pad);
  const cropW = Math.max(16, comp.maxX - comp.minX - pad * 2);
  const cropH = Math.max(16, comp.maxY - comp.minY - pad * 2);

  if (left + cropW > width || top + cropH > height) {
    return { text: "", confidence: 0 };
  }

  try {
    const cropPng = await sharp(grayBuffer, {
      raw: { width, height, channels: 1 },
    })
      .extract({ left, top, width: cropW, height: cropH })
      .resize({ width: cropW * 2, height: cropH * 2, kernel: "lanczos3" })
      .threshold(165)
      .png()
      .toBuffer();

    const { data } = await worker.recognize(cropPng);
    return {
      text: (data?.text || "").trim(),
      confidence: Number(data?.confidence || 0),
    };
  } catch {
    return { text: "", confidence: 0 };
  }
}

async function optionalGeminiRefinement(pngBuffer, floor) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return null;

  try {
    const base64 = pngBuffer.toString("base64");
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [
            {
              parts: [
                {
                  text: `Analyze this Floor ${floor} architectural plan. Return JSON only: { "labels": [ { "name": "Room 101", "kind": "room"|"corridor", "normX": 0.0-1.0, "normY": 0.0-1.0 } ] }`,
                },
                {
                  inline_data: { mime_type: "image/png", data: base64 },
                },
              ],
            },
          ],
          generationConfig: { responseMimeType: "application/json" },
        }),
      },
    );
    if (!response.ok) return null;
    const json = await response.json();
    const raw = json?.candidates?.[0]?.content?.parts?.[0]?.text;
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export async function analyzeFloorplanImage(
  imageBuffer,
  { floor = 1, pdfTextItems = [] } = {},
) {
  const { data: gray, info } = await sharp(imageBuffer)
    .grayscale()
    .resize({ width: 960, height: 960, fit: "inside", withoutEnlargement: false })
    .raw()
    .toBuffer({ resolveWithObject: true });

  const { width, height } = info;
  const total = width * height;
  const { structural, bridged } = buildWallMasks(gray, width, height);

  // Flood-fill exterior from image edges
  const exterior = new Uint8Array(total);
  const queue = new Int32Array(total);
  let head = 0;
  let tail = 0;

  const seedExterior = (idx) => {
    if (!bridged[idx] && !exterior[idx]) {
      exterior[idx] = 1;
      queue[tail++] = idx;
    }
  };

  for (let x = 0; x < width; x += 1) {
    seedExterior(x);
    seedExterior((height - 1) * width + x);
  }
  for (let y = 0; y < height; y += 1) {
    seedExterior(y * width);
    seedExterior(y * width + (width - 1));
  }

  while (head < tail) {
    const curr = queue[head++];
    const x = curr % width;
    const y = (curr - x) / width;
    const neighbors = [
      x > 0 ? curr - 1 : -1,
      x + 1 < width ? curr + 1 : -1,
      y > 0 ? curr - width : -1,
      y + 1 < height ? curr + width : -1,
    ];
    for (const n of neighbors) {
      if (n >= 0 && !bridged[n] && !exterior[n]) {
        exterior[n] = 1;
        queue[tail++] = n;
      }
    }
  }

  // Connected components for enclosed rooms/corridors
  const regionMask = new Int32Array(total);
  const components = [];
  let nextRegionId = 1;

  for (let i = 0; i < total; i += 1) {
    if (bridged[i] || exterior[i] || regionMask[i] !== 0) continue;

    const regionId = nextRegionId++;
    let cHead = 0;
    let cTail = 0;
    queue[cTail++] = i;
    regionMask[i] = regionId;

    let minX = width;
    let maxX = 0;
    let minY = height;
    let maxY = 0;

    while (cHead < cTail) {
      const curr = queue[cHead++];
      const x = curr % width;
      const y = (curr - x) / width;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;

      const neighbors = [
        x > 0 ? curr - 1 : -1,
        x + 1 < width ? curr + 1 : -1,
        y > 0 ? curr - width : -1,
        y + 1 < height ? curr + width : -1,
      ];
      for (const n of neighbors) {
        if (n >= 0 && !bridged[n] && !exterior[n] && regionMask[n] === 0) {
          regionMask[n] = regionId;
          queue[cTail++] = n;
        }
      }
    }

    const bboxW = maxX - minX + 1;
    const bboxH = maxY - minY + 1;
    if (cTail >= 1000 && bboxW >= 28 && bboxH >= 28) {
      components.push({
        id: regionId,
        area: cTail,
        minX,
        minY,
        maxX,
        maxY,
        bboxW,
        bboxH,
      });
    }
  }

  const normalizedPng = await sharp(gray, {
    raw: { width, height, channels: 1 },
  })
    .png()
    .toBuffer();

  const optionalAi = await optionalGeminiRefinement(normalizedPng, floor);
  const worker = await createWorker("eng", 1, {
    cachePath: SERVER_ROOT,
  });

  const regions = [];
  try {
    let unknownCounter = 1;

    for (const comp of components) {
      const polyPx = extractPolygonFromComponent(regionMask, width, height, comp);
      const aspect =
        Math.max(comp.bboxW, comp.bboxH) / Math.max(1, Math.min(comp.bboxW, comp.bboxH));

      // Check PDF text items inside bounding box first
      const matchingPdfTexts = (Array.isArray(pdfTextItems) ? pdfTextItems : [])
        .filter((item) => {
          const px = Number(item.normX) * width;
          const py = Number(item.normY) * height;
          return (
            px >= comp.minX &&
            px <= comp.maxX &&
            py >= comp.minY &&
            py <= comp.maxY
          );
        })
        .map((item) => item.text)
        .join(" ");

      let parsed = parseLabelCandidate(matchingPdfTexts);
      let confidence = parsed ? 95 : 0;

      if (!parsed) {
        const ocr = await runRegionOcr(worker, gray, width, height, comp);
        parsed = parseLabelCandidate(ocr.text);
        confidence = ocr.confidence;
      }

      if (!parsed && Array.isArray(optionalAi?.labels)) {
        const aiHit = optionalAi.labels.find((lbl) => {
          const px = Number(lbl.normX) * width;
          const py = Number(lbl.normY) * height;
          return (
            px >= comp.minX &&
            px <= comp.maxX &&
            py >= comp.minY &&
            py <= comp.maxY
          );
        });
        if (aiHit) {
          parsed = {
            name: aiHit.name,
            kind: aiHit.kind === "corridor" ? "corridor" : "room",
            confident: true,
          };
          confidence = 85;
        }
      }

      const kind =
        parsed?.kind || (aspect >= 2.5 ? "corridor" : "room");
      let uncertain = false;
      let uncertaintyReason = "";
      let name = parsed?.name;

      if (!name) {
        name =
          kind === "corridor"
            ? `Corridor F${floor}`
            : `Unlabeled ${unknownCounter++} (F${floor})`;
        if (kind !== "corridor") {
          uncertain = true;
          uncertaintyReason = "Room number not readable — please enter label";
        }
      } else if (confidence > 0 && confidence < 60) {
        uncertain = true;
        uncertaintyReason = `Low OCR confidence (${Math.round(confidence)}%) — verify label`;
      }

      const pointsMeters = polyPx.map((pt) => ({
        x: Number((pt.x / DEFAULT_PIXELS_PER_METER).toFixed(2)),
        y: Number((pt.y / DEFAULT_PIXELS_PER_METER).toFixed(2)),
      }));

      const walls = polyPx.map((pt, idx) => {
        const nextIdx = (idx + 1) % polyPx.length;
        const nextPt = polyPx[nextIdx];
        const edgeType = detectEdgeDoorOrPlain(
          structural,
          width,
          height,
          pt,
          nextPt,
        );
        const lenMeters = Math.hypot(
          pointsMeters[nextIdx].x - pointsMeters[idx].x,
          pointsMeters[nextIdx].y - pointsMeters[idx].y,
        );
        return {
          fromIndex: idx,
          toIndex: nextIdx,
          length: Number(lenMeters.toFixed(2)),
          type: edgeType,
        };
      });

      regions.push({
        tempId: `f${floor}-r${comp.id}`,
        floor: Number(floor),
        name,
        kind,
        uncertain,
        uncertaintyReason,
        confidence: Math.round(confidence),
        points: pointsMeters,
        walls,
        wallHeight: 3,
      });
    }
  } finally {
    await worker.terminate();
  }

  return {
    floor: Number(floor),
    imageWidth: width,
    imageHeight: height,
    pixelsPerMeter: DEFAULT_PIXELS_PER_METER,
    imageDataUrl: `data:image/png;base64,${normalizedPng.toString("base64")}`,
    regions,
    uncertainCount: regions.filter((r) => r.uncertain).length,
    analyzerUsed: optionalAi ? "local-ocr+gemini" : "local-cv+ocr",
  };
}

export async function generateSampleFloorplanPngs() {
  // Floor 1: Room 101, Room 102, L-shaped Room 103, central Corridor, and one unlabeled utility room (flagged uncertain)
  const floor1Svg = `<svg xmlns="http://www.w3.org/2000/svg" width="880" height="560">
    <rect width="880" height="560" fill="white"/>
    <g stroke="black" stroke-width="8" fill="none">
      <rect x="60" y="60" width="760" height="440"/>
      <!-- Upper rooms dividers -->
      <line x1="290" y1="60" x2="290" y2="230"/>
      <line x1="530" y1="60" x2="530" y2="230"/>
      <!-- Corridor top wall with doorway gaps -->
      <line x1="60" y1="230" x2="150" y2="230"/>
      <line x1="190" y1="230" x2="390" y2="230"/>
      <line x1="430" y1="230" x2="640" y2="230"/>
      <line x1="680" y1="230" x2="820" y2="230"/>
      <!-- Corridor bottom wall with doorway gaps -->
      <line x1="60" y1="330" x2="220" y2="330"/>
      <line x1="260" y1="330" x2="520" y2="330"/>
      <line x1="560" y1="330" x2="820" y2="330"/>
      <!-- Lower rooms divider (L-shaped suite on right, unlabeled room on left) -->
      <line x1="420" y1="330" x2="420" y2="500"/>
    </g>
    <g font-family="sans-serif" font-weight="bold" fill="black" text-anchor="middle">
      <text x="175" y="155" font-size="34">101</text>
      <text x="410" y="155" font-size="34">102</text>
      <text x="675" y="155" font-size="34">103</text>
      <text x="440" y="290" font-size="28">CORRIDOR</text>
      <text x="620" y="425" font-size="34">104</text>
    </g>
  </svg>`;

  // Floor 2: Room 201, Room 202, Room 203, Corridor
  const floor2Svg = `<svg xmlns="http://www.w3.org/2000/svg" width="880" height="560">
    <rect width="880" height="560" fill="white"/>
    <g stroke="black" stroke-width="8" fill="none">
      <rect x="60" y="60" width="760" height="440"/>
      <line x1="320" y1="60" x2="320" y2="240"/>
      <line x1="580" y1="60" x2="580" y2="240"/>
      <!-- Corridor top wall with doors -->
      <line x1="60" y1="240" x2="170" y2="240"/>
      <line x1="210" y1="240" x2="430" y2="240"/>
      <line x1="470" y1="240" x2="680" y2="240"/>
      <line x1="720" y1="240" x2="820" y2="240"/>
      <!-- Corridor bottom wall with doors -->
      <line x1="60" y1="340" x2="340" y2="340"/>
      <line x1="380" y1="340" x2="820" y2="340"/>
    </g>
    <g font-family="sans-serif" font-weight="bold" fill="black" text-anchor="middle">
      <text x="190" y="160" font-size="34">201</text>
      <text x="450" y="160" font-size="34">202</text>
      <text x="700" y="160" font-size="34">203</text>
      <text x="440" y="300" font-size="28">CORRIDOR</text>
      <text x="440" y="430" font-size="34">204</text>
    </g>
  </svg>`;

  const [floor1Png, floor2Png] = await Promise.all([
    sharp(Buffer.from(floor1Svg)).png().toBuffer(),
    sharp(Buffer.from(floor2Svg)).png().toBuffer(),
  ]);

  return [
    {
      floor: 1,
      filename: "sample-floor-1.png",
      dataUrl: `data:image/png;base64,${floor1Png.toString("base64")}`,
    },
    {
      floor: 2,
      filename: "sample-floor-2.png",
      dataUrl: `data:image/png;base64,${floor2Png.toString("base64")}`,
    },
  ];
}
