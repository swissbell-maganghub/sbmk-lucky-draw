export type RoomStatus = "ELIGIBLE" | "WON" | "FORFEITED" | "EXCLUDED";
export type ExclusionGroup = "COMPLIMENT_ARTIS" | "BB" | "CUSTOM";

export interface ExclusionRule {
  roomNo: string;
  group: ExclusionGroup;
  label: string;
}

export interface RoomEntry {
  roomNo: string;
  status: RoomStatus;
  exclusionReason?: string;
}

export interface WinnerRecord {
  roomNo: string;
  prizeId: string;
  prizeName: string;
  time: string;
}

export interface MergeRoomsStats {
  importedTotal: number;
  added: number;
  preservedWon: number;
  preservedForfeited: number;
  excludedByRoom: number;
  duplicateSkipped: number;
}

export const DEFAULT_EXCLUDED_ROOMS: ExclusionRule[] = [
  // Artist Compliment Rooms
  { roomNo: "1711", group: "COMPLIMENT_ARTIS", label: "Artist Compliment" },
  { roomNo: "1719", group: "COMPLIMENT_ARTIS", label: "Artist Compliment" },
  { roomNo: "1723", group: "COMPLIMENT_ARTIS", label: "Artist Compliment" },
  { roomNo: "1726", group: "COMPLIMENT_ARTIS", label: "Artist Compliment" },
  // BB Rooms
  { roomNo: "506", group: "BB", label: "BB Room" },
  { roomNo: "510", group: "BB", label: "BB Room" },
  { roomNo: "202", group: "BB", label: "BB Room" },
  { roomNo: "205", group: "BB", label: "BB Room" },
  { roomNo: "1632", group: "BB", label: "BB Room" },
  { roomNo: "1811", group: "BB", label: "BB Room" },
  { roomNo: "1911", group: "BB", label: "BB Room" },
  { roomNo: "1932", group: "BB", label: "BB Room" },
  { roomNo: "2100", group: "BB", label: "BB Room" },
  { roomNo: "2001", group: "BB", label: "BB Room" },
];

export function normalizeRoomNo(raw: string | number | null | undefined): string {
  if (raw === null || raw === undefined) return "";
  let value = String(raw).trim();
  if (!value) return "";

  // Excel often serializes numeric room numbers as "1711.0"
  if (/^\d+\.0+$/.test(value)) {
    value = value.replace(/\.0+$/, "");
  }

  // Strip internal whitespace around digits/codes
  value = value.replace(/\s+/g, "").toUpperCase();

  // Strip leading zeros for purely numeric room numbers (e.g. "0202" -> "202", "0506" -> "506")
  if (/^\d+$/.test(value)) {
    value = value.replace(/^0+/, "") || "0";
  }

  return value;
}

export function buildExclusionMap(rules: ExclusionRule[]): Map<string, ExclusionRule> {
  const map = new Map<string, ExclusionRule>();
  for (const rule of rules) {
    const normalized = normalizeRoomNo(rule.roomNo);
    if (!normalized) continue;
    map.set(normalized, { ...rule, roomNo: normalized });
  }
  return map;
}

export function recomputeRoomStatuses(
  rooms: RoomEntry[],
  exclusionRules: ExclusionRule[],
  winners: WinnerRecord[]
): RoomEntry[] {
  const exclusionMap = buildExclusionMap(exclusionRules);
  const wonSet = new Set(winners.map((w) => normalizeRoomNo(w.roomNo)).filter(Boolean));
  const seen = new Set<string>();
  const result: RoomEntry[] = [];

  for (const item of rooms) {
    const roomNo = normalizeRoomNo(item.roomNo);
    if (!roomNo || seen.has(roomNo)) continue;
    seen.add(roomNo);

    if (wonSet.has(roomNo)) {
      result.push({ roomNo, status: "WON", exclusionReason: "Already Won" });
      continue;
    }

    const exclusion = exclusionMap.get(roomNo);
    if (exclusion) {
      result.push({ roomNo, status: "EXCLUDED", exclusionReason: exclusion.label });
      continue;
    }

    if (item.status === "FORFEITED") {
      result.push({ roomNo, status: "FORFEITED", exclusionReason: "Forfeited" });
      continue;
    }

    result.push({ roomNo, status: "ELIGIBLE" });
  }

  // Ensure every confirmed winner remains locked in the room list even if removed from an import
  wonSet.forEach((roomNo) => {
    if (!seen.has(roomNo)) {
      seen.add(roomNo);
      result.push({ roomNo, status: "WON", exclusionReason: "Already Won" });
    }
  });

  return result.sort((a, b) => sortRoomNos(a.roomNo, b.roomNo));
}

