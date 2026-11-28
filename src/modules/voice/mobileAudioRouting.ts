/**
 * Mobile loudspeaker audio-routing helpers.
 *
 * On iOS Safari and Android Chrome, capturing the microphone or omitting a
 * DOM-attached <audio playsinline> playback sink causes the OS audio HAL to
 * switch into telephony / voice-call mode ("play-and-record"), routing the
 * patient's voice out of the quiet top earpiece instead of the main bottom
 * loudspeaker.
 */

export type NavigatorAudioSessionType =
  | "auto"
  | "playback"
  | "play-and-record"
  | "ambient"
  | "solo-ambient"
  | "transient"
  | "transient-solo";

interface NavigatorWithAudioSession extends Navigator {
  audioSession?: {
    type: NavigatorAudioSessionType;
  };
}

type HTMLAudioElementWithMobileProps = Omit<HTMLAudioElement, "setSinkId"> & {
  setSinkId?: (sinkId: string) => Promise<void>;
  playsInline?: boolean;
};

const MOBILE_UA_RE =
  /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i;
const SPEAKER_OUTPUT_LABEL_RE = /speaker|loudspeaker|main/i;
const EARPIECE_OR_HEADSET_LABEL_RE =
  /earpiece|receiver|handset|bluetooth|airpods|headset|buds|hfp|hsp/i;

/**
 * Returns true on mobile browsers (iOS, iPadOS desktop-UA Safari, Android).
 */
export function isMobileBrowser(
  userAgent?: string,
  maxTouchPoints?: number
): boolean {
  const ua =
    userAgent ??
    (typeof navigator !== "undefined" ? navigator.userAgent ?? "" : "");
  if (!ua) return false;
  if (MOBILE_UA_RE.test(ua)) {
    return true;
  }
  const touchPoints =
    maxTouchPoints ??
    (typeof navigator !== "undefined" ? navigator.maxTouchPoints ?? 0 : 0);
  // iPadOS 13+ reports Macintosh in UA with multi-touch points
  return /Macintosh/i.test(ua) && touchPoints > 1;
}

/**
 * Safely updates `navigator.audioSession.type` when supported (e.g. iOS Safari 17+).
 */
export function setNavigatorAudioSessionType(
  type: NavigatorAudioSessionType
): boolean {
  if (typeof navigator === "undefined") return false;
  const nav = navigator as NavigatorWithAudioSession;
  if (!nav.audioSession || typeof nav.audioSession !== "object") {
    return false;
  }
  try {
    nav.audioSession.type = type;
    return true;
  } catch {
    return false;
  }
}

export function activatePlaybackAudioSession(): boolean {
  return setNavigatorAudioSessionType("playback");
}

export function activatePlayAndRecordAudioSession(): boolean {
  return setNavigatorAudioSessionType("play-and-record");
}

export function restorePlaybackAudioSession(): boolean {
  return setNavigatorAudioSessionType("playback");
}

/**
 * Best-effort selection of the main built-in loudspeaker output device when
 * `HTMLMediaElement.setSinkId` and `mediaDevices.enumerateDevices` are available.
 */
export async function trySelectLoudspeakerSink(
  audioEl: HTMLAudioElement
): Promise<boolean> {
  const sinkEl = audioEl as HTMLAudioElementWithMobileProps;
  if (typeof sinkEl.setSinkId !== "function") {
    return false;
  }
  if (
    typeof navigator === "undefined" ||
    !navigator.mediaDevices?.enumerateDevices
  ) {
    return false;
  }

  try {
    const devices = await navigator.mediaDevices.enumerateDevices();
    const audioOutputs = devices.filter(
      (d) => d.kind === "audiooutput" && d.deviceId
    );
    const speaker = audioOutputs.find(
      (d) =>
        d.label &&
        SPEAKER_OUTPUT_LABEL_RE.test(d.label) &&
        !EARPIECE_OR_HEADSET_LABEL_RE.test(d.label)
    );
    if (!speaker) {
      return false;
    }
    await sinkEl.setSinkId(speaker.deviceId);
    return true;
  } catch {
    return false;
  }
}

export interface SpeakerAudioElementHandle {
  element: HTMLAudioElement;
  attach: () => void;
  setSinkToSpeaker: () => Promise<boolean>;
  cleanup: () => void;
}

/**
 * Creates a hidden, DOM-attached `<audio autoplay playsinline>` element
 * configured for loudspeaker playback on mobile browsers.
 */
export function createSpeakerAudioElement(options?: {
  muted?: boolean;
}): SpeakerAudioElementHandle {
  if (typeof document === "undefined") {
    throw new Error(
      "createSpeakerAudioElement requires a browser DOM environment."
    );
  }

  const audioEl = document.createElement("audio") as HTMLAudioElement & {
    playsInline?: boolean;
  };
  audioEl.autoplay = true;
  audioEl.muted = Boolean(options?.muted);
  audioEl.playsInline = true;
  audioEl.setAttribute("playsinline", "true");
  audioEl.setAttribute("webkit-playsinline", "true");
  audioEl.setAttribute("aria-hidden", "true");
  audioEl.style.display = "none";

  const attach = () => {
    if (typeof document !== "undefined" && document.body && !audioEl.isConnected) {
      document.body.appendChild(audioEl);
    }
  };

  const setSinkToSpeaker = () => trySelectLoudspeakerSink(audioEl);

  const cleanup = () => {
    try {
      audioEl.pause();
    } catch {
      // Ignore pause errors in non-media environments
    }
    audioEl.srcObject = null;
    if (audioEl.isConnected) {
      audioEl.remove();
    }
  };

  attach();

  return {
    element: audioEl,
    attach,
    setSinkToSpeaker,
    cleanup,
  };
}
