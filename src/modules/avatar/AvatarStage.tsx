'use client';

import dynamic from 'next/dynamic';
import type { AvatarStageProps } from './AvatarStageClient';

export type { AvatarStageProps };

const DynamicAvatarStageClient = dynamic(
  () => import('./AvatarStageClient').then((mod) => mod.AvatarStageClient),
  { ssr: false },
);

/**
 * Thin, SSR-safe, replaceable 3D avatar stage wrapper powered by `useAvatarController`.
 * Accepts domain-agnostic expression, ref-driven or declarative audio bands, and
 * presentation props so it can be dropped into any layout in under 10 lines.
 */
export function AvatarStage(props: AvatarStageProps) {
  return <DynamicAvatarStageClient {...props} />;
}
