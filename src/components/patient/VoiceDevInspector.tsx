"use client";

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { ChevronDown, ChevronUp, RotateCcw, SlidersHorizontal } from "lucide-react";
import {
  CURATED_GEMINI_VOICES,
  DEFAULT_GEMINI_LIVE_MODEL,
  getCuratedGeminiVoice,
  type CuratedGeminiVoice,
  type CuratedGeminiVoiceName,
  type VoiceConfigResponse,
  type VoiceProvider,
  type VoiceStatus,
} from "@/modules/voice/types";

export interface VoiceDevInspectorProps {
  /** Active voice name resolved for the patient/speaker (e.g. from speakerMeta.voiceName) */
  resolvedVoiceName?: string;
  /** Optional controlled dev voice override */
  voiceOverride?: string | null;
  /** Callback when developer selects or clears a voice override */
  onVoiceOverrideChange?: (voiceName: CuratedGeminiVoiceName | null) => void;
  /** Current voice connection status */
  connectionState?: VoiceStatus;
  /** Active model name (defaults to /api/voice/config model or DEFAULT_GEMINI_LIVE_MODEL) */
  modelName?: string;
  /** Optional active provider */
  provider?: VoiceProvider;
  /** Force visibility regardless of NODE_ENV or ?dev=1 */
  forceVisible?: boolean;
  /** Optional positioning/layout classes */
  className?: string;
}

const STATUS_DOT_COLOR: Record<VoiceStatus, string> = {
  connected: "var(--accent-secondary, #9BE25A)",
  connecting: "var(--accent-primary, #69D1FA)",
  reconnecting: "#E5B54F",
  error: "#F43F5E",
  disconnected: "var(--text-muted, #8B94A0)",
  idle: "var(--text-muted, #8B94A0)",
};

const emptySubscribe = () => () => {};
const getDevQuerySnapshot = () =>
  typeof window !== "undefined" &&
  new URLSearchParams(window.location.search).get("dev") === "1";
const getDevQueryServerSnapshot = () => false;

