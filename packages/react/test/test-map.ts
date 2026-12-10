import { FakeMap } from '@wayfind-sdk/maplibre/testing';

/** A fake map that reports itself as loaded, so the view attaches at once. */
export class LoadedMap extends FakeMap {
  loaded(): boolean {
    return true;
  }
  remove(): void {
    // Nothing to tear down in a fake.
  }
}
