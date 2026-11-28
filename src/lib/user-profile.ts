export interface UserProfile {
  name: string;
  semester: number;
  avatarDataUrl: string | null;
  updatedAt: string;
}

export interface UserProfileInput {
  name: string;
  semester: number;
  avatarDataUrl: string | null;
}

export const MIN_SEMESTER = 1;
export const MAX_SEMESTER = 24;
export const MAX_NAME_LENGTH = 60;
const MAX_AVATAR_DIMENSION = 256;
const MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MB raw upload limit

const STORAGE_KEY = "avelios-user-profile-v1";
const PROFILE_EVENT = "avelios-user-profile-change";

// `undefined` means not yet loaded from localStorage; `null` means no profile saved.
let cachedProfile: UserProfile | null | undefined = undefined;

function isValidProfile(value: unknown): value is UserProfile {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Record<string, unknown>;
  return (
    typeof candidate.name === "string" &&
    candidate.name.trim().length > 0 &&
    typeof candidate.semester === "number" &&
    Number.isInteger(candidate.semester) &&
    candidate.semester >= MIN_SEMESTER &&
    candidate.semester <= MAX_SEMESTER &&
    (candidate.avatarDataUrl === null ||
      typeof candidate.avatarDataUrl === "string") &&
    typeof candidate.updatedAt === "string"
  );
}

function readFromStorage(): UserProfile | null {
  if (typeof window === "undefined") {
    return null;
  }
  if (cachedProfile !== undefined) {
    return cachedProfile;
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      cachedProfile = null;
      return null;
    }
    const parsed: unknown = JSON.parse(raw);
    if (isValidProfile(parsed)) {
      cachedProfile = parsed;
      return cachedProfile;
    }
  } catch {
    // Ignore storage parse errors
  }
  cachedProfile = null;
  return null;
}

function writeToStorage(profile: UserProfile | null): void {
  cachedProfile = profile;
  if (typeof window === "undefined") return;
  try {
    if (profile === null) {
      window.localStorage.removeItem(STORAGE_KEY);
    } else {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(profile));
    }
  } catch {
    // Ignore storage quota / privacy mode errors
  }
  window.dispatchEvent(new Event(PROFILE_EVENT));
}

export function subscribeUserProfile(callback: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  const handleStorage = (event: StorageEvent) => {
    if (event.key === null || event.key === STORAGE_KEY) {
      cachedProfile = undefined;
      callback();
    }
  };
  window.addEventListener(PROFILE_EVENT, callback);
  window.addEventListener("storage", handleStorage);
  return () => {
    window.removeEventListener(PROFILE_EVENT, callback);
    window.removeEventListener("storage", handleStorage);
  };
}

export function getUserProfileSnapshot(): UserProfile | null {
  return readFromStorage();
}

export function getUserProfileServerSnapshot(): UserProfile | null {
  return null;
}

export function saveUserProfile(input: UserProfileInput): UserProfile {
  const trimmedName = input.name.trim().slice(0, MAX_NAME_LENGTH);
  if (!trimmedName) {
    throw new Error("Please enter your name.");
  }

  const parsedSemester = Math.round(Number(input.semester));
  if (
    !Number.isFinite(parsedSemester) ||
    parsedSemester < MIN_SEMESTER ||
    parsedSemester > MAX_SEMESTER
  ) {
    throw new Error(
      `Please enter a semester between ${MIN_SEMESTER} and ${MAX_SEMESTER}.`
    );
  }

  const next: UserProfile = {
    name: trimmedName,
    semester: parsedSemester,
    avatarDataUrl: input.avatarDataUrl || null,
    updatedAt: new Date().toISOString(),
  };

  writeToStorage(next);
  return next;
}

export function clearUserProfile(): void {
  writeToStorage(null);
}

export function getInitials(name: string): string {
  const parts = name
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        resolve(reader.result);
      } else {
        reject(new Error("Could not read image file."));
      }
    };
    reader.onerror = () => reject(new Error("Could not read image file."));
    reader.readAsDataURL(file);
  });
}

/**
 * Validates and resizes an uploaded image file to a compact data URL
 * so it stores reliably in localStorage and renders cleanly as an avatar.
 */
export async function processAvatarFile(file: File): Promise<string> {
  if (!file.type.startsWith("image/")) {
    throw new Error("Please select an image file (PNG, JPG, WebP, or GIF).");
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    throw new Error("Image is too large. Please choose a file under 10 MB.");
  }

  if (typeof window === "undefined" || typeof document === "undefined") {
    return readFileAsDataUrl(file);
  }

  // Keep SVG or animated GIF simple via FileReader when small, otherwise resize bitmap
  if (file.type === "image/svg+xml") {
    return readFileAsDataUrl(file);
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () =>
        reject(new Error("The selected image could not be decoded."));
      image.src = objectUrl;
    });

    const sourceSize = Math.min(img.naturalWidth, img.naturalHeight);
    if (!sourceSize || sourceSize <= 0) {
      return readFileAsDataUrl(file);
    }

    const targetSize = Math.min(MAX_AVATAR_DIMENSION, sourceSize);
    const sx = (img.naturalWidth - sourceSize) / 2;
    const sy = (img.naturalHeight - sourceSize) / 2;

    const canvas = document.createElement("canvas");
    canvas.width = targetSize;
    canvas.height = targetSize;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      return readFileAsDataUrl(file);
    }

    ctx.drawImage(
      img,
      sx,
      sy,
      sourceSize,
      sourceSize,
      0,
      0,
      targetSize,
      targetSize
    );

    const webpUrl = canvas.toDataURL("image/webp", 0.85);
    if (webpUrl.startsWith("data:image/webp")) {
      return webpUrl;
    }
    return canvas.toDataURL("image/jpeg", 0.85);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
