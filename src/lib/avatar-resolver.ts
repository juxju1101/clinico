import {
  BRUNETTE_ADULT_URL,
  BRUNETTE_CHILD_URL,
  BRUNETTE_OLDER_URL,
} from "@/modules/avatar/brunetteVariants";

export interface ResolvedAvatarAsset {
  avatarUrl: string;
  body: "F" | "M";
  exactSexMatch: boolean;
  description: string;
}

export function resolveAvatarAsset(speaker?: {
  age?: number | null;
  sex?: string | null;
}): ResolvedAvatarAsset {
  const age = speaker?.age;
  const normalizedSex = speaker?.sex?.trim().toLowerCase();
  const exactSexMatch = normalizedSex === "female" || normalizedSex === "f";

  if (typeof age === "number" && Number.isFinite(age) && age < 18) {
    return {
      avatarUrl: BRUNETTE_CHILD_URL,
      body: "F",
      exactSexMatch,
      description: "Younger Brunette",
    };
  }

  if (typeof age === "number" && Number.isFinite(age) && age >= 50) {
    return {
      avatarUrl: BRUNETTE_OLDER_URL,
      body: "F",
      exactSexMatch,
      description: "Older Brunette",
    };
  }

  return {
    avatarUrl: BRUNETTE_ADULT_URL,
    body: "F",
    exactSexMatch,
    description: "Adult Brunette",
  };
}

export interface AvatarMetadataLike {
  age?: number | null;
  sex?: string | null;
  avatarUrl?: string;
}

export interface AvatarPresentationLike {
  supported: boolean;
  avatarUrl?: string;
  body?: "F" | "M";
  description?: string;
  reason?: string;
}

export interface LoadedCaseAvatarShape {
  payload: {
    speakerMeta?: AvatarMetadataLike;
    patientMeta?: AvatarMetadataLike;
  };
  presentation?: {
    avatar?: AvatarPresentationLike;
  };
}

export function ensureLoadedCaseAvatar<T extends LoadedCaseAvatarShape>(
  loadedCase: T
): T {
  const speakerMeta = loadedCase.payload?.speakerMeta;
  const patientMeta = loadedCase.payload?.patientMeta;
  const existingAvatar = loadedCase.presentation?.avatar;
  const existingUrl =
    existingAvatar?.supported &&
    typeof existingAvatar.avatarUrl === "string" &&
    existingAvatar.avatarUrl.trim().length > 0
      ? existingAvatar.avatarUrl.trim()
      : undefined;

  if (existingUrl) {
    const needsSpeakerUrl = Boolean(speakerMeta && !speakerMeta.avatarUrl);
    const needsPatientUrl = Boolean(patientMeta && !patientMeta.avatarUrl);
    if (!needsSpeakerUrl && !needsPatientUrl) {
      return loadedCase;
    }

    return {
      ...loadedCase,
      payload: {
        ...loadedCase.payload,
        ...(speakerMeta
          ? {
              speakerMeta: {
                ...speakerMeta,
                avatarUrl: speakerMeta.avatarUrl || existingUrl,
              },
            }
          : {}),
        ...(patientMeta
          ? {
              patientMeta: {
                ...patientMeta,
                avatarUrl: patientMeta.avatarUrl || existingUrl,
              },
            }
          : {}),
      },
    };
  }

  const resolved = resolveAvatarAsset({
    age: speakerMeta?.age ?? patientMeta?.age,
    sex: speakerMeta?.sex ?? patientMeta?.sex,
  });

  return {
    ...loadedCase,
    payload: {
      ...loadedCase.payload,
      ...(speakerMeta
        ? {
            speakerMeta: {
              ...speakerMeta,
              avatarUrl: resolved.avatarUrl,
            },
          }
        : {}),
      ...(patientMeta
        ? {
            patientMeta: {
              ...patientMeta,
              avatarUrl: resolved.avatarUrl,
            },
          }
        : {}),
    },
    presentation: {
      ...loadedCase.presentation,
      avatar: {
        supported: true,
        avatarUrl: resolved.avatarUrl,
        body: resolved.body,
        description: resolved.description,
      },
    },
  };
}
