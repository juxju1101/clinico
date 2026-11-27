// Minimal typings for the parts of TalkingHead we use (the package ships no types).
declare module '@met4citizen/talkinghead' {
  export interface MorphTarget {
    realtime: number | null;
    fixed: number | null;
    needsUpdate: boolean;
  }

  interface MoodTemplate {
    baseline?: Record<string, number>;
  }

  export class TalkingHead {
    constructor(node: HTMLElement, opt?: Record<string, unknown>);
    showAvatar(
      avatar: Record<string, unknown>,
      onprogress?: ((ev: ProgressEvent) => void) | null,
    ): Promise<void>;
    setMood(mood: string): void;
    playGesture(name: string, dur?: number | null, mirror?: boolean, ms?: number): void;
    stopGesture(ms?: number): void;
    setView(view: string, opt?: Record<string, unknown> | null): void;
    lookAtCamera(t: number): void;
    start(): void;
    dispose(): void;
    animMoods: Record<string, MoodTemplate>;
    animEmojis: Record<string, { dt: number[]; rescale?: number[]; vs: Record<string, number[]> }>;
    mtAvatar: Record<string, MorphTarget>;
  }
}
