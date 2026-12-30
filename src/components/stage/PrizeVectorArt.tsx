"use client";
import React from "react";

export function PrizeVectorArt({ kind }: { kind: "motor" | "tv" | "phone" | "voucher" }) {
  if (kind === "motor") {
    return (
      <svg viewBox="0 0 360 220" className="w-full h-full max-h-[220px] drop-shadow-[0_12px_28px_rgba(226,232,240,0.22)]">
        <defs>
          <linearGradient id="chr" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#ffffff" />
            <stop offset="45%" stopColor="#cbd5e1" />
            <stop offset="100%" stopColor="#64748b" />
          </linearGradient>
        </defs>
        <ellipse cx="180" cy="196" rx="130" ry="10" fill="rgba(226,232,240,0.16)" />
        <circle cx="96" cy="160" r="34" fill="none" stroke="url(#chr)" strokeWidth="8" />
        <circle cx="96" cy="160" r="14" fill="none" stroke="#94a3b8" strokeWidth="3" />
        <circle cx="264" cy="160" r="34" fill="none" stroke="url(#chr)" strokeWidth="8" />
        <circle cx="264" cy="160" r="14" fill="none" stroke="#94a3b8" strokeWidth="3" />
        <path d="M96 160 L132 110 L215 104 L245 72 L268 74 L248 118 L264 160" fill="none" stroke="url(#chr)" strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M114 102 C145 84, 198 86, 224 98 L212 114 L126 116 Z" fill="url(#chr)" opacity="0.92" />
        <path d="M236 62 L262 54 L274 64" fill="none" stroke="#ffffff" strokeWidth="5" strokeLinecap="round" />
        <circle cx="272" cy="86" r="6" fill="#7dd3fc" />
      </svg>
    );
  }
  if (kind === "tv") {
    return (
      <svg viewBox="0 0 360 220" className="w-full h-full max-h-[210px]">
        <rect x="44" y="28" width="272" height="148" rx="12" fill="#0b101b" stroke="#e2e8f0" strokeWidth="4" />
        <rect x="54" y="38" width="252" height="128" rx="6" fill="rgba(148,163,184,0.12)" />
        <text x="180" y="108" textAnchor="middle" fill="#f8fafc" fontSize="20" fontWeight="800" letterSpacing="4">OLED 65&quot;</text>
        <path d="M148 176 L212 176 L224 194 L136 194 Z" fill="#cbd5e1" />
      </svg>
    );
  }
  if (kind === "phone") {
    return (
      <svg viewBox="0 0 260 220" className="w-full h-full max-h-[210px]">
        <rect x="82" y="16" width="96" height="188" rx="20" fill="#0f172a" stroke="#f8fafc" strokeWidth="4" />
        <rect x="92" y="28" width="76" height="164" rx="12" fill="rgba(226,232,240,0.08)" />
        <rect x="112" y="34" width="36" height="7" rx="3.5" fill="#94a3b8" />
        <circle cx="130" cy="110" r="22" fill="none" stroke="#e2e8f0" strokeWidth="2.5" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 360 220" className="w-full h-full max-h-[210px]">
      <rect x="34" y="42" width="292" height="136" rx="16" fill="#0f172a" stroke="#e2e8f0" strokeWidth="3.5" />
      <line x1="110" y1="42" x2="110" y2="178" stroke="#64748b" strokeWidth="2" strokeDasharray="6 6" />
      <text x="218" y="102" textAnchor="middle" fill="#ffffff" fontSize="18" fontWeight="800" letterSpacing="3">VIP SUITE</text>
      <text x="218" y="128" textAnchor="middle" fill="#94a3b8" fontSize="11" letterSpacing="3">SWISS-BELHOTEL WATERFRONT</text>
    </svg>
  );
}