export function mergeImportedRooms(
  existing: RoomEntry[],
  importedRawRoomNos: string[],
  exclusionRules: ExclusionRule[],
  winners: WinnerRecord[],
  mode: "merge" | "replace" = "merge"
): { rooms: RoomEntry[]; stats: MergeRoomsStats } {
  const exclusionMap = buildExclusionMap(exclusionRules);
  const wonSet = new Set(winners.map((w) => normalizeRoomNo(w.roomNo)).filter(Boolean));
  const existingMap = new Map<string, RoomEntry>();
  for (const room of existing) {
    const norm = normalizeRoomNo(room.roomNo);
    if (norm) existingMap.set(norm, { ...room, roomNo: norm });
  }

  const importedUnique = new Set<string>();
  let duplicateSkipped = 0;
  for (const raw of importedRawRoomNos) {
    const norm = normalizeRoomNo(raw);
    if (!norm) continue;
    if (importedUnique.has(norm)) {
      duplicateSkipped += 1;
      continue;
    }
    importedUnique.add(norm);
  }

  const baseMap = new Map<string, RoomEntry>();
  if (mode === "merge") {
    existingMap.forEach((val, key) => {
      baseMap.set(key, val);
    });
  } else {
    // Even in replace mode, never wipe out previously won or forfeited rooms
    existingMap.forEach((val, key) => {
      if (wonSet.has(key) || val.status === "FORFEITED") {
        baseMap.set(key, val);
      }
    });
  }

  let added = 0;
  importedUnique.forEach((roomNo) => {
    if (!baseMap.has(roomNo)) {
      added += 1;
      baseMap.set(roomNo, { roomNo, status: "ELIGIBLE" });
    }
  });

  const merged = recomputeRoomStatuses(Array.from(baseMap.values()), exclusionRules, winners);

  let preservedWon = 0;
  let preservedForfeited = 0;
  let excludedByRoom = 0;
  for (const r of merged) {
    if (r.status === "WON") preservedWon += 1;
    else if (r.status === "FORFEITED") preservedForfeited += 1;
    else if (r.status === "EXCLUDED" && exclusionMap.has(r.roomNo)) excludedByRoom += 1;
  }

  return {
    rooms: merged,
    stats: {
      importedTotal: importedUnique.size,
      added,
      preservedWon,
      preservedForfeited,
      excludedByRoom,
      duplicateSkipped,
    },
  };
}

export function isRoomEligibleForDraw(
  room: RoomEntry,
  exclusionRules: ExclusionRule[],
  winners: WinnerRecord[]
): boolean {
  const norm = normalizeRoomNo(room.roomNo);
  if (!norm || room.status !== "ELIGIBLE") return false;
  if (winners.some((w) => normalizeRoomNo(w.roomNo) === norm)) return false;
  if (exclusionRules.some((r) => normalizeRoomNo(r.roomNo) === norm)) return false;
  return true;
}

export function sortRoomNos(a: string, b: string): number {
  const aNum = /^\d+$/.test(a) ? Number(a) : Number.NaN;
  const bNum = /^\d+$/.test(b) ? Number(b) : Number.NaN;
  if (!Number.isNaN(aNum) && !Number.isNaN(bNum)) return aNum - bNum;
  return a.localeCompare(b, "en", { numeric: true });
}
