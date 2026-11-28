// Minimal typings for the parts of TalkingHead we use (the package ships no types).
declare module '@met4citizen/talkinghead' {
  export interface MorphTarget {
    realtime: number | null;
    fixed: number | null;
    needsUpdate: boolean;
    value?: number;
    baseline?: number | null;
  }

  interface MoodTemplate {
    baseline?: Record<string, number>;
  }

  interface GestureAnimation {
    dt: number[];
    vs: Record<string, (number | null | [name: string, duration: number | null, mirror: boolean, transitionMs: number])[]>;
  }

  interface AvatarScene {
    getObjectByName(name: string): { scale: { multiplyScalar(factor: number): void } } | undefined;
    traverse(visit: (object: {
      name: string;
      material?: {
        map: unknown;
        color: { setHex(color: number): void };
        roughness: number;
        roughnessMap: unknown;
        metalness: number;
        metalnessMap: unknown;
        normalMap: unknown;
        customProgramCacheKey(): string;
        onBeforeCompile(shader: { vertexShader: string; fragmentShader: string }): void;
      };
      geometry?: {
        getAttribute(name: string): {
          count: number;
          getX(index: number): number;
          getY(index: number): number;
          getZ(index: number): number;
          setX(index: number, value: number): void;
          setY(index: number, value: number): void;
          setZ(index: number, value: number): void;
          needsUpdate: boolean;
        };
        computeVertexNormals(): void;
        computeBoundingSphere(): void;
      };
      visible: boolean;
    }) => void): void;
  }

  export class TalkingHead {
    constructor(node: HTMLElement, opt?: Record<string, unknown>);
    showAvatar(
      avatar: Record<string, unknown>,
      onprogress?: ((ev: ProgressEvent) => void) | null,
      onpreprocess?: (gltf: { scene: AvatarScene }) => void,
    ): Promise<void>;
    setMood(mood: string): void;
    playGesture(name: string, dur?: number | null, mirror?: boolean, ms?: number): void;
    stopGesture(ms?: number): void;
    setView(view: string, opt?: Record<string, unknown> | null): void;
    lookAtCamera(t: number): void;
    start(): void;
    dispose(): void;
    animMoods: Record<string, MoodTemplate>;
    animEmojis: Record<string, GestureAnimation>;
    gestureTemplates: Record<string, Record<string, { x: number | number[]; y: number | number[]; z: number | number[] }>>;
    mtAvatar: Record<string, MorphTarget>;
  }
}
