"use client";
import React, { useState } from "react";
import { Plus, RotateCcw, ShieldBan, X } from "lucide-react";
import type { ExclusionGroup, ExclusionRule } from "@/lib/data";
import { normalizeRoomNo } from "@/lib/room-rules";

interface ExclusionRulesPanelProps {
  rules: ExclusionRule[];
  onAddRule: (rule: ExclusionRule) => void;
  onRemoveRule: (roomNo: string) => void;
  onRestoreDefaults: () => void;
}

const GROUP_META: Record<ExclusionGroup, { title: string; label: string }> = {
  COMPLIMENT_ARTIS: { title: "Artist Compliment", label: "Artist Compliment" },
  BB: { title: "BB Rooms", label: "BB Room" },
  CUSTOM: { title: "Custom", label: "Custom" },
};

export function ExclusionRulesPanel({
  rules,
  onAddRule,
  onRemoveRule,
  onRestoreDefaults,
}: ExclusionRulesPanelProps) {
  const [roomInput, setRoomInput] = useState("");
  const [group, setGroup] = useState<ExclusionGroup>("CUSTOM");
  const [formError, setFormError] = useState("");

  const handleAdd = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const norm = normalizeRoomNo(roomInput);
    if (!norm) {
      setFormError("Enter a valid room number.");
      return;
    }
    if (rules.some((r) => normalizeRoomNo(r.roomNo) === norm)) {
      setFormError(`Room ${norm} is already excluded.`);
      return;
    }
    onAddRule({
      roomNo: norm,
      group,
      label: GROUP_META[group].label,
    });
    setRoomInput("");
    setFormError("");
  };

  const groups: ExclusionGroup[] = ["COMPLIMENT_ARTIS", "BB", "CUSTOM"];

  return (
    <section className="rounded-2xl bg-[#0d121d] border border-slate-800 p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-xs font-bold tracking-wider uppercase text-slate-200 flex items-center gap-2">
          <ShieldBan className="w-4 h-4 text-amber-300" aria-hidden="true" />
          Exclusions ({rules.length})
        </h2>
        <button
          type="button"
          onClick={onRestoreDefaults}
          className="min-h-[44px] px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-semibold text-slate-200 inline-flex items-center gap-1.5 transition"
        >
          <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
          Defaults
        </button>
      </div>

      <form onSubmit={handleAdd} className="grid grid-cols-1 sm:grid-cols-12 gap-2" noValidate>
        <div className="sm:col-span-4">
          <label htmlFor="exclude-room-input" className="sr-only">
            Excluded Room Number
          </label>
          <input
            id="exclude-room-input"
            type="text"
            value={roomInput}
            onChange={(e) => {
              setRoomInput(e.target.value);
              if (formError) setFormError("");
            }}
            placeholder="Room no."
            className="w-full min-h-[44px] rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-base sm:text-xs text-white placeholder:text-slate-500"
          />
        </div>
        <div className="sm:col-span-5">
          <label htmlFor="exclude-group-select" className="sr-only">
            Exclusion Group
          </label>
          <select
            id="exclude-group-select"
            value={group}
            onChange={(e) => setGroup(e.target.value as ExclusionGroup)}
            className="w-full min-h-[44px] rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-base sm:text-xs text-white"
          >
            <option value="COMPLIMENT_ARTIS">Artist Compliment</option>
            <option value="BB">BB Room</option>
            <option value="CUSTOM">Custom</option>
          </select>
        </div>
        <button
          type="submit"
          className="sm:col-span-3 min-h-[44px] rounded-xl bg-amber-300 hover:bg-amber-200 text-slate-950 font-bold text-xs inline-flex items-center justify-center gap-1.5 transition"
        >
          <Plus className="w-4 h-4" aria-hidden="true" />
          Add
        </button>
      </form>

      {formError && (
        <p role="alert" className="text-xs text-rose-300">
          {formError}
        </p>
      )}

      <div className="space-y-3">
        {groups.map((grp) => {
          const items = rules.filter((r) => r.group === grp);
          if (items.length === 0 && grp === "CUSTOM") return null;
          return (
            <div key={grp} className="space-y-1.5">
              <div className="text-xs font-semibold text-slate-300">
                {GROUP_META[grp].title} ({items.length})
              </div>
              {items.length === 0 ? (
                <p className="text-xs text-slate-400">No rooms in this group.</p>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {items.map((item) => (
                    <span
                      key={item.roomNo}
                      className="inline-flex items-center gap-1 pl-2.5 pr-1 py-1 rounded-lg bg-slate-950 border border-amber-500/40 font-mono text-xs text-amber-100"
                    >
                      {item.roomNo}
                      <button
                        type="button"
                        onClick={() => onRemoveRule(item.roomNo)}
                        aria-label={`Remove exclusion for room ${item.roomNo}`}
                        className="w-6 h-6 rounded-md hover:bg-slate-800 text-slate-300 hover:text-white flex items-center justify-center transition"
                      >
                        <X className="w-3 h-3" aria-hidden="true" />
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
