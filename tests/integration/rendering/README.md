# Rendering regressions

Build the Electron target with `npx vite build`, then run:

```sh
node tests/integration/rendering/background-pdf-smoke.mjs /absolute/output/directory
```

The script launches real Electron renderers using a temporary profile. It checks
concurrent PDF output, rich-text readiness, snapshot immutability, cancellation,
owner closure, failure cleanup, and successful export after failure. A 51-page
PDF checks ordered batches, preserved document metadata, internal links to
elements and rich-text span IDs in both directions across batch boundaries, and
a lazy-loading rich-text image on the last page. Output PDFs are retained for visual inspection. No MCP server, mocks,
or DOM emulation is used.

The settling regression starts with incorrect saved heights for plain text,
rich text, and repeated multipanel footers. It checks actual DOM geometry at the
export readiness boundary, two-page reflow, page-number tokens, and footer
non-overlap. It then exports snapshots with measured and excessively large saved
heights through the PDF exporter and compares their native PDF drawing commands.
The three `settling-*.pdf` files and `settling-geometry.json` are retained. This
check uses readiness signals rather than fixed delays and needs no PDF utilities.
A separate check settles a rich-text box holding an image without width and
height attributes, and requires the box to include the image's loaded height.
Export prints rich text from the rendering its measurement captured. A
per-page footnote check moves a box to the next page after measurement, so its
footnote label changes at the same width and its cached height is reused. It
requires the box to print its final label, from an editor rather than the
stale capture.

A drift check prints a five-page fixture twice: once from the captured
renderings, and once from editors (`printRichTextFromEditors`). The fixture covers
paragraph styles, inline styles, fonts and sizes, colors, alignment, indents,
lists, a table, a rule, sized, unsized, block and resized images, inline neumes
and a martyria, embedded mode keys with and without added text, martyrias and tempos that set the music, footnotes, Arabic RTL text, a narrow box,
a multipanel box, a scrollable box, and tokenized rich headers and footers. Every
box must match the editor rendering in geometry, in the position of each element
and text line, and in its images. An automatic martyria must print the note the
music has reached. The two PDFs must have identical drawing
commands. Editors print CKEditor's zero-width inline filler, which captures leave
out, so the filler is removed from the reference before it is compared and
printed. `drift-captured.pdf`, `drift-editors.pdf` and `drift-layout.json` are
retained.

The same run exports PNGs from real hidden renderers, checking page selection,
empty ranges, 96/192 DPI dimensions, transparent and opaque backgrounds, visible
rich-text/RTL content, partial cancellation, file-write failure and recovery, and
snapshot immutability. PNG artifacts are retained beside the PDFs.

A bar check renders two right-aligned martyriae with **Apply to right-aligned
martyriae** and bars above the martyria. It requires the bar above the first, and
after the second, which has a tempo above it, clear of the tempo and inside the
right margin.

An added text check renders mode keys with text around their generated parts. It
requires the text to keep its own font, size, color and spaces, and a text split
by a part the wording does not print to be as wide as the same text in one
piece. `added-text-mode-keys.pdf` and `added-text-mode-keys.png` are retained.

A glyph scaling check renders a score with the setting on. It requires each
scale within the limits, scaled lines that end at the right margin, and no more
PDF form objects than without scaling. `glyph-scaling.pdf` is retained.

Native-print checks render a batched PDF and load it into a hidden built-in PDF
viewer, the path used by Print. They verify that Electron's private
`-pdf-ready-to-print` readiness event still fires, the viewer's parent window,
the sanitized temporary file name, temporary file cleanup after success and
failure, and source snapshot preservation. `native-print-prepared.pdf` is the
PDF handed to the viewer; no print job is sent.

Before merging, also check the real native print dialog: preview, paper size,
orientation, cancellation/retry, and a physical print or system Save as PDF.
Leave the dialog open for more than 45 seconds to verify that choosing printer
settings is not subject to the rendering deadline. PNG overwrite, skip, and
cancel prompts should retain their existing behavior.

On macOS, agents must run this command outside their command sandbox, as described
in AGENTS.md. It does not disable Electron's security sandbox.
