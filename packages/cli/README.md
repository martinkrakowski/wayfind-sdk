# @wayfind-sdk/cli

The wayfind command line: validate and inspect venue files. Part of [wayfind-sdk](https://github.com/martinkrakowski/wayfind-sdk); not yet published.

```
wayfind validate <file> [--json] [--strict]
wayfind info <file> [--json]
wayfind --help
wayfind --version
```

- `validate` prints one line per issue (`<severity> <code> [<featureId>] <message>`) and a summary line. It exits 0 with no errors and 1 with errors; `--strict` counts warnings as errors. `--json` prints the validation report as JSON and nothing else.
- `info` validates first and exits 1 on errors. Otherwise it prints the venue id and name, each level with its space count, and totals for occupants, openings, nodes, edges and connectors.
- Exit code 2 means a usage error, an unreadable file or invalid JSON; a one-line message goes to stderr.

Programmatic use: `run(argv, io)` from the package root resolves the exit code and takes injected `readFile`, `stdout` and `stderr`.
