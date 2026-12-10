const HIDDEN = 'position:absolute;width:1px;height:1px;margin:-1px;padding:0;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap;border:0';

/** A polite live region inside the map's container. `<output>` is a live region by itself. */
export class Announcer {
  private readonly region: HTMLOutputElement;
  private last = '';

  constructor(host: HTMLElement) {
    this.region = host.ownerDocument.createElement('output');
    this.region.setAttribute('aria-live', 'polite');
    this.region.setAttribute('aria-atomic', 'true');
    this.region.style.cssText = HIDDEN;
    host.append(this.region);
  }

  /** Say `text`. The same sentence twice in a row still speaks: a trailing no-break space makes the text differ. */
  announce(text: string): void {
    const next = text === this.last ? `${text} ` : text;
    this.last = next;
    this.region.textContent = next;
  }

  /** What the region currently says, for tests. */
  get text(): string {
    return this.region.textContent ?? '';
  }

  destroy(): void {
    this.region.remove();
  }
}
