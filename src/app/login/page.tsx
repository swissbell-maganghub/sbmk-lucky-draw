"use client";
import React, { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft, Delete, Loader2, Lock } from "lucide-react";

const MAX_PIN_LENGTH = 12;

function safeNextPath(raw: string | null): string {
  if (!raw || !raw.startsWith("/") || raw.startsWith("//")) return "/operator";
  return raw;
}

function PinLoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextPath = safeNextPath(searchParams.get("next"));

  const [pin, setPin] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const submitPin = useCallback(
    async (value: string) => {
      if (submitting) return;
      if (!/^\d{4,12}$/.test(value)) {
        setError("Enter at least 4 numeric digits.");
        return;
      }

      setSubmitting(true);
      setError("");
      try {
        const res = await fetch("/api/auth/login", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ pin: value }),
        });

        const data = (await res.json().catch(() => ({}))) as { error?: string; ok?: boolean };
        if (!res.ok) {
          setError(data.error || "Invalid PIN. Please try again.");
          setPin("");
          setSubmitting(false);
          return;
        }

        router.replace(nextPath);
        router.refresh();
      } catch {
        setError("Unable to reach authentication server.");
        setSubmitting(false);
      }
    },
    [nextPath, router, submitting]
  );

  const appendDigit = useCallback(
    (digit: string) => {
      if (submitting) return;
      setPin((prev) => (prev.length >= MAX_PIN_LENGTH ? prev : prev + digit));
      if (error) setError("");
    },
    [error, submitting]
  );

  const backspace = useCallback(() => {
    if (submitting) return;
    setPin((prev) => prev.slice(0, -1));
    if (error) setError("");
  }, [error, submitting]);

  const clear = useCallback(() => {
    if (submitting) return;
    setPin("");
    if (error) setError("");
  }, [error, submitting]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA")) return;

      if (e.key >= "0" && e.key <= "9") {
        e.preventDefault();
        appendDigit(e.key);
      } else if (e.key === "Backspace") {
        e.preventDefault();
        backspace();
      } else if (e.key === "Escape") {
        e.preventDefault();
        clear();
      } else if (e.key === "Enter" && pin.length > 0) {
        e.preventDefault();
        void submitPin(pin);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [appendDigit, backspace, clear, pin, submitPin]);

  const digits = ["1", "2", "3", "4", "5", "6", "7", "8", "9"];

  return (
    <main className="min-h-screen bg-[#060911] text-slate-100 flex items-center justify-center p-4">
      <div className="w-full max-w-xs rounded-3xl bg-[#0d121d] border border-slate-800 p-6 sm:p-7 space-y-5 text-center shadow-2xl">
        <div className="space-y-3">
          <img
            src="/images/swiss-belhotel-waterfront-darkbg.png"
            alt="Swiss-Belhotel Waterfront Makassar"
            width={834}
            height={132}
            className="h-6 w-auto mx-auto"
          />
          <h1 className="text-lg font-bold text-white tracking-wide flex items-center justify-center gap-2">
            <Lock className="w-4 h-4 text-slate-300" aria-hidden="true" />
            Operator PIN
          </h1>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void submitPin(pin);
          }}
          className="space-y-4"
        >
          <div>
            <label htmlFor="operator-pin-input" className="sr-only">
              Operator PIN
            </label>
            <input
              id="operator-pin-input"
              type="password"
              inputMode="numeric"
              pattern="[0-9]*"
              autoComplete="one-time-code"
              maxLength={MAX_PIN_LENGTH}
              disabled={submitting}
              value={pin}
              onChange={(e) => {
                const onlyDigits = e.target.value.replace(/\D/g, "").slice(0, MAX_PIN_LENGTH);
                setPin(onlyDigits);
                if (error) setError("");
              }}
              placeholder="••••"
              className="w-full min-h-[52px] rounded-2xl bg-slate-950 border border-slate-700 px-4 py-2 text-center text-2xl tracking-[0.45em] font-mono text-white placeholder:text-slate-600 placeholder:tracking-[0.35em] disabled:opacity-60"
            />
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-xl border border-rose-500/60 bg-rose-950/60 px-3 py-2 text-xs font-medium text-rose-100"
            >
              {error}
            </div>
          )}

          <div className="grid grid-cols-3 gap-2.5 max-w-[236px] mx-auto">
            {digits.map((d) => (
              <button
                key={d}
                type="button"
                disabled={submitting}
                onClick={() => appendDigit(d)}
                className="h-14 rounded-2xl bg-slate-900 hover:bg-slate-800 active:scale-95 border border-slate-800 text-lg font-bold text-white transition disabled:opacity-60"
              >
                {d}
              </button>
            ))}
            <button
              type="button"
              disabled={submitting}
              onClick={clear}
              className="h-14 rounded-2xl bg-transparent hover:bg-slate-900 active:scale-95 text-xs font-semibold text-slate-300 hover:text-white transition disabled:opacity-60"
            >
              Clear
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={() => appendDigit("0")}
              className="h-14 rounded-2xl bg-slate-900 hover:bg-slate-800 active:scale-95 border border-slate-800 text-lg font-bold text-white transition disabled:opacity-60"
            >
              0
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={backspace}
              aria-label="Delete one digit"
              className="h-14 rounded-2xl bg-transparent hover:bg-slate-900 active:scale-95 text-slate-300 hover:text-white flex items-center justify-center transition disabled:opacity-60"
            >
              <Delete className="w-5 h-5" aria-hidden="true" />
            </button>
          </div>

          <button
            type="submit"
            disabled={submitting || pin.length < 4}
            className="w-full min-h-[48px] rounded-xl bg-white hover:bg-slate-200 active:scale-[0.99] text-slate-950 font-bold text-sm flex items-center justify-center gap-2 transition disabled:opacity-50"
          >
            {submitting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                Verifying...
              </>
            ) : (
              "Sign In"
            )}
          </button>
        </form>

        <div className="pt-2 border-t border-slate-800 flex items-center justify-between gap-2 text-xs">
          <Link
            href="/"
            className="min-h-[44px] inline-flex items-center gap-1.5 text-slate-300 hover:text-white transition"
          >
            <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
            Home
          </Link>
          <Link
            href="/stage"
            className="min-h-[44px] inline-flex items-center text-slate-300 hover:text-white transition"
          >
            LED Stage
          </Link>
        </div>
      </div>
    </main>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <main className="min-h-screen bg-[#060911] text-slate-300 flex items-center justify-center p-6">
          <p className="text-xs tracking-[0.18em] uppercase">Loading login...</p>
        </main>
      }
    >
      <PinLoginForm />
    </Suspense>
  );
}
