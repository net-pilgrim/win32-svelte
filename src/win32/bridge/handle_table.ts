export class HandleTable<T> {
  private map = new Map<number, T>();
  public nextHandle: number;

  constructor(startHandle = 1000) {
    this.nextHandle = startHandle;
  }

  public allocate(value: T): number {
    const handle = ++this.nextHandle;
    this.map.set(handle, value);
    return handle;
  }

  public set(handle: number, value: T): void {
    this.map.set(handle, value);
    if (handle > this.nextHandle) {
      this.nextHandle = handle;
    }
  }

  public get(handle: number): T | undefined {
    return this.map.get(handle);
  }

  public has(handle: number): boolean {
    return this.map.has(handle);
  }

  public delete(handle: number): boolean {
    return this.map.delete(handle);
  }

  public clear(): void {
    this.map.clear();
  }

  public get size(): number {
    return this.map.size;
  }

  public entries(): IterableIterator<[number, T]> {
    return this.map.entries();
  }

  public values(): IterableIterator<T> {
    return this.map.values();
  }

  public keys(): IterableIterator<number> {
    return this.map.keys();
  }

  public [Symbol.iterator](): IterableIterator<[number, T]> {
    return this.map.entries();
  }

  public find(predicate: (val: T, handle: number) => boolean): [number, T] | undefined {
    for (const [handle, val] of this.map) {
      if (predicate(val, handle)) {
        return [handle, val];
      }
    }
    return undefined;
  }

  public filter(predicate: (val: T, handle: number) => boolean): [number, T][] {
    const results: [number, T][] = [];
    for (const [handle, val] of this.map) {
      if (predicate(val, handle)) {
        results.push([handle, val]);
      }
    }
    return results;
  }
}
