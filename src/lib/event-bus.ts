import type {
  VipEvent,
  VipEventBus,
  VipEventByType,
  VipEventHandler,
  VipEventType,
} from "@/types/events";

type AnyHandler = (event: VipEvent) => void | Promise<void>;

/**
 * Lightweight, typed in-memory event bus for coordinating voice,
 * patient-engine, avatar, feedback, and UI panels without tight coupling.
 */
export function createVipEventBus(): VipEventBus {
  const listeners = new Map<VipEventType, Set<AnyHandler>>();

  const on = <T extends VipEventType>(
    type: T,
    handler: VipEventHandler<T>
  ): (() => void) => {
    let set = listeners.get(type);
    if (!set) {
      set = new Set();
      listeners.set(type, set);
    }
    set.add(handler as unknown as AnyHandler);
    return () => off(type, handler);
  };

  const once = <T extends VipEventType>(
    type: T,
    handler: VipEventHandler<T>
  ): (() => void) => {
    const wrapped: VipEventHandler<T> = (event) => {
      off(type, wrapped);
      return handler(event);
    };
    return on(type, wrapped);
  };

  const off = <T extends VipEventType>(
    type: T,
    handler: VipEventHandler<T>
  ): void => {
    const set = listeners.get(type);
    if (!set) return;
    set.delete(handler as unknown as AnyHandler);
    if (set.size === 0) {
      listeners.delete(type);
    }
  };

  const emit = <T extends VipEventType>(event: VipEventByType<T>): void => {
    const set = listeners.get(event.type);
    if (!set) return;
    for (const handler of Array.from(set)) {
      void (handler as unknown as VipEventHandler<T>)(event);
    }
  };

  return { on, once, off, emit };
}

export type { VipEvent, VipEventBus, VipEventType };
