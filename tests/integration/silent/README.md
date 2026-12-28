# Silent export regressions

Build the Electron target with `npx vite build`, then run:

```sh
npm run test:integration:silent
```

The script launches the real app with `--silent-pdf`, `--silent-html` and
`--silent-latex`, each with a temporary profile. It checks that the app writes the
files and exits by itself. No mocks or DOM emulation are used.
