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
 * Client-only 3D avatar stage renderer powered by `useAvatarController`.
 */
export function AvatarStageClient({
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
        'relative h-full w-full overflow-hidden rounded-none border-0 bg-transparent outline-none',
        className,
      )}
    >
      <div
        ref={containerRef}
        className="absolute inset-0 border-0 outline-none [&_canvas]:border-0 [&_canvas]:outline-none"
      />

      {showStatusOverlay && loadState !== 'ready' && !error && (
        <div
          role="status"
          className="pointer-events-none absolute inset-0 grid place-items-center bg-[var(--bg-backdrop)] font-mono text-xs tracking-wide text-[var(--text-secondary)]"
        >
          <div className="flex flex-col items-center gap-2.5">
            <div className="h-[2px] w-40 overflow-hidden bg-[var(--border-hairline)]">
              <div
                className="h-full bg-[var(--accent-secondary)] transition-all duration-150"
                style={{ width: `${Math.max(4, progress)}%` }}
              />
            </div>
            <span>Calibrating avatar rig… {progress}%</span>
          </div>
        </div>
      )}

      {showStatusOverlay && error && (
        <div
          role="alert"
          className="absolute inset-0 grid place-items-center bg-[var(--bg-backdrop)] p-6 text-center font-mono text-xs text-rose-500 dark:text-rose-400"
        >
          Avatar failed to load: {error}
        </div>
      )}

      {children}
    </div>
  );
}
