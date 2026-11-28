'use client';

import { cn } from '@/lib/utils';
import { useAvatarController, type UseAvatarControllerOptions } from './useAvatarController';

export interface AvatarStageProps extends UseAvatarControllerOptions {
  /** Show built-in loading/error overlay (default true). */
  showStatusOverlay?: boolean;
  /** Additional classes for the outer stage container. */
  className?: string;
  /** Optional overlay children (e.g. HUD badges, meters). */
  children?: React.ReactNode;
}

/**
 * Thin, replaceable 3D avatar stage wrapper powered by `useAvatarController`.
 * Accepts domain-agnostic expression, audio, and presentation props and can be
 * dropped into any layout in under 10 lines.
 */
export function AvatarStage({
  showStatusOverlay = true,
  className,
  children,
  ...controllerOptions
}: AvatarStageProps) {
  const { containerRef, loadState, progress, error } = useAvatarController(controllerOptions);

  return (
    <div
      data-avatar-state={loadState}
      className={cn(
        'relative h-full w-full overflow-hidden rounded-lg border border-slate-800/70 bg-[#03152E]',
        className,
      )}
    >
      <div ref={containerRef} className="absolute inset-0" />

      {showStatusOverlay && loadState !== 'ready' && !error && (
        <div
          role="status"
          className="pointer-events-none absolute inset-0 grid place-items-center bg-[#03152E]/85 text-xs font-medium tracking-wide text-[#8BA3C7]"
        >
          <div className="flex flex-col items-center gap-2">
            <div className="h-1.5 w-36 overflow-hidden rounded-full bg-[#0C2952]">
              <div
                className="h-full bg-[#00D69F] transition-all duration-150"
                style={{ width: `${Math.max(4, progress)}%` }}
              />
            </div>
            <span>Initializing avatar rig… {progress}%</span>
          </div>
        </div>
      )}

      {showStatusOverlay && error && (
        <div
          role="alert"
          className="absolute inset-0 grid place-items-center bg-[#03152E]/92 p-6 text-center text-xs text-rose-300"
        >
          Avatar failed to load: {error}
        </div>
      )}

      {children}
    </div>
  );
}
