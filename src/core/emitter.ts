/** @file Typed listener registry behind `chart.on()` / `chart.off()`. */

import type { EventName, Events, Listener } from '../types.ts';

type Registry = { [K in EventName]: Set<Listener<K>> };

export class Emitter {
  private registry: Registry = { frame: new Set(), zoom: new Set(), destroy: new Set() };

  on<K extends EventName>(type: K, fn: Listener<K>): void {
    (this.registry[type] as Set<Listener<K>>).add(fn);
  }

  off<K extends EventName>(type: K, fn: Listener<K>): void {
    (this.registry[type] as Set<Listener<K>>).delete(fn);
  }

  emit<K extends EventName>(type: K, event: Events[K]): void {
    for (const fn of this.registry[type] as Set<Listener<K>>) fn(event);
  }

  clear(): void {
    this.registry.frame.clear();
    this.registry.zoom.clear();
    this.registry.destroy.clear();
  }
}
