# Silent export regressions

Build the Electron target with `npx vite build`, then run:

```sh
npm run test:integration:silent
```

The script launches the real app with `--silent-pdf`, `--silent-html` and
`--silent-latex`, each with a temporary profile. It checks that the app writes the
files and exits by itself, and that files that can't be opened are reported and give
a non-zero exit code. It also checks that no window or macOS Dock icon appears, and
that the saved window state is unchanged. No mocks or DOM emulation are used.
