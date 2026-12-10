interface Entry<T> {
  readonly item: T;
  readonly priority: number;
  readonly seq: number;
}

const before = <T>(a: Entry<T>, b: Entry<T>): boolean =>
  a.priority < b.priority || (a.priority === b.priority && a.seq < b.seq);

/** Binary min-heap. Equal priorities pop in insertion order. Internal: not exported from the index. */
export class MinHeap<T> {
  private readonly entries: Entry<T>[] = [];
  private nextSeq = 0;

  get size(): number {
    return this.entries.length;
  }

  push(item: T, priority: number): void {
    this.entries.push({ item, priority, seq: this.nextSeq++ });
    this.siftUp(this.entries.length - 1);
  }

  pop(): T | undefined {
    const top = this.entries[0];
    const last = this.entries.pop();
    if (top === undefined || last === undefined) return undefined;
    if (this.entries.length > 0) {
      this.entries[0] = last;
      this.siftDown(0);
    }
    return top.item;
  }

  private siftUp(from: number): void {
    let i = from;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (!before(this.entries[i] as Entry<T>, this.entries[parent] as Entry<T>)) return;
      this.swap(i, parent);
      i = parent;
    }
  }

  private siftDown(from: number): void {
    let i = from;
    for (;;) {
      const best = this.smallestOf(i);
      if (best === i) return;
      this.swap(i, best);
      i = best;
    }
  }

  private smallestOf(i: number): number {
    let best = i;
    for (const child of [2 * i + 1, 2 * i + 2]) {
      if (child < this.entries.length && before(this.entries[child] as Entry<T>, this.entries[best] as Entry<T>)) best = child;
    }
    return best;
  }

  private swap(a: number, b: number): void {
    const tmp = this.entries[a] as Entry<T>;
    this.entries[a] = this.entries[b] as Entry<T>;
    this.entries[b] = tmp;
  }
}