export function VoiceDevInspector({
  resolvedVoiceName,
  voiceOverride,
  onVoiceOverrideChange,
  connectionState = "idle",
  modelName,
  provider,
  forceVisible = false,
  className = "",
}: VoiceDevInspectorProps) {
  const devQueryEnabled = useSyncExternalStore(
    emptySubscribe,
    getDevQuerySnapshot,
    getDevQueryServerSnapshot
  );
  const [isOpen, setIsOpen] = useState(false);
  const [localOverride, setLocalOverride] = useState<CuratedGeminiVoiceName | null>(
    null
  );
  const [serverConfig, setServerConfig] = useState<VoiceConfigResponse | null>(
    null
  );

  const isDevEnv = process.env.NODE_ENV !== "production";

  const isVisible = forceVisible || isDevEnv || devQueryEnabled;

  useEffect(() => {
    if (!isVisible) return;
    let cancelled = false;
    fetch("/api/voice/config", { cache: "no-store" })
      .then(async (res) => {
        if (!res.ok) return null;
        return (await res.json()) as VoiceConfigResponse;
      })
      .then((cfg) => {
        if (!cancelled && cfg) {
          setServerConfig(cfg);
        }
      })
      .catch(() => {
        // Offline / test fallback uses static DEFAULT_GEMINI_LIVE_MODEL & CURATED_GEMINI_VOICES
      });
    return () => {
      cancelled = true;
    };
  }, [isVisible]);

  const effectiveOverride =
    voiceOverride !== undefined ? voiceOverride : localOverride;

  const curatedCatalog: readonly CuratedGeminiVoice[] =
    serverConfig?.curatedVoices?.length
      ? serverConfig.curatedVoices
      : CURATED_GEMINI_VOICES;

  const activeVoice = useMemo(
    () =>
      getCuratedGeminiVoice(
        resolvedVoiceName ?? serverConfig?.activeVoice?.name,
        effectiveOverride ?? undefined
      ),
    [resolvedVoiceName, serverConfig?.activeVoice?.name, effectiveOverride]
  );

  const activeModel =
    modelName?.trim() || serverConfig?.model || DEFAULT_GEMINI_LIVE_MODEL;
  const activeProvider = provider ?? serverConfig?.provider ?? "gemini";

  if (!isVisible) return null;

  const handleSelectVoice = (nextValue: string) => {
    const nextOverride = nextValue
      ? (nextValue as CuratedGeminiVoiceName)
      : null;
    if (voiceOverride === undefined) {
      setLocalOverride(nextOverride);
    }
    onVoiceOverrideChange?.(nextOverride);
  };

  const handleResetOverride = () => {
    if (voiceOverride === undefined) {
      setLocalOverride(null);
    }
    onVoiceOverrideChange?.(null);
  };

  const positionClass = className || "fixed bottom-3 right-3 z-50";

  return (
    <div
      className={`${positionClass} flex flex-col items-end gap-2 font-mono text-[11px]`}
      data-testid="voice-dev-inspector"
    >
      {isOpen && (
        <div
          className="w-[310px] rounded-[2px] border p-3 backdrop-blur-md"
          style={{
            backgroundColor: "var(--bg-canvas, #0B0E11)",
            borderColor: "var(--border-hairline, rgba(255,255,255,0.12))",
            color: "var(--text-primary, #F3F5F7)",
          }}
        >
          <div
            className="flex items-center justify-between border-b pb-2 mb-2.5"
            style={{
              borderColor: "var(--border-hairline, rgba(255,255,255,0.12))",
            }}
          >
            <span
              className="text-[10px] font-semibold uppercase tracking-[0.14em]"
              style={{ color: "var(--accent-primary, #69D1FA)" }}
            >
              Voice Telemetry · Dev
            </span>
            <span className="inline-flex items-center gap-1.5 text-[10px] uppercase tracking-wider tabular-nums">
              <span
                className="h-1.5 w-1.5 rounded-full"
                style={{ backgroundColor: STATUS_DOT_COLOR[connectionState] }}
              />
              {connectionState}
            </span>
          </div>

          <dl className="grid grid-cols-[92px_1fr] gap-y-1.5 gap-x-2 text-[11px] leading-snug">
            <dt
              className="uppercase tracking-wider text-[10px]"
              style={{ color: "var(--text-muted, #8B94A0)" }}
            >
              Model
            </dt>
            <dd className="tabular-nums font-medium truncate">
              {activeModel}
              <span
                className="ml-1.5 text-[10px]"
                style={{ color: "var(--text-muted, #8B94A0)" }}
              >
                ({activeProvider})
              </span>
            </dd>

            <dt
              className="uppercase tracking-wider text-[10px]"
              style={{ color: "var(--text-muted, #8B94A0)" }}
            >
              Voice
            </dt>
            <dd className="flex items-center gap-1.5 font-medium">
              <span>{activeVoice.name}</span>
              <span
                className="rounded-[2px] border px-1 py-px text-[9px] uppercase tracking-wider"
                style={{
                  borderColor: "var(--border-hairline, rgba(255,255,255,0.14))",
                  color: "var(--accent-secondary, #9BE25A)",
                }}
              >
                {activeVoice.gender} · {activeVoice.ageArchetype.replace("_", " ")}
              </span>
            </dd>

            <dt
              className="uppercase tracking-wider text-[10px]"
              style={{ color: "var(--text-muted, #8B94A0)" }}
            >
              Affect
            </dt>
            <dd
              className="text-[11px]"
              style={{ color: "var(--text-secondary, #B4BCC6)" }}
            >
              {activeVoice.affectArchetype}
            </dd>

            <dt
              className="uppercase tracking-wider text-[10px]"
              style={{ color: "var(--text-muted, #8B94A0)" }}
            >
              Clinical Fit
            </dt>
            <dd
              className="text-[11px]"
              style={{ color: "var(--text-secondary, #B4BCC6)" }}
            >
              {activeVoice.clinicalFit}
            </dd>
          </dl>

          <div
            className="mt-3 pt-2.5 border-t flex flex-col gap-1.5"
            style={{
              borderColor: "var(--border-hairline, rgba(255,255,255,0.12))",
            }}
          >
            <div className="flex items-center justify-between">
              <label
                htmlFor="voice-dev-override-select"
                className="text-[10px] uppercase tracking-wider"
                style={{ color: "var(--text-muted, #8B94A0)" }}
              >
                Quick Voice Override
              </label>
              {effectiveOverride && (
                <button
                  type="button"
                  onClick={handleResetOverride}
                  className="inline-flex items-center gap-1 text-[10px] hover:underline cursor-pointer"
                  style={{ color: "var(--accent-primary, #69D1FA)" }}
                >
                  <RotateCcw className="h-2.5 w-2.5" />
                  Reset
                </button>
              )}
            </div>
            <select
              id="voice-dev-override-select"
              aria-label="Quick voice override"
              value={effectiveOverride ?? ""}
              onChange={(e) => handleSelectVoice(e.target.value)}
              className="h-7 w-full rounded-[2px] border px-2 text-[11px] outline-none cursor-pointer"
              style={{
                backgroundColor: "var(--bg-surface-elevated, #11151A)",
                borderColor: "var(--border-hairline, rgba(255,255,255,0.16))",
                color: "var(--text-primary, #F3F5F7)",
              }}
            >
              <option value="">
                Auto ({getCuratedGeminiVoice(resolvedVoiceName).name})
              </option>
              {curatedCatalog.map((v) => (
                <option key={v.name} value={v.name}>
                  {v.name} — {v.gender}, {v.affectArchetype}
                </option>
              ))}
            </select>
          </div>
        </div>
      )}

      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        aria-expanded={isOpen}
        aria-label="Toggle voice developer inspector"
        className="inline-flex items-center gap-2 rounded-full border px-3 py-1 text-[11px] backdrop-blur-md transition-colors cursor-pointer tabular-nums"
        style={{
          backgroundColor: "var(--bg-canvas, #0B0E11)",
          borderColor: effectiveOverride
            ? "var(--accent-primary, #69D1FA)"
            : "var(--border-hairline, rgba(255,255,255,0.16))",
          color: "var(--text-primary, #F3F5F7)",
        }}
      >
        <span
          className="h-1.5 w-1.5 rounded-full shrink-0"
          style={{ backgroundColor: STATUS_DOT_COLOR[connectionState] }}
        />
        <SlidersHorizontal
          className="h-3 w-3 shrink-0"
          style={{ color: "var(--accent-primary, #69D1FA)" }}
        />
        <span>{activeModel}</span>
        <span style={{ color: "var(--text-muted, #8B94A0)" }}>·</span>
        <span style={{ color: "var(--accent-secondary, #9BE25A)" }}>
          {activeVoice.name}
        </span>
        {effectiveOverride && (
          <span
            className="text-[9px] uppercase tracking-wider"
            style={{ color: "var(--accent-primary, #69D1FA)" }}
          >
            OVR
          </span>
        )}
        {isOpen ? (
          <ChevronDown className="h-3 w-3 opacity-70" />
        ) : (
          <ChevronUp className="h-3 w-3 opacity-70" />
        )}
      </button>
    </div>
  );
}
