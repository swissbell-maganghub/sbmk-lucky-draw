import * as XLSX from "xlsx";
import { normalizeRoomNo } from "./room-rules";

const ALLOWED_EXTENSIONS = [".xls", ".xlsx", ".csv"];
const MAX_FILE_BYTES = 10 * 1024 * 1024; // 10 MB

export interface ParsedRoomImport {
  fileName: string;
  formatDetected: "hotel-report" | "room-list";
  totalRowsScanned: number;
  roomNos: string[]; // occupied + pending C/I unique normalized room numbers (NO guest names)
  occupiedRoomNos: string[]; // strictly Dis. = O (or non-vacant HK)
  pendingRoomNos: string[]; // Dis. = V but has Guest Name / [C/I]
  vacantSkipped: number;
  duplicateSkipped: number;
  ignoredNonRoomRows: number;
}

const VALID_ROOM_PATTERN = /^[A-Z]{0,2}\d{2,5}[A-Z]?$/i;
const VACANT_HK_PATTERN = /^(V|VC|VD|VR|VI|OO|OOO|OS|OOS|OINV|OUT|VAC)/i;
const OCCUPIED_HK_PATTERN = /^(OD|OR|OI|OC|OCC|STAY)/i;

function cellText(value: unknown): string {
  if (value === null || value === undefined) return "";
  return String(value).trim();
}

function isHeaderRow(row: unknown[]): boolean {
  const lowered = row.map((c) => cellText(c).toLowerCase().replace(/\s+/g, " "));
  return lowered.some(
    (c) =>
      c === "room" ||
      c === "room no" ||
      c === "room no." ||
      c === "room number" ||
      c === "kamar" ||
      c === "no kamar" ||
      c === "no. kamar" ||
      c === "nomor kamar"
  );
}

interface ColumnMap {
  roomIdx: number;
  disIdx: number;
  hkIdx: number;
  guestNameIdx: number;
}

function detectColumns(headerRow: unknown[]): ColumnMap {
  let roomIdx = -1;
  let disIdx = -1;
  let hkIdx = -1;
  let guestNameIdx = -1;

  headerRow.forEach((raw, idx) => {
    const label = cellText(raw).toLowerCase().replace(/\s+/g, " ");
    if (
      roomIdx === -1 &&
      (label === "room" ||
        label === "room no" ||
        label === "room no." ||
        label === "room number" ||
        label === "kamar" ||
        label === "no kamar" ||
        label === "no. kamar" ||
        label === "nomor kamar")
    ) {
      roomIdx = idx;
      return;
    }

    if (disIdx === -1 && (label === "dis." || label === "dis" || label === "fo status" || label === "fo")) {
      disIdx = idx;
      return;
    }

    if (hkIdx === -1 && (label === "hk" || label === "hk status")) {
      hkIdx = idx;
      return;
    }

    if (
      guestNameIdx === -1 &&
      (label.includes("guest name") || label === "guest" || label === "nama tamu" || label === "nama")
    ) {
      guestNameIdx = idx;
    }
  });

  // Fallback to "housekeeping" column only if no short "HK" column exists
  if (hkIdx === -1) {
    headerRow.forEach((raw, idx) => {
      const label = cellText(raw).toLowerCase().replace(/\s+/g, " ");
      if (hkIdx === -1 && (label === "housekeeping" || label === "room status" || label === "status")) {
        hkIdx = idx;
      }
    });
  }

  return { roomIdx, disIdx, hkIdx, guestNameIdx };
}

function looksLikeReportNoise(text: string): boolean {
  const lower = text.toLowerCase();
  return (
    lower.includes("swiss-belhotel") ||
    lower.includes("room status report") ||
    lower.includes("continue to next page") ||
    lower.includes("end of report") ||
    lower.includes("power pro") ||
    lower.startsWith("page ") ||
    lower.includes("room :")
  );
}

/**
 * Pure row parser for Excel/CSV imports.
 * Properly reads Swiss-Belhotel Power Pro columns ("Dis.", "HK", "Guest Name").
 * Uses guest name ONLY transiently to distinguish pending check-in from vacant rooms,
 * then immediately discards any guest names so only room numbers are returned.
 */
