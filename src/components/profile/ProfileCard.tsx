"use client";

import { useRef, useState, type ChangeEvent, type FormEvent } from "react";
import {
  Camera,
  Check,
  GraduationCap,
  Pencil,
  Trash2,
  UserPlus,
  X,
} from "lucide-react";
import { useUserProfile } from "@/hooks/useUserProfile";
import {
  MAX_NAME_LENGTH,
  MAX_SEMESTER,
  MIN_SEMESTER,
  processAvatarFile,
} from "@/lib/user-profile";
import { cn } from "@/lib/utils";
import { Button, ProfileAvatar, ViewfinderFrame } from "@/components/ui";

export interface ProfileSummaryItem {
  label: string;
  value: string;
}

export interface ProfileCardProps {
  compact?: boolean;
  summaryItems?: ProfileSummaryItem[];
  className?: string;
}

export function ProfileCard({
  compact = false,
  summaryItems,
  className,
}: ProfileCardProps) {
  const { profile, hasProfile, saveProfile } = useUserProfile();

  const [isEditing, setIsEditing] = useState(false);
  const [draftName, setDraftName] = useState("");
  const [draftSemester, setDraftSemester] = useState("1");
  const [draftAvatarDataUrl, setDraftAvatarDataUrl] = useState<string | null>(
    null
  );
  const [isProcessingImage, setIsProcessingImage] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [justSaved, setJustSaved] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const showForm = !hasProfile || isEditing;

  function startEditing() {
    setDraftName(profile?.name ?? "");
    setDraftSemester(profile ? String(profile.semester) : "1");
    setDraftAvatarDataUrl(profile?.avatarDataUrl ?? null);
    setError(null);
    setJustSaved(false);
    setIsEditing(true);
  }

  function handleCancel() {
    setError(null);
    setIsEditing(false);
  }

  async function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    setError(null);
    setIsProcessingImage(true);
    try {
      const dataUrl = await processAvatarFile(file);
      setDraftAvatarDataUrl(dataUrl);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to process selected image."
      );
    } finally {
      setIsProcessingImage(false);
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    const trimmedName = draftName.trim();
    if (!trimmedName) {
      setError("Please enter your name.");
      return;
    }

    const parsedSemester = Number(draftSemester);
    if (
      !draftSemester.trim() ||
      !Number.isInteger(parsedSemester) ||
      parsedSemester < MIN_SEMESTER ||
      parsedSemester > MAX_SEMESTER
    ) {
      setError(
        `Please enter a valid semester between ${MIN_SEMESTER} and ${MAX_SEMESTER}.`
      );
      return;
    }

    try {
      saveProfile({
        name: trimmedName,
        semester: parsedSemester,
        avatarDataUrl: draftAvatarDataUrl,
      });
      setIsEditing(false);
      setJustSaved(true);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not save your profile."
      );
    }
  }

  if (!showForm && profile) {
    const hasSummary = Boolean(summaryItems && summaryItems.length > 0);
    return (
      <ViewfinderFrame
        className={cn(
          "flex flex-col border border-[var(--border-hairline)] bg-[var(--bg-canvas)]",
          compact
            ? "p-4"
            : hasSummary
              ? "p-5 lg:p-6"
              : "p-5 lg:px-6 lg:py-5",
          hasSummary ? "justify-between gap-6" : "justify-center",
          className
        )}
      >
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <div className="flex min-w-0 items-center gap-3.5">
            <ProfileAvatar
              avatarDataUrl={profile.avatarDataUrl}
              name={profile.name}
              size={compact ? "lg" : hasSummary ? "xl" : "lg"}
            />

            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-xs uppercase tracking-[0.12em] text-[var(--text-muted)]">
                  Practitioner Profile
                </span>
                {justSaved && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-[var(--accent-primary)]/45 bg-[var(--accent-primary-soft)] px-2 py-0.5 font-mono text-[10px] font-medium text-[var(--accent-primary)]">
                    <Check className="h-2.5 w-2.5" />
                    Saved
                  </span>
                )}
              </div>

              <h2
                className={cn(
                  "truncate font-semibold tracking-[-0.03em] text-[var(--text-primary)]",
                  compact
                    ? "text-base"
                    : hasSummary
                      ? "text-xl sm:text-2xl"
                      : "text-lg sm:text-xl"
                )}
              >
                {profile.name}
              </h2>

              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface-elevated)] px-2.5 py-0.5 font-mono text-[11px] font-medium tabular-nums text-[var(--accent-secondary)]">
                  <GraduationCap className="h-3.5 w-3.5" />
                  Semester {profile.semester}
                </span>
              </div>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={startEditing}
              className={cn(compact && "w-full sm:w-auto")}
            >
              <Pencil className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
              Edit Profile
            </Button>
          </div>
        </div>

        {summaryItems && summaryItems.length > 0 && (
          <div className="border-t border-[var(--border-hairline)] pt-4">
            <dl className="grid grid-cols-2 gap-y-3 divide-[var(--border-hairline)] sm:grid-cols-4 sm:divide-x">
              {summaryItems.map((item, idx) => (
                <div
                  key={item.label}
                  className={cn(
                    idx === 0
                      ? "sm:pr-3"
                      : idx === summaryItems.length - 1
                        ? "sm:pl-3"
                        : "sm:px-3"
                  )}
                >
                  <dt className="font-mono text-[11px] uppercase tracking-[0.08em] text-[var(--text-muted)]">
                    {item.label}
                  </dt>
                  <dd className="mt-1 font-mono text-base font-semibold tabular-nums text-[var(--text-primary)]">
                    {item.value}
                  </dd>
                </div>
              ))}
            </dl>
          </div>
        )}
      </ViewfinderFrame>
    );
  }

  return (
    <ViewfinderFrame
      className={cn(
        "border border-[var(--border-hairline)] bg-[var(--bg-canvas)]",
        compact ? "p-4" : "p-5 lg:p-6",
        className
      )}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="flex items-start justify-between gap-3 border-b border-[var(--border-hairline)] pb-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[2px] border border-[var(--border-hairline)] bg-[var(--bg-surface-elevated)] text-[var(--accent-primary)]">
              <UserPlus className="h-4 w-4" />
            </div>
            <div>
              <span className="block font-mono text-xs uppercase tracking-[0.12em] text-[var(--text-muted)]">
                {hasProfile ? "Edit Profile" : "Practitioner Setup"}
              </span>
              <h2 className="text-sm font-semibold tracking-[-0.03em] text-[var(--text-primary)] sm:text-base">
                {hasProfile
                  ? "Update your student profile"
                  : "Set up your student profile"}
              </h2>
            </div>
          </div>

          {hasProfile && (
            <button
              type="button"
              onClick={handleCancel}
              aria-label="Cancel profile editing"
              className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-[var(--border-input)] bg-transparent text-[var(--text-secondary)] transition-colors hover:border-[var(--border-bracket)] hover:text-[var(--text-primary)]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        <div className="flex flex-col gap-4 md:flex-row md:items-center">
          {/* Avatar Upload / Preview */}
          <div className="flex items-center gap-3.5 md:flex-col md:items-center md:gap-2">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={isProcessingImage}
              aria-label="Upload profile photo"
              className="group relative rounded-[2px] focus:outline-none focus-visible:ring-1 focus-visible:ring-[var(--accent-primary)]"
            >
              <ProfileAvatar
                avatarDataUrl={draftAvatarDataUrl}
                name={draftName}
                size={compact ? "lg" : "lg"}
              />
              <span className="absolute -bottom-1 -right-1 flex h-6 w-6 items-center justify-center rounded-full border border-[var(--border-input)] bg-[var(--bg-surface-elevated)] text-[var(--accent-primary)] transition-colors group-hover:border-[var(--accent-primary)] group-hover:bg-[var(--accent-primary)] group-hover:text-[var(--text-on-accent)]">
                <Camera className="h-3 w-3" />
              </span>
            </button>

            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              onChange={handleFileChange}
              aria-label="Profile photo file input"
              className="sr-only"
            />

            <div className="flex flex-wrap items-center gap-2 md:justify-center">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={isProcessingImage}
                onClick={() => fileInputRef.current?.click()}
              >
                <Camera className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
                {isProcessingImage
                  ? "Processing..."
                  : draftAvatarDataUrl
                    ? "Change Photo"
                    : "Upload Photo"}
              </Button>

              {draftAvatarDataUrl && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setDraftAvatarDataUrl(null)}
                  aria-label="Remove profile photo"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Remove
                </Button>
              )}
            </div>
          </div>

          {/* Text Inputs: Name & Semester */}
          <div className="grid flex-1 grid-cols-1 gap-3 sm:grid-cols-12">
            <div className="space-y-1.5 sm:col-span-8">
              <label
                htmlFor={compact ? "mobile-profile-name" : "desktop-profile-name"}
                className="block font-mono text-xs uppercase tracking-[0.1em] text-[var(--text-muted)]"
              >
                Name
              </label>
              <input
                id={compact ? "mobile-profile-name" : "desktop-profile-name"}
                type="text"
                value={draftName}
                onChange={(e) => setDraftName(e.target.value)}
                maxLength={MAX_NAME_LENGTH}
                placeholder="e.g. Lena Meyer"
                required
                className="h-9 w-full rounded-[2px] border border-[var(--border-input)] bg-[var(--bg-surface-elevated)] px-3 text-base text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-primary)] focus:outline-none sm:text-sm"
              />
            </div>

            <div className="space-y-1.5 sm:col-span-4">
              <label
                htmlFor={
                  compact
                    ? "mobile-profile-semester"
                    : "desktop-profile-semester"
                }
                className="block font-mono text-xs uppercase tracking-[0.1em] text-[var(--text-muted)]"
              >
                Semester
              </label>
              <input
                id={
                  compact
                    ? "mobile-profile-semester"
                    : "desktop-profile-semester"
                }
                type="number"
                inputMode="numeric"
                min={MIN_SEMESTER}
                max={MAX_SEMESTER}
                step={1}
                value={draftSemester}
                onChange={(e) => setDraftSemester(e.target.value)}
                placeholder="e.g. 5"
                required
                className="h-9 w-full rounded-[2px] border border-[var(--border-input)] bg-[var(--bg-surface-elevated)] px-3 font-mono text-base tabular-nums text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-primary)] focus:outline-none sm:text-sm"
              />
            </div>
          </div>
        </div>

        {error && (
          <p
            role="alert"
            className="rounded-[2px] border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-500 dark:text-red-400"
          >
            {error}
          </p>
        )}

        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[var(--border-hairline)] pt-3">
          {hasProfile && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleCancel}
            >
              Cancel
            </Button>
          )}
          <Button
            type="submit"
            variant="primary"
            size="sm"
            disabled={isProcessingImage}
          >
            <Check className="h-3.5 w-3.5" />
            {hasProfile ? "Save Changes" : "Create Profile"}
          </Button>
        </div>
      </form>
    </ViewfinderFrame>
  );
}
