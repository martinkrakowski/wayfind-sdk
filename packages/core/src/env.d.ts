// Core compiles without the DOM lib and without Node typings. The types name
// AbortSignal, so declare the one member core relies on; this merges with the
// real declaration wherever a DOM or Node environment is present.
interface AbortSignal {
  readonly aborted: boolean;
}
