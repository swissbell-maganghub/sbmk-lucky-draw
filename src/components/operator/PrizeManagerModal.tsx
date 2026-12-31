"use client";
import React, { useEffect, useRef, useState } from "react";
import { ImagePlus, Trash2, X } from "lucide-react";
import type { PrizeItem, PrizeSession } from "@/lib/data";
import { compressPrizeImage } from "@/lib/image-compress";
import { PrizeVectorArt } from "@/components/stage/PrizeVectorArt";

type VectorKey = "motor" | "tv" | "phone" | "voucher";

interface PrizeManagerModalProps {
  open: boolean;
  editingPrize: PrizeItem | null;
  onClose: () => void;
  onSave: (prize: PrizeItem) => void;
}

const VECTOR_OPTIONS: Array<{ value: VectorKey; label: string }> = [
  { value: "motor", label: "Scooter" },
  { value: "tv", label: "Smart TV" },
  { value: "phone", label: "Smartphone" },
  { value: "voucher", label: "Voucher" },
];

export function PrizeManagerModal({ open, editingPrize, onClose, onSave }: PrizeManagerModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [name, setName] = useState("");
  const [detail, setDetail] = useState("");
  const [session, setSession] = useState<PrizeSession>(1);
  const [quota, setQuota] = useState("1");
  const [remaining, setRemaining] = useState("1");
  const [image, setImage] = useState<string | undefined>(undefined);
  const [svgKey, setSvgKey] = useState<VectorKey>("voucher");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open) {
      setName(editingPrize?.name || "");
      setDetail(editingPrize?.detail || "");
      setSession(editingPrize?.session ?? 1);
      setQuota(String(editingPrize?.quota ?? 1));
      setRemaining(String(editingPrize?.remaining ?? 1));
      setImage(editingPrize?.image);
      setSvgKey(editingPrize?.svgKey || "voucher");
      setError("");
      if (!dialog.open) dialog.showModal();
    } else if (dialog.open) {
      dialog.close();
    }
  }, [open, editingPrize]);

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    setBusy(true);
    setError("");
    try {
      const compressed = await compressPrizeImage(file);
      setImage(compressed);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to process image.");
    } finally {
      setBusy(false);
    }
  };

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const trimmedName = name.trim();
    const parsedQuota = Number.parseInt(quota, 10);

    if (!trimmedName) {
      setError("Prize name is required.");
      return;
    }
    if (!Number.isFinite(parsedQuota) || parsedQuota < 1 || parsedQuota > 999) {
      setError("Quota must be between 1 and 999.");
      return;
    }

    const parsedRemaining = editingPrize
      ? Math.min(parsedQuota, Math.max(0, Number.parseInt(remaining, 10) || 0))
      : parsedQuota;

    onSave({
      id: editingPrize?.id || `prize-${Date.now()}`,
      name: trimmedName,
      detail: detail.trim() || undefined,
      session,
      quota: parsedQuota,
      remaining: parsedRemaining,
      image,
      svgKey,
    });
    onClose();
  };

  return (
    <dialog
      ref={dialogRef}
      onClose={onClose}
      aria-labelledby="prize-modal-title"
      className="w-full max-w-lg rounded-2xl bg-[#0d121d] border border-slate-700 p-0 text-slate-100 backdrop:bg-black/75 shadow-2xl"
    >
      <form onSubmit={handleSubmit} className="p-5 sm:p-6 space-y-5">
        <div className="flex items-center justify-between gap-3 border-b border-slate-800 pb-3">
          <h2 id="prize-modal-title" className="text-base font-bold text-white">
            {editingPrize ? "Edit Prize" : "Add Prize"}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close prize dialog"
            className="min-h-[44px] min-w-[44px] rounded-xl text-slate-300 hover:text-white hover:bg-slate-800 flex items-center justify-center transition"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="prize-name-input" className="block text-xs font-semibold text-slate-200">
              Prize Name
            </label>
            <input
              id="prize-name-input"
              type="text"
              required
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                if (error) setError("");
              }}
              placeholder="e.g. 50&quot; Smart TV"
              className="w-full min-h-[44px] rounded-xl bg-slate-950 border border-slate-700 px-3.5 py-2 text-base sm:text-sm text-white placeholder:text-slate-500"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="prize-detail-input" className="block text-xs font-semibold text-slate-200">
              Prize Details (optional)
            </label>
            <textarea
              id="prize-detail-input"
              rows={3}
              maxLength={140}
              value={detail}
              onChange={(e) => setDetail(e.target.value)}
              placeholder="Specs shown on the LED, one per line"
              className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3.5 py-2 text-base sm:text-sm text-white placeholder:text-slate-500"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="space-y-1.5">
              <label htmlFor="prize-session-select" className="block text-xs font-semibold text-slate-200">
                Session
              </label>
              <select
                id="prize-session-select"
                value={session}
                onChange={(e) => setSession(Number(e.target.value) as PrizeSession)}
                className="w-full min-h-[44px] rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-base sm:text-sm text-white"
              >
                <option value={1}>Session 1 (21.15)</option>
                <option value={2}>Session 2 (22.20)</option>
                <option value={3}>Session 3 (22.50)</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="prize-quota-input" className="block text-xs font-semibold text-slate-200">
                Quota
              </label>
              <input
                id="prize-quota-input"
                type="number"
                inputMode="numeric"
                min={1}
                max={999}
                required
                value={quota}
                onChange={(e) => {
                  setQuota(e.target.value);
                  if (!editingPrize) setRemaining(e.target.value);
                }}
                className="w-full min-h-[44px] rounded-xl bg-slate-950 border border-slate-700 px-3.5 py-2 text-base sm:text-sm text-white"
              />
            </div>

            {editingPrize && (
              <div className="space-y-1.5">
                <label htmlFor="prize-remaining-input" className="block text-xs font-semibold text-slate-200">
                  Remaining
                </label>
                <input
                  id="prize-remaining-input"
                  type="number"
                  inputMode="numeric"
                  min={0}
                  max={999}
                  required
                  value={remaining}
                  onChange={(e) => setRemaining(e.target.value)}
                  className="w-full min-h-[44px] rounded-xl bg-slate-950 border border-slate-700 px-3.5 py-2 text-base sm:text-sm text-white"
                />
              </div>
            )}

            <div className="space-y-1.5">
              <label htmlFor="prize-vector-select" className="block text-xs font-semibold text-slate-200">
                Fallback Icon
              </label>
              <select
                id="prize-vector-select"
                value={svgKey}
                onChange={(e) => setSvgKey(e.target.value as VectorKey)}
                className="w-full min-h-[44px] rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-base sm:text-sm text-white"
              >
                {VECTOR_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="space-y-2">
            <span className="block text-xs font-semibold text-slate-200">Prize Image</span>
            <div className="rounded-xl border border-slate-800 bg-slate-950 aspect-[16/9] flex items-center justify-center p-4 overflow-hidden">
              {image ? (
                <img
                  src={image}
                  alt={name || "Prize preview"}
                  width={480}
                  height={270}
                  className="w-full h-full object-contain"
                />
              ) : (
                <PrizeVectorArt kind={svgKey} />
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <label
                htmlFor="prize-image-upload"
                className="min-h-[44px] px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-600 text-xs font-semibold text-white inline-flex items-center gap-2 transition"
              >
                <ImagePlus className="w-4 h-4" aria-hidden="true" />
                {busy ? "Processing..." : image ? "Replace Image" : "Upload Image"}
                <input
                  id="prize-image-upload"
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={handleImageUpload}
                  disabled={busy}
                  className="sr-only"
                />
              </label>

              {image && (
                <button
                  type="button"
                  onClick={() => setImage(undefined)}
                  className="min-h-[44px] px-3.5 py-2 rounded-xl bg-rose-950/60 hover:bg-rose-900/60 border border-rose-500/40 text-xs font-semibold text-rose-100 inline-flex items-center gap-1.5 transition"
                >
                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  Remove Image
                </button>
              )}
            </div>
            <p className="text-[11px] text-slate-400">PNG, JPG, WebP (max 8 MB)</p>
          </div>
        </div>

        {error && (
          <div role="alert" className="rounded-xl border border-rose-500/60 bg-rose-950/60 px-3.5 py-2 text-xs text-rose-100">
            {error}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-end gap-2 pt-3 border-t border-slate-800">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-semibold text-slate-200 transition"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={busy}
            className="min-h-[44px] px-5 py-2 rounded-xl bg-white hover:bg-slate-200 text-slate-950 text-xs font-bold transition disabled:opacity-60"
          >
            Save Prize
          </button>
        </div>
      </form>
    </dialog>
  );
}
