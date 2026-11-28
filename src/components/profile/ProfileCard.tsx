"use client";

import { useState, type FormEvent } from "react";
import {
  Building2,
  Check,
  GraduationCap,
  LogIn,
  LogOut,
  Pencil,
  UserPlus,
  X,
} from "lucide-react";
import { useAuth } from "@/components/auth/AuthProvider";
import { useUserProfile } from "@/hooks/useUserProfile";
import {
  MAX_BIO_LENGTH,
  MAX_SEMESTER,
  MAX_UNIVERSITY_LENGTH,
  MAX_USERNAME_LENGTH,
  MIN_SEMESTER,
  ProfileUpdateSchema,
} from "@/lib/auth-validation";
import { cn } from "@/lib/utils";
import { Button, ViewfinderFrame } from "@/components/ui";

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
  const { openAuthModal, logout } = useAuth();
  const { profile, isAuthenticated, isLoading, saveProfile } = useUserProfile();

  const [isEditing, setIsEditing] = useState(false);
  const [draftUsername, setDraftUsername] = useState("");
  const [draftSemester, setDraftSemester] = useState("");
  const [draftUniversity, setDraftUniversity] = useState("");
  const [draftBio, setDraftBio] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [justSaved, setJustSaved] = useState(false);

  function startEditing() {
    setDraftUsername(profile?.username ?? "");
    setDraftSemester(
      typeof profile?.semester === "number" ? String(profile.semester) : ""
    );
    setDraftUniversity(profile?.university ?? "");
    setDraftBio(profile?.bio ?? "");
    setError(null);
    setJustSaved(false);
    setIsEditing(true);
  }

  function handleCancel() {
    setError(null);
    setIsEditing(false);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    const parsed = ProfileUpdateSchema.safeParse({
      username: draftUsername,
      semester: draftSemester,
      university: draftUniversity,
      bio: draftBio,
    });

    if (!parsed.success) {
      setError(
        parsed.error.issues[0]?.message ?? "Please check your profile fields."
      );
      return;
    }

    setIsSaving(true);
    try {
      await saveProfile(parsed.data);
      setIsEditing(false);
      setJustSaved(true);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not save your profile."
      );
    } finally {
      setIsSaving(false);
    }
  }

  if (!isAuthenticated) {
    return (
      <ViewfinderFrame
        className={cn(
          "flex flex-col justify-between gap-4 border border-[var(--border-hairline)] bg-[var(--bg-canvas)]",
          compact ? "p-4" : "p-5 lg:p-6",
          className
        )}
      >
        <div className="space-y-1.5">
          <span className="font-mono text-xs uppercase tracking-[0.12em] text-[var(--text-muted)]">
            {isLoading ? "Checking Account..." : "Guest Mode"}
          </span>
          <h2 className="text-lg font-semibold tracking-[-0.03em] text-[var(--text-primary)]">
            Practicing without an account
          </h2>
          <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
            Sessions and gradings are only kept for this browser tab in guest
            mode. Log in or sign up to save your consultations, scores, and
            profile.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 border-t border-[var(--border-hairline)] pt-3">
          <Button
            type="button"
            variant="primary"
            size="sm"
            disabled={isLoading}
            onClick={() => openAuthModal("signup")}
          >
            <UserPlus className="h-3.5 w-3.5" />
            Sign Up
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={isLoading}
            onClick={() => openAuthModal("login")}
          >
            <LogIn className="h-3.5 w-3.5" />
            Log In
          </Button>
        </div>
      </ViewfinderFrame>
    );
  }

  if (!isEditing && profile) {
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
          hasSummary ? "justify-between gap-6" : "justify-between gap-4",
          className
        )}
      >
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
          <div className="min-w-0 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-xs uppercase tracking-[0.12em] text-[var(--text-muted)]">
                Practitioner Account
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
              @{profile.username}
            </h2>

            {(profile.semester !== null || profile.university) && (
              <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                {profile.semester !== null && (
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface-elevated)] px-2.5 py-0.5 font-mono text-[11px] font-medium tabular-nums text-[var(--accent-secondary)]">
                    <GraduationCap className="h-3.5 w-3.5" />
                    Semester {profile.semester}
                  </span>
                )}
                {profile.university && (
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface-elevated)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--text-secondary)]">
                    <Building2 className="h-3 w-3 text-[var(--accent-primary)]" />
                    {profile.university}
                  </span>
                )}
              </div>
            )}

            {profile.bio && (
              <p className="pt-1 text-xs leading-relaxed text-[var(--text-secondary)]">
                {profile.bio}
              </p>
            )}
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={startEditing}
            >
              <Pencil className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
              Edit Profile
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => void logout()}
              aria-label="Log out"
            >
              <LogOut className="h-3.5 w-3.5" />
              Log Out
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
      <form onSubmit={handleSubmit} className="space-y-3.5">
        <div className="flex items-start justify-between gap-3 border-b border-[var(--border-hairline)] pb-3">
          <div>
            <span className="block font-mono text-xs uppercase tracking-[0.12em] text-[var(--text-muted)]">
              Edit Profile
            </span>
            <h2 className="text-sm font-semibold tracking-[-0.03em] text-[var(--text-primary)] sm:text-base">
              Customize your practitioner details
            </h2>
          </div>

          <button
            type="button"
            onClick={handleCancel}
            aria-label="Cancel profile editing"
            className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-[var(--border-input)] bg-transparent text-[var(--text-secondary)] transition-colors hover:border-[var(--border-bracket)] hover:text-[var(--text-primary)]"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
          <div className="space-y-1.5 sm:col-span-8">
            <label
              htmlFor={compact ? "mobile-profile-username" : "desktop-profile-username"}
              className="block font-mono text-xs uppercase tracking-[0.1em] text-[var(--text-muted)]"
            >
              Username
            </label>
            <input
              id={compact ? "mobile-profile-username" : "desktop-profile-username"}
              type="text"
              value={draftUsername}
              onChange={(e) => setDraftUsername(e.target.value)}
              maxLength={MAX_USERNAME_LENGTH}
              placeholder="e.g. lena.meyer"
              required
              className="h-9 w-full rounded-[2px] border border-[var(--border-input)] bg-[var(--bg-surface-elevated)] px-3 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-primary)] focus:outline-none"
            />
          </div>

          <div className="space-y-1.5 sm:col-span-4">
            <label
              htmlFor={compact ? "mobile-profile-semester" : "desktop-profile-semester"}
              className="block font-mono text-xs uppercase tracking-[0.1em] text-[var(--text-muted)]"
            >
              Semester <span className="lowercase text-[var(--text-muted)]">(optional)</span>
            </label>
            <input
              id={compact ? "mobile-profile-semester" : "desktop-profile-semester"}
              type="number"
              inputMode="numeric"
              min={MIN_SEMESTER}
              max={MAX_SEMESTER}
              step={1}
              value={draftSemester}
              onChange={(e) => setDraftSemester(e.target.value)}
              placeholder="1–24"
              className="h-9 w-full rounded-[2px] border border-[var(--border-input)] bg-[var(--bg-surface-elevated)] px-3 font-mono text-sm tabular-nums text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-primary)] focus:outline-none"
            />
          </div>

          <div className="space-y-1.5 sm:col-span-12">
            <label
              htmlFor={compact ? "mobile-profile-university" : "desktop-profile-university"}
              className="block font-mono text-xs uppercase tracking-[0.1em] text-[var(--text-muted)]"
            >
              University <span className="lowercase text-[var(--text-muted)]">(optional)</span>
            </label>
            <input
              id={compact ? "mobile-profile-university" : "desktop-profile-university"}
              type="text"
              value={draftUniversity}
              onChange={(e) => setDraftUniversity(e.target.value)}
              maxLength={MAX_UNIVERSITY_LENGTH}
              placeholder="e.g. LMU Munich"
              className="h-9 w-full rounded-[2px] border border-[var(--border-input)] bg-[var(--bg-surface-elevated)] px-3 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-primary)] focus:outline-none"
            />
          </div>

          <div className="space-y-1.5 sm:col-span-12">
            <div className="flex items-center justify-between">
              <label
                htmlFor={compact ? "mobile-profile-bio" : "desktop-profile-bio"}
                className="block font-mono text-xs uppercase tracking-[0.1em] text-[var(--text-muted)]"
              >
                Bio <span className="lowercase text-[var(--text-muted)]">(optional)</span>
              </label>
              <span className="font-mono text-[10px] tabular-nums text-[var(--text-muted)]">
                {draftBio.length}/{MAX_BIO_LENGTH}
              </span>
            </div>
            <textarea
              id={compact ? "mobile-profile-bio" : "desktop-profile-bio"}
              rows={2}
              value={draftBio}
              onChange={(e) => setDraftBio(e.target.value)}
              maxLength={MAX_BIO_LENGTH}
              placeholder="Clinical interests, rotation focus..."
              className="w-full resize-none rounded-[2px] border border-[var(--border-input)] bg-[var(--bg-surface-elevated)] px-3 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-primary)] focus:outline-none"
            />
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
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleCancel}
            disabled={isSaving}
          >
            Cancel
          </Button>
          <Button
            type="submit"
            variant="primary"
            size="sm"
            disabled={isSaving}
          >
            <Check className="h-3.5 w-3.5" />
            {isSaving ? "Saving..." : "Save Changes"}
          </Button>
        </div>
      </form>
    </ViewfinderFrame>
  );
}
