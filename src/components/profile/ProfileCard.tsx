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
import { Button, Panel, ProfileAvatar } from "@/components/ui";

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
      <Panel
        className={cn(
          compact
            ? "p-4"
            : hasSummary
              ? "p-5 lg:p-6"
              : "p-4 lg:px-5 lg:py-4",
          "flex flex-col",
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
              className="border-primary/40"
            />

            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-[10px] uppercase tracking-widest text-secondary">
                  Practitioner Profile
                </span>
                {justSaved && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-primary/40 bg-primary/10 px-2 py-0.5 font-mono text-[10px] font-medium text-foreground dark:text-primary">
                    <Check className="h-2.5 w-2.5 text-primary" />
                    Saved
                  </span>
                )}
              </div>

              <h2
                className={cn(
                  "truncate font-semibold tracking-tight text-foreground",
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
                <span className="inline-flex items-center gap-1.5 rounded-full border border-secondary/40 bg-secondary/10 px-2.5 py-0.5 font-mono text-[11px] font-medium text-secondary">
                  <GraduationCap className="h-3.5 w-3.5" />
                  Semester {profile.semester}
                </span>
              </div>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <Button
              variant="outline"
              size={compact || !hasSummary ? "sm" : "md"}
              onClick={startEditing}
              className={cn(
                "rounded-full px-3.5",
                compact && "w-full sm:w-auto"
              )}
            >
              <Pencil className="h-3.5 w-3.5 text-primary" />
              Edit Profile
            </Button>
          </div>
        </div>

        {summaryItems && summaryItems.length > 0 && (
          <div className="relative px-4 py-3">
            <span
              aria-hidden="true"
              className="pointer-events-none absolute left-0 top-0 h-2.5 w-2.5 border-l border-t border-border-strong"
            />
            <span
              aria-hidden="true"
              className="pointer-events-none absolute right-0 top-0 h-2.5 w-2.5 border-r border-t border-border-strong"
            />
            <span
              aria-hidden="true"
              className="pointer-events-none absolute bottom-0 left-0 h-2.5 w-2.5 border-b border-l border-border-strong"
            />
            <span
              aria-hidden="true"
              className="pointer-events-none absolute bottom-0 right-0 h-2.5 w-2.5 border-b border-r border-border-strong"
            />
            <dl className="grid grid-cols-2 gap-y-3 divide-border sm:grid-cols-4 sm:divide-x">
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
                  <dt className="text-[11px] text-muted">{item.label}</dt>
                  <dd className="mt-1 font-mono text-base font-semibold tabular-nums text-foreground">
                    {item.value}
                  </dd>
                </div>
              ))}
            </dl>
          </div>
        )}
      </Panel>
    );
  }

  return (
    <Panel className={cn(compact ? "p-4" : "p-6 lg:p-7", className)}>
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-primary/40 bg-primary/10 text-primary">
              {hasProfile ? (
                <Pencil className="h-4 w-4" />
              ) : (
                <UserPlus className="h-4 w-4" />
              )}
            </div>
            <div>
              <h2
                className={cn(
                  "font-semibold tracking-tight text-foreground",
                  compact ? "text-sm" : "text-lg"
                )}
              >
                {hasProfile ? "Edit Profile" : "Create Your Profile"}
              </h2>
            </div>
          </div>

          {hasProfile && (
            <button
              type="button"
              onClick={handleCancel}
              aria-label="Cancel editing"
              className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-border bg-surface-muted/60 text-muted transition-colors hover:border-primary hover:text-foreground"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        <div
          className={cn(
            "flex gap-4",
            compact
              ? "flex-col"
              : "flex-col md:flex-row md:items-start md:gap-6"
          )}
        >
          {/* Avatar Upload Control */}
          <div className="flex items-center gap-3.5 md:flex-col md:items-center md:gap-2.5">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              aria-label="Upload profile photo"
              className="group relative rounded-2xl focus-visible:outline-none"
            >
              <ProfileAvatar
                avatarDataUrl={draftAvatarDataUrl}
                name={draftName}
                size={compact ? "lg" : "xl"}
                className="transition-colors group-hover:border-primary"
              />
              <span className="absolute -bottom-1 -right-1 flex h-7 w-7 items-center justify-center rounded-full border border-border bg-surface text-primary shadow-subtle transition-colors group-hover:border-primary group-hover:bg-primary group-hover:text-primary-foreground">
                <Camera className="h-3.5 w-3.5" />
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
                className="rounded-full"
              >
                <Camera className="h-3.5 w-3.5 text-primary" />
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
                  className="rounded-full text-muted hover:text-foreground"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Remove
                </Button>
              )}
            </div>
          </div>

          {/* Text Inputs: Name & Semester */}
          <div className="grid flex-1 grid-cols-1 gap-3.5 sm:grid-cols-12">
            <div className="space-y-1.5 sm:col-span-8">
              <label
                htmlFor={compact ? "mobile-profile-name" : "desktop-profile-name"}
                className="block font-mono text-[11px] uppercase tracking-wider text-secondary"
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
                className="h-10 w-full rounded-xl border border-border bg-surface-muted/40 px-3.5 text-sm text-foreground placeholder:text-muted focus:border-primary focus:outline-none"
              />
            </div>

            <div className="space-y-1.5 sm:col-span-4">
              <label
                htmlFor={
                  compact
                    ? "mobile-profile-semester"
                    : "desktop-profile-semester"
                }
                className="block font-mono text-[11px] uppercase tracking-wider text-secondary"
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
                className="h-10 w-full rounded-xl border border-border bg-surface-muted/40 px-3.5 font-mono text-sm text-foreground placeholder:text-muted focus:border-primary focus:outline-none"
              />
            </div>
          </div>
        </div>

        {error && (
          <p
            role="alert"
            className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-600 dark:text-red-400"
          >
            {error}
          </p>
        )}

        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border pt-3.5">
          {hasProfile && (
            <Button
              type="button"
              variant="outline"
              size={compact ? "sm" : "md"}
              onClick={handleCancel}
              className="rounded-full px-4"
            >
              Cancel
            </Button>
          )}
          <Button
            type="submit"
            variant="primary"
            size={compact ? "sm" : "md"}
            disabled={isProcessingImage}
            className="rounded-full px-5"
          >
            <Check className="h-3.5 w-3.5" />
            {hasProfile ? "Save Changes" : "Create Profile"}
          </Button>
        </div>
      </form>
    </Panel>
  );
}
