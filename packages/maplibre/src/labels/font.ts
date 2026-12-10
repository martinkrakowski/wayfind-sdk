/**
 * The root `font-faces` entry that makes symbol labels draw in the bundled face, the same on every machine.
 * `url` is where the host serves `fonts/wayfind-sans.woff2` from this package (SIL OFL 1.1, see
 * `fonts/LICENSE-FONT.txt`). Put the result in the map style as `"font-faces"`. The family name is the first entry
 * of every built-in theme's font stack.
 */
export const labelFontFaces = (url: string): Record<string, string> => ({ 'Wayfind Sans': url });
