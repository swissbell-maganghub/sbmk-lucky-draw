"use client";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { CheckCircle2, FileSpreadsheet, X } from "lucide-react";
import type { ExclusionRule, RoomEntry, WinnerRecord } from "@/lib/data";
import { mergeImportedRooms } from "@/lib/room-rules";
import type { ParsedRoomImport } from "@/lib/room-import";

interface ImportPreviewModalProps {
  parsed: ParsedRoomImport | null;
  existingRooms: RoomEntry[];
  exclusionRules: ExclusionRule[];
  winners: WinnerRecord[];
  onClose: () => void;
  onApply: (mode: "merge" | "replace", roomNos: string[]) => void;
}

export function ImportPreviewModal({
  parsed,
  existingRooms,
  exclusionRules,
  winners,
  onClose,
  onApply,
}: ImportPreviewModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [mode, setMode] = useState<"merge" | "replace">("replace");
  const [includePending, setIncludePending] = useState(true);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (parsed) {
      setMode("replace");
      setIncludePending(true);
      if (!dialog.open) dialog.showModal();
    } else if (dialog.open) {
      dialog.close();
    }
  }, [parsed]);

  const selectedRoomNos = useMemo(() => {
    if (!parsed) return [];
    return includePending ? parsed.roomNos : parsed.occupiedRoomNos;
  }, [parsed, includePending]);

  const preview = useMemo(() => {
    if (!parsed) return null;
    return mergeImportedRooms(existingRooms, selectedRoomNos, exclusionRules, winners, mode);
  }, [parsed, existingRooms, selectedRoomNos, exclusionRules, winners, mode]);

  const eligiblePreviewCount = useMemo(
    () => (preview ? preview.rooms.filter((r) => r.status === "ELIGIBLE").length : 0),
    [preview]
  );

  const sampleExcluded = useMemo(
    () => (preview ? preview.rooms.filter((r) => r.status === "EXCLUDED") : []),
    [preview]
  );

  return (
    <dialog
      ref={dialogRef}
      onClose={onClose}
      aria-labelledby="import-modal-title"
      className="w-full max-w-xl rounded-2xl bg-[#0d121d] border border-slate-700 p-0 text-slate-100 backdrop:bg-black/75 shadow-2xl"
    >
      {parsed && preview && (
        <div className="p-5 sm:p-6 space-y-5">
          <div className="flex items-start justify-between gap-3 border-b border-slate-800 pb-3">
            <div>
              <h2 id="import-modal-title" className="text-base font-bold text-white flex items-center gap-2">
                <FileSpreadsheet className="w-4 h-4 text-slate-300" aria-hidden="true" />
                Import Preview
              </h2>
              <p className="text-xs text-slate-300 mt-1 break-all">{parsed.fileName}</p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close import preview"
              className="min-h-[44px] min-w-[44px] rounded-xl text-slate-300 hover:text-white hover:bg-slate-800 flex items-center justify-center transition"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-xs">
            <div className="rounded-xl bg-slate-950 border border-slate-800 p-3">
              <div className="text-slate-400">Loaded</div>
              <div className="text-xl font-bold text-white mt-0.5">{selectedRoomNos.length}</div>
            </div>
            <div className="rounded-xl bg-slate-950 border border-slate-800 p-3">
              <div className="text-slate-400">Vacant Skipped</div>
              <div className="text-xl font-bold text-slate-200 mt-0.5">{parsed.vacantSkipped}</div>
            </div>
            <div className="rounded-xl bg-slate-950 border border-amber-500/30 p-3">
              <div className="text-amber-200">Excluded</div>
              <div className="text-xl font-bold text-amber-100 mt-0.5">{preview.stats.excludedByRoom}</div>
            </div>
            <div className="rounded-xl bg-slate-950 border border-sky-500/30 p-3">
              <div className="text-sky-200">Won</div>
              <div className="text-xl font-bold text-sky-100 mt-0.5">{preview.stats.preservedWon}</div>
            </div>
            <div className="rounded-xl bg-slate-950 border border-emerald-500/40 p-3 col-span-2">
              <div className="text-emerald-200">Eligible</div>
              <div className="text-xl font-bold text-emerald-100 mt-0.5">{eligiblePreviewCount}</div>
            </div>
          </div>

          {parsed.pendingRoomNos.length > 0 && (
            <label className="flex items-start gap-3 rounded-xl border border-slate-700 bg-slate-950 p-3.5 text-xs cursor-pointer hover:border-slate-500">
              <input
                type="checkbox"
                checked={includePending}
                onChange={(e) => setIncludePending(e.target.checked)}
                className="mt-0.5 w-4 h-4 accent-white"
              />
              <span>
                <strong className="text-white block">
                  Include {parsed.pendingRoomNos.length} pending check-in rooms
                </strong>
                <span className="text-slate-300">
                  {parsed.roomNos.length} total / {parsed.occupiedRoomNos.length} occupied only
                </span>
              </span>
            </label>
          )}

          {sampleExcluded.length > 0 && (
            <div className="rounded-xl border border-slate-800 bg-slate-950 p-3 space-y-1.5">
              <div className="text-xs font-semibold text-amber-200">
                Auto-excluded rooms ({sampleExcluded.length}):
              </div>
              <div className="text-xs text-slate-300 font-mono break-words">
                {sampleExcluded.map((r) => `${r.roomNo} (${r.exclusionReason})`).join(", ")}
              </div>
            </div>
          )}

          <fieldset className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <legend className="text-xs font-semibold text-slate-200 mb-1.5">Import Mode</legend>
            <label className="flex items-start gap-2.5 rounded-xl border border-slate-700 bg-slate-950 p-3 text-xs cursor-pointer hover:border-slate-500">
              <input
                type="radio"
                name="import-mode"
                value="replace"
                checked={mode === "replace"}
                onChange={() => setMode("replace")}
                className="mt-0.5"
              />
              <span>
                <strong className="text-white block">Replace List</strong>
                <span className="text-slate-300">Previous winners remain locked.</span>
              </span>
            </label>
            <label className="flex items-start gap-2.5 rounded-xl border border-slate-700 bg-slate-950 p-3 text-xs cursor-pointer hover:border-slate-500">
              <input
                type="radio"
                name="import-mode"
                value="merge"
                checked={mode === "merge"}
                onChange={() => setMode("merge")}
                className="mt-0.5"
              />
              <span>
                <strong className="text-white block">Merge</strong>
                <span className="text-slate-300">Add new rooms to current list.</span>
              </span>
            </label>
          </fieldset>

          <div className="flex flex-wrap items-center justify-end gap-2 pt-3 border-t border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-semibold text-slate-200 transition"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => onApply(mode, selectedRoomNos)}
              disabled={selectedRoomNos.length === 0}
              className="min-h-[44px] px-5 py-2 rounded-xl bg-white hover:bg-slate-200 text-slate-950 text-xs font-bold inline-flex items-center gap-1.5 transition disabled:opacity-50"
            >
              <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
              Apply ({selectedRoomNos.length})
            </button>
          </div>
        </div>
      )}
    </dialog>
  );
}
