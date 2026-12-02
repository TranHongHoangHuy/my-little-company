import type { OfficeJobEvent } from './types';

export type OfficeJobListener = (event: OfficeJobEvent) => void;

export class SimulationBus {
  private listeners = new Set<OfficeJobListener>();

  subscribe(listener: OfficeJobListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  emit(event: OfficeJobEvent): void {
    for (const listener of this.listeners) {
      listener(event);
    }
  }
}