export function parseRoomRows(rows: unknown[][], fileName = "import"): ParsedRoomImport {
  let columns: ColumnMap | null = null;
  let formatDetected: "hotel-report" | "room-list" = "room-list";

  for (const row of rows) {
    if (!Array.isArray(row) || row.length === 0) continue;
    if (isHeaderRow(row)) {
      const detected = detectColumns(row);
      if (detected.roomIdx !== -1) {
        columns = detected;
        formatDetected =
          detected.disIdx !== -1 || detected.hkIdx !== -1 || detected.guestNameIdx !== -1
            ? "hotel-report"
            : "room-list";
        break;
      }
    }
  }

  const seen = new Set<string>();
  const roomNos: string[] = [];
  const occupiedRoomNos: string[] = [];
  const pendingRoomNos: string[] = [];
  let vacantSkipped = 0;
  let duplicateSkipped = 0;
  let ignoredNonRoomRows = 0;
  let totalRowsScanned = 0;

  for (const row of rows) {
    if (!Array.isArray(row) || row.length === 0) continue;
    const joined = row.map(cellText).join(" ").trim();
    if (!joined) continue;

    if (looksLikeReportNoise(joined)) {
      ignoredNonRoomRows += 1;
      continue;
    }

    if (isHeaderRow(row)) {
      const nextCols = detectColumns(row);
      if (nextCols.roomIdx !== -1) {
        columns = nextCols;
        if (nextCols.disIdx !== -1 || nextCols.hkIdx !== -1 || nextCols.guestNameIdx !== -1) {
          formatDetected = "hotel-report";
        }
      }
      ignoredNonRoomRows += 1;
      continue;
    }

    totalRowsScanned += 1;

    const rawRoom = columns && columns.roomIdx !== -1 ? cellText(row[columns.roomIdx]) : cellText(row[0]);
    const roomNo = normalizeRoomNo(rawRoom);
    if (!roomNo || !VALID_ROOM_PATTERN.test(roomNo)) {
      ignoredNonRoomRows += 1;
      continue;
    }

    let bucket: "occupied" | "pending" = "occupied";

    if (columns && (columns.disIdx !== -1 || columns.hkIdx !== -1 || columns.guestNameIdx !== -1)) {
      const disStatus = columns.disIdx !== -1 ? cellText(row[columns.disIdx]).toUpperCase() : "";
      const hkStatus = columns.hkIdx !== -1 ? cellText(row[columns.hkIdx]).toUpperCase() : "";
      const hasGuestCell =
        columns.guestNameIdx !== -1 &&
        (() => {
          const val = cellText(row[columns.guestNameIdx]);
          return val !== "" && val !== "-" && val.toLowerCase() !== "vacant" && val.toLowerCase() !== "empty";
        })();

      if (disStatus === "O") {
        bucket = "occupied";
      } else if (disStatus === "V") {
        if (hasGuestCell) {
          bucket = "pending";
        } else {
          vacantSkipped += 1;
          continue;
        }
      } else if (hkStatus) {
        if (VACANT_HK_PATTERN.test(hkStatus)) {
          if (hasGuestCell) {
            bucket = "pending";
          } else {
            vacantSkipped += 1;
            continue;
          }
        } else if (OCCUPIED_HK_PATTERN.test(hkStatus) || hasGuestCell) {
          bucket = "occupied";
        } else {
          vacantSkipped += 1;
          continue;
        }
      } else if (columns.guestNameIdx !== -1 && !hasGuestCell) {
        vacantSkipped += 1;
        continue;
      }
    }

    if (seen.has(roomNo)) {
      duplicateSkipped += 1;
      continue;
    }

    seen.add(roomNo);
    roomNos.push(roomNo);
    if (bucket === "occupied") {
      occupiedRoomNos.push(roomNo);
    } else {
      pendingRoomNos.push(roomNo);
    }
  }

  return {
    fileName,
    formatDetected,
    totalRowsScanned,
    roomNos,
    occupiedRoomNos,
    pendingRoomNos,
    vacantSkipped,
    duplicateSkipped,
    ignoredNonRoomRows,
  };
}

export async function parseRoomFile(file: File): Promise<ParsedRoomImport> {
  const lowerName = file.name.toLowerCase();
  const hasValidExt = ALLOWED_EXTENSIONS.some((ext) => lowerName.endsWith(ext));
  if (!hasValidExt) {
    throw new Error("Unsupported file format. Use .xls, .xlsx, or .csv.");
  }
  if (file.size === 0) {
    throw new Error("The selected file is empty.");
  }
  if (file.size > MAX_FILE_BYTES) {
    throw new Error("File is too large (max 10 MB).");
  }

  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: "array", raw: false });
  const firstSheetName = workbook.SheetNames[0];
  if (!firstSheetName) {
    throw new Error("No readable sheet found in workbook.");
  }

  const sheet = workbook.Sheets[firstSheetName];
  const rows = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
    header: 1,
    defval: "",
    blankrows: false,
  });

  if (rows.length === 0) {
    throw new Error("The first sheet is empty.");
  }

  return parseRoomRows(rows, file.name);
}
