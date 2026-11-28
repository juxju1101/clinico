/**
 * Per-model TalkingHead options for avatar GLBs that need them (skeleton
 * retargeting, resting head pose and eyelids). Values are from TalkingHead's
 * example site configuration (MIT) for the same models.
 *
 * Models (from the TalkingHead repository, non-commercial licences):
 * - realistic-female.glb: created at Avaturn (avaturn.glb), "for non-commercial use".
 * - realistic-male.glb: created at Avatar SDK / MetaPerson (avatarsdk.glb), "for non-commercial use".
 */
export interface AvatarModelProfile {
  retarget?: Record<string, unknown>;
  baseline?: Record<string, number>;
  /** Plain colours replacing textures by material name (e.g. to remove vendor branding). */
  materialColors?: Record<string, number>;
}

const PROFILES: Record<string, AvatarModelProfile> = {
  "/avatars/realistic-female.glb": {
    retarget: {
      Hips: { y: 0.03 },
      Spine: { y: 0.02 },
      Spine1: { y: 0.02, z: 0.01 },
      Spine2: { y: 0.02, z: 0.01 },
      Neck: { z: 0.02, y: 0.01 },
      Head: { z: 0.02 },
      LeftShoulder: { rx: -0.5 },
      RightShoulder: { rx: -0.5 },
      scaleToHipsLevel: 1.0,
    },
    baseline: { headRotateX: -0.05, eyeBlinkLeft: 0.15, eyeBlinkRight: 0.15 },
  },
  "/avatars/realistic-male.glb": {
    retarget: {
      Neck: { z: -0.01, rx: -0.15 },
      Neck1: { z: -0.01, rx: -0.15 },
      Neck2: { z: -0.01, rx: -0.15 },
      LeftShoulder: { rz: -0.3 },
      RightShoulder: { rz: 0.3 },
      scaleToEyesLevel: 1.0,
      origin: { y: -0.1 },
    },
    baseline: { headRotateX: -0.04, eyeBlinkLeft: 0.05, eyeBlinkRight: 0.05 },
    // The shirt texture carries the vendor's "MetaPerson Avatars" logo: plain slate instead.
    materialColors: { outfit_top: 0x52606d },
  },
};

/** TalkingHead.showAvatar options for this model URL (empty for models that need none). */
export function avatarShowOptions(url: string): Pick<AvatarModelProfile, "retarget" | "baseline"> {
  const { retarget, baseline } = avatarModelProfile(url);
  return { ...(retarget ? { retarget } : {}), ...(baseline ? { baseline } : {}) };
}

/** Per-model settings for this model URL (empty for models that need none). */
export function avatarModelProfile(url: string): AvatarModelProfile {
  const path = url.split("?")[0].replace(/^https?:\/\/[^/]+/, "");
  return PROFILES[path] ?? {};
}
