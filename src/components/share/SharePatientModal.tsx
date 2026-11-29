"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  Check,
  Copy,
  Share2,
  ShieldCheck,
  X,
} from "lucide-react";
import {
  buildShareUrl,
  formatSharedSpecialtyLabel,
  type SharePatientResponse,
} from "@/lib/shared-patients";
import { Button, ViewfinderFrame, buttonVariants } from "@/components/ui";

export interface SharePatientModalProps {
  open: boolean;
  onClose: () => void;
  shareResult: SharePatientResponse | null;
  isLoading?: boolean;
  error?: string | null;
  startHref?: string | null;
  onStartPracticing?: () => void;
}

export function SharePatientModal({
  open,
  onClose,
  shareResult,
  isLoading = false,
  error = null,
  startHref = null,
  onStartPracticing,
}: SharePatientModalProps) {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 2500);
    return () => clearTimeout(timer);
  }, [copied]);

  if (!open) return null;

  const shareUrl = shareResult ? buildShareUrl(shareResult.token) : "";
  const preview = shareResult?.preview;

  async function handleCopy() {
    if (!shareUrl) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
    } catch {
      const input = document.getElementById(
        "share-patient-url-input"
      ) as HTMLInputElement | null;
      if (input) {
        input.select();
        document.execCommand("copy");
        setCopied(true);
      }
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="share-patient-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--bg-backdrop)] p-4 backdrop-blur-[2px]"
    >
      <div
        aria-hidden="true"
        className="fixed inset-0"
        onClick={onClose}
      />
      <ViewfinderFrame className="relative z-10 w-full max-w-md border border-[var(--border-hairline)] bg-[var(--bg-surface-elevated)] p-6">
        <div className="flex items-start justify-between gap-4 border-b border-[var(--border-hairline)] pb-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--accent-primary)]">
              <Share2 className="h-3 w-3" />
              <span>Shareable Patient Blueprint</span>
            </div>
            <h2
              id="share-patient-modal-title"
              className="text-lg font-semibold tracking-[-0.02em] text-[var(--text-primary)]"
            >
              {preview ? preview.patientName : "Share patient case"}
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close share dialog"
            className="text-[var(--text-muted)] transition-colors hover:text-[var(--text-primary)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 space-y-4">
          {isLoading ? (
            <div className="py-6 text-center font-mono text-xs text-[var(--text-muted)]">
              Generating shareable link…
            </div>
          ) : error ? (
            <div
              role="alert"
              className="flex items-start gap-2.5 border border-rose-600/40 bg-rose-500/10 px-3.5 py-3 text-xs leading-relaxed text-[var(--text-primary)] dark:border-rose-500/40"
            >
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
              <span>{error}</span>
            </div>
          ) : preview ? (
            <>
              <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] text-[var(--text-secondary)]">
                <span className="rounded-[2px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2 py-0.5">
                  {formatSharedSpecialtyLabel(preview.specialty)}
                </span>
                <span className="rounded-[2px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2 py-0.5 text-[var(--accent-primary)]">
                  Lv.{preview.difficulty}
                </span>
                {preview.patientAge !== null && (
                  <span className="rounded-[2px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2 py-0.5">
                    {preview.patientAge}y
                    {preview.patientSex ? ` · ${preview.patientSex}` : ""}
                  </span>
                )}
                {preview.personalityLabel && (
                  <span className="rounded-[2px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2 py-0.5">
                    {preview.personalityLabel}
                  </span>
                )}
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="share-patient-url-input"
                  className="block font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--text-muted)]"
                >
                  Shareable Link
                </label>
                <div className="flex items-stretch gap-2">
                  <input
                    id="share-patient-url-input"
                    type="text"
                    readOnly
                    value={shareUrl}
                    onFocus={(e) => e.currentTarget.select()}
                    className="min-w-0 flex-1 rounded-[2px] border border-[var(--border-input)] bg-[var(--bg-canvas)] px-3 py-2 font-mono text-xs text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
                  />
                  <Button
                    type="button"
                    variant="primary"
                    size="sm"
                    onClick={() => void handleCopy()}
                    className="shrink-0"
                  >
                    {copied ? (
                      <>
                        <Check className="h-3.5 w-3.5" />
                        Copied
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" />
                        Copy Link
                      </>
                    )}
                  </Button>
                </div>
              </div>

              <div className="flex items-start gap-2.5 border-l-2 border-l-[var(--accent-primary)] bg-[var(--bg-canvas)] px-3 py-2.5 text-xs leading-relaxed text-[var(--text-secondary)]">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent-primary)]" />
                <span>
                  Recipients practice on the same patient starting completely
                  from scratch — turn 1, 00:00 timer, and 0 findings. Your
                  chat history and evaluation are never shared.
                </span>
              </div>
            </>
          ) : null}
        </div>

        <div className="mt-6 flex flex-wrap items-center justify-end gap-2.5 border-t border-[var(--border-hairline)] pt-4">
          <Button type="button" variant="outline" size="sm" onClick={onClose}>
            Done
          </Button>
          {preview && startHref && !error && (
            <Link
              href={startHref}
              onClick={onStartPracticing}
              className={buttonVariants({ variant: "primary", size: "sm" })}
            >
              <span>Start Practicing</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          )}
        </div>
      </ViewfinderFrame>
    </div>
  );
}
