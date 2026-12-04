export class ObjectPool<T> {
  private readonly factory: () => T;
  private readonly resetFn: (item: T) => void;
  private readonly freeItems: T[] = [];
  private readonly activeItems: T[] = [];

  constructor(factory: () => T, reset: (item: T) => void, initialSize: number) {
    this.factory = factory;
    this.resetFn = reset;
    const count = Math.max(0, initialSize | 0);
    for (let i = 0; i < count; i++) {
      this.freeItems.push(this.factory());
    }
  }

  acquire(): T {
    const popped = this.freeItems.pop();
    const item = popped !== undefined ? popped : this.factory();
    this.activeItems.push(item);
    return item;
  }

  release(item: T): void {
    const idx = this.activeItems.indexOf(item);
    if (idx === -1) {
      return;
    }
    const lastIdx = this.activeItems.length - 1;
    if (idx !== lastIdx) {
      this.activeItems[idx] = this.activeItems[lastIdx];
    }
    this.activeItems.pop();
    this.resetFn(item);
    this.freeItems.push(item);
  }

  releaseAll(): void {
    while (this.activeItems.length > 0) {
      const item = this.activeItems.pop();
      if (item !== undefined) {
        this.resetFn(item);
        this.freeItems.push(item);
      }
    }
  }

  get activeCount(): number {
    return this.activeItems.length;
  }

  get capacity(): number {
    return this.freeItems.length + this.activeItems.length;
  }

  get activeItemsView(): readonly T[] {
    return this.activeItems;
  }
}
