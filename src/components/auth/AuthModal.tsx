"use client";

import {
  useEffect,
  useState,
  type FormEvent,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";
import { AlertTriangle, Eye, EyeOff, Lock, UserCheck, UserPlus, X } from "lucide-react";
import { useAuth, type AuthModalMode } from "@/components/auth/AuthProvider";
import {
  MAX_PASSWORD_LENGTH,
  MAX_USERNAME_LENGTH,
  MIN_PASSWORD_LENGTH,
  MIN_USERNAME_LENGTH,
  SignupSchema,
} from "@/lib/auth-validation";
import { getGuestSessionsForImport } from "@/lib/chat-sessions";
import { cn } from "@/lib/utils";
import { Button, ViewfinderFrame } from "@/components/ui";

export interface AuthModalProps {
  open: boolean;
  mode: AuthModalMode;
  onModeChange: (mode: AuthModalMode) => void;
  onClose: () => void;
}

export function AuthModal({
  open,
  mode,
  onModeChange,
  onClose,
}: AuthModalProps) {
  const { login, signup } = useAuth();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [importGuest, setImportGuest] = useState(
    () => open && getGuestSessionsForImport().length > 0
  );
  const [guestCount] = useState(() =>
    open ? getGuestSessionsForImport().length : 0
  );
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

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

  if (!open) return null;

  async function submitForm() {
    if (isSubmitting) return;
    setError(null);

    if (mode === "signup") {
      const parsed = SignupSchema.safeParse({
        username,
        password,
        confirmPassword,
      });
      if (!parsed.success) {
        setError(parsed.error.issues[0]?.message ?? "Invalid sign-up details.");
        return;
      }
      setIsSubmitting(true);
      try {
        await signup({
          username: parsed.data.username,
          password: parsed.data.password,
          confirmPassword: parsed.data.confirmPassword,
          importGuestSessions: importGuest,
        });
        onClose();
      } catch (err) {
        setError(
          err instanceof Error ? err.message : "Unable to create account."
        );
      } finally {
        setIsSubmitting(false);
      }
      return;
    }

    const trimmedUsername = username.trim();
    if (!trimmedUsername) {
      setError("Please enter your username.");
      return;
    }
    if (!password) {
      setError("Please enter your password.");
      return;
    }

    setIsSubmitting(true);
    try {
      await login({
        username: trimmedUsername,
        password,
        importGuestSessions: importGuest,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to log in.");
    } finally {
      setIsSubmitting(false);
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void submitForm();
  }

  function handleFormKeyDown(event: ReactKeyboardEvent<HTMLFormElement>) {
    if (
      event.key !== "Enter" ||
      event.shiftKey ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      event.nativeEvent.isComposing
    ) {
      return;
    }
    const target = event.target as HTMLElement | null;
    if (target?.closest("button")) {
      return;
    }
    event.preventDefault();
    void submitForm();
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--bg-backdrop)] px-4 py-6 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md"
        onClick={(event) => event.stopPropagation()}
      >
        <ViewfinderFrame className="border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-5 shadow-2xl sm:p-6">
          {/* Header */}
          <div className="flex items-start justify-between gap-3 border-b border-[var(--border-hairline)] pb-4">
            <div className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[2px] border border-[var(--border-hairline)] bg-[var(--bg-surface-elevated)] text-[var(--accent-primary)]">
                {mode === "signup" ? (
                  <UserPlus className="h-4 w-4" />
                ) : (
                  <UserCheck className="h-4 w-4" />
                )}
              </div>
              <div>
                <span className="block font-mono text-[11px] uppercase tracking-[0.12em] text-[var(--text-muted)]">
                  Clinico Account
                </span>
                <h2
                  id="auth-modal-title"
                  className="text-base font-semibold tracking-[-0.03em] text-[var(--text-primary)]"
                >
                  {mode === "signup"
                    ? "Create your account"
                    : "Log in to your account"}
                </h2>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close authentication modal"
              className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-[var(--border-input)] text-[var(--text-secondary)] transition-colors hover:border-[var(--border-bracket)] hover:text-[var(--text-primary)]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          {/* Mode Tabs */}
          <div
            role="tablist"
            aria-label="Authentication mode"
            className="mt-4 grid grid-cols-2 gap-1.5 rounded-[2px] border border-[var(--border-hairline)] bg-[var(--bg-surface-elevated)] p-1"
          >
            <button
              type="button"
              role="tab"
              aria-selected={mode === "login"}
              onClick={() => onModeChange("login")}
              className={cn(
                "h-8 rounded-[2px] font-mono text-xs font-medium uppercase tracking-[0.08em] transition-colors",
                mode === "login"
                  ? "bg-[var(--bg-canvas)] text-[var(--text-primary)] shadow-sm"
                  : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              )}
            >
              Log In
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === "signup"}
              onClick={() => onModeChange("signup")}
              className={cn(
                "h-8 rounded-[2px] font-mono text-xs font-medium uppercase tracking-[0.08em] transition-colors",
                mode === "signup"
                  ? "bg-[var(--bg-canvas)] text-[var(--text-primary)] shadow-sm"
                  : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              )}
            >
              Sign Up
            </button>
          </div>

          <form
            onSubmit={handleSubmit}
            onKeyDown={handleFormKeyDown}
            noValidate
            className="mt-4 space-y-3.5"
          >
            {mode === "signup" && (
              <div className="flex items-start gap-2.5 rounded-[2px] border border-amber-600/40 bg-amber-500/10 px-3 py-2.5 text-xs leading-relaxed text-[var(--text-secondary)] dark:border-amber-500/35">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
                <span>
                  No email or password recovery is available. Store your
                  password safely (e.g., in a password manager).
                </span>
              </div>
            )}

            <div className="space-y-1.5">
              <label
                htmlFor="auth-username"
                className="block font-mono text-xs uppercase tracking-[0.1em] text-[var(--text-muted)]"
              >
                Username
              </label>
              <input
                id="auth-username"
                type="text"
                autoComplete="username"
                autoFocus
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                minLength={mode === "signup" ? MIN_USERNAME_LENGTH : 1}
                maxLength={MAX_USERNAME_LENGTH}
                placeholder="e.g. lena.meyer"
                required
                className="h-9 w-full rounded-[2px] border border-[var(--border-input)] bg-[var(--bg-surface-elevated)] px-3 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-primary)] focus:outline-none"
              />
              {mode === "signup" && (
                <p className="text-[11px] text-[var(--text-muted)]">
                  {MIN_USERNAME_LENGTH}–{MAX_USERNAME_LENGTH} characters
                  (letters, numbers, ., _, -).
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="auth-password"
                className="block font-mono text-xs uppercase tracking-[0.1em] text-[var(--text-muted)]"
              >
                Password
              </label>
              <div className="relative">
                <input
                  id="auth-password"
                  type={showPassword ? "text" : "password"}
                  autoComplete={
                    mode === "signup" ? "new-password" : "current-password"
                  }
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  minLength={mode === "signup" ? MIN_PASSWORD_LENGTH : 1}
                  maxLength={MAX_PASSWORD_LENGTH}
                  placeholder={
                    mode === "signup"
                      ? `At least ${MIN_PASSWORD_LENGTH} characters`
                      : "Enter password"
                  }
                  required
                  className="h-9 w-full rounded-[2px] border border-[var(--border-input)] bg-[var(--bg-surface-elevated)] pl-3 pr-10 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-primary)] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  className="absolute inset-y-0 right-0 inline-flex w-9 items-center justify-center text-[var(--text-muted)] transition-colors hover:text-[var(--text-primary)]"
                >
                  {showPassword ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
              </div>
            </div>

            {mode === "signup" && (
              <div className="space-y-1.5">
                <label
                  htmlFor="auth-confirm-password"
                  className="block font-mono text-xs uppercase tracking-[0.1em] text-[var(--text-muted)]"
                >
                  Confirm Password
                </label>
                <div className="relative">
                  <input
                    id="auth-confirm-password"
                    type={showConfirmPassword ? "text" : "password"}
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    minLength={MIN_PASSWORD_LENGTH}
                    maxLength={MAX_PASSWORD_LENGTH}
                    placeholder="Re-enter password"
                    required
                    className="h-9 w-full rounded-[2px] border border-[var(--border-input)] bg-[var(--bg-surface-elevated)] pl-3 pr-10 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-primary)] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirmPassword((prev) => !prev)}
                    aria-label={
                      showConfirmPassword
                        ? "Hide confirm password"
                        : "Show confirm password"
                    }
                    className="absolute inset-y-0 right-0 inline-flex w-9 items-center justify-center text-[var(--text-muted)] transition-colors hover:text-[var(--text-primary)]"
                  >
                    {showConfirmPassword ? (
                      <EyeOff className="h-4 w-4" />
                    ) : (
                      <Eye className="h-4 w-4" />
                    )}
                  </button>
                </div>
              </div>
            )}

            {guestCount > 0 && (
              <label className="flex cursor-pointer items-center gap-2 rounded-[2px] border border-[var(--border-hairline)] bg-[var(--bg-surface-elevated)] px-3 py-2 text-xs text-[var(--text-secondary)]">
                <input
                  type="checkbox"
                  checked={importGuest}
                  onChange={(e) => setImportGuest(e.target.checked)}
                  className="h-3.5 w-3.5 accent-[var(--accent-primary)]"
                />
                <span>
                  Save my {guestCount} current guest{" "}
                  {guestCount === 1 ? "session" : "sessions"} to this account
                </span>
              </label>
            )}

            {error && (
              <p
                role="alert"
                className="rounded-[2px] border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-500 dark:text-red-400"
              >
                {error}
              </p>
            )}

            <div className="flex items-center justify-between gap-2 border-t border-[var(--border-hairline)] pt-3">
              <span className="inline-flex items-center gap-1.5 font-mono text-[11px] text-[var(--text-muted)]">
                <Lock className="h-3 w-3" />
                Username only
              </span>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={onClose}
                  disabled={isSubmitting}
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  variant="primary"
                  size="sm"
                  disabled={isSubmitting}
                >
                  {isSubmitting
                    ? "Please wait..."
                    : mode === "signup"
                      ? "Create Account"
                      : "Log In"}
                </Button>
              </div>
            </div>
          </form>
        </ViewfinderFrame>
      </div>
    </div>
  );
}
