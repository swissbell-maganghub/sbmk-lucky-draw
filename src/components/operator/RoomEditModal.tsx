"use client";
import React, { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import type { RoomEntry, RoomStatus } from "@/lib/data";
import { normalizeRoomNo } from "@/lib/room-rules";

interface RoomEditModalProps {
  room: RoomEntry | null;
  existingRoomNos: string[];
  onClose: () => void;
  onSave: (oldRoomNo: string, nextRoomNo: string, nextStatus: RoomStatus) => void;
}

export function RoomEditModal({ room, existingRoomNos, onClose, onSave }: RoomEditModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [roomNo, setRoomNo] = useState("");
  const [status, setStatus] = useState<RoomStatus>("ELIGIBLE");
  const [error, setError] = useState("");

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (room) {
      setRoomNo(room.roomNo);
      setStatus(room.status);
      setError("");
      if (!dialog.open) dialog.showModal();
    } else if (dialog.open) {
      dialog.close();
    }
  }, [room]);

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!room) return;
    const norm = normalizeRoomNo(roomNo);
    if (!norm) {
      setError("Room number is required.");
      return;
    }
    if (norm !== room.roomNo && existingRoomNos.includes(norm)) {
      setError(`Room ${norm} already exists.`);
      return;
    }
    onSave(room.roomNo, norm, status);
    onClose();
  };

  return (
    <dialog
      ref={dialogRef}
      onClose={onClose}
      aria-labelledby="room-edit-title"
      className="w-full max-w-sm rounded-2xl bg-[#0d121d] border border-slate-700 p-0 text-slate-100 backdrop:bg-black/75 shadow-2xl"
    >
      {room && (
        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div className="flex items-center justify-between gap-2 border-b border-slate-800 pb-3">
            <h2 id="room-edit-title" className="text-base font-bold text-white">
              Edit Room {room.roomNo}
            </h2>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="min-h-[44px] min-w-[44px] rounded-xl text-slate-300 hover:text-white hover:bg-slate-800 flex items-center justify-center transition"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>

          <div className="space-y-3">
            <div className="space-y-1.5">
              <label htmlFor="edit-room-no" className="block text-xs font-semibold text-slate-200">
                Room Number
              </label>
              <input
                id="edit-room-no"
                type="text"
                required
                disabled={room.status === "WON"}
                value={roomNo}
                onChange={(e) => {
                  setRoomNo(e.target.value);
                  if (error) setError("");
                }}
                className="w-full min-h-[44px] rounded-xl bg-slate-950 border border-slate-700 px-3.5 py-2 text-base sm:text-sm font-mono text-white disabled:opacity-60"
              />
            </div>

            {room.status !== "WON" && room.status !== "EXCLUDED" && (
              <div className="space-y-1.5">
                <label htmlFor="edit-room-status" className="block text-xs font-semibold text-slate-200">
                  Status
                </label>
                <select
                  id="edit-room-status"
                  value={status}
                  onChange={(e) => setStatus(e.target.value as RoomStatus)}
                  className="w-full min-h-[44px] rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-base sm:text-sm text-white"
                >
                  <option value="ELIGIBLE">Eligible</option>
                  <option value="FORFEITED">Forfeited</option>
                </select>
              </div>
            )}

            {room.status === "WON" && (
              <p className="text-xs text-sky-200">
                This room has already won. Remove it from the winners list first to edit.
              </p>
            )}
            {room.status === "EXCLUDED" && (
              <p className="text-xs text-amber-200">
                Blocked by exclusion rule ({room.exclusionReason}).
              </p>
            )}
          </div>

          {error && (
            <p role="alert" className="text-xs text-rose-300">
              {error}
            </p>
          )}

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] px-4 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-semibold text-slate-200 transition"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={room.status === "WON"}
              className="min-h-[44px] px-5 rounded-xl bg-white hover:bg-slate-200 text-slate-950 text-xs font-bold transition disabled:opacity-50"
            >
              Save
            </button>
          </div>
        </form>
      )}
    </dialog>
  );
}
