# Automation code

This directory owns automation-only renderer behavior and contracts shared with
Electron main. Shared document operations live in `src/services/documents/`,
reusing the existing model, history, lyric, layout, and rendering services.

- `contracts/`: tool inputs, outputs, errors, property schemas, published JSON
  schemas, and API guidance. These modules are also imported by Electron main.
- `documents/`: API discovery and references, revisions, read projections,
  sequential edit planning, the MCP adapter to shared document operations, and
  private document ownership, capacity, and disposal. Workers own one store; batch
  operations own separate temporary stores.
- `renderer/`: the editor integration hook, request dispatch, readiness, worker
  lifecycle, and explicit-path PDF dispatch.
- `ipc/`: the Electron-only client for automation file and export requests.

`electron/main/automation/` owns HTTP/MCP transport, authentication, file validation,
request coordination, and tool publication. Its entry point is `host.ts`.
The editor attaches `useEditorAutomation` with explicit application hooks; it
retains interactive selection, focus, dialogs, recovery, and rendering.

Shared application services must not import automation modules. ESLint enforces
this for services, models, utilities, composables, and Electron file/export code.
Automation prepares edit plans, waits for fonts, checks revisions, and commits
through `DocumentService.changeElements`. That shared callback supplies change
notifications without depending on API action types or element references.
Paragraph style graph validation and reference repair stay shared; API action
batches and read projections live here.

Score encoding and in-place writes remain in `electron/main/files/scoreFiles.ts`. Automation file policy lives in `electron/main/automation/scoreFiles.ts` and reuses that encoding. Existing score files are not atomically replaced.
Detached rendering remains in `electron/main/export/`, `ExportRenderer.vue`,
`ScorePrintPages.vue`, and `ScorePageContent.vue`; ordinary printing and exports
use that same code. File I/O types in `src/services/documents/fileTypes.ts` are
shared by both file paths, rather than being MCP tool contracts.

Tests live beside their owners. MCP lifecycle and transaction scripts live in
`tests/integration/mcp/`. Shared rendering regressions live in `tests/integration/rendering/`; they
use the Electron debugging endpoint as their test driver.

Future automation jobs and export transformations belong in this feature area
(and its Electron counterpart), reusing shared document and rendering behavior.

## Initial martyria styles

Every score owns its initial martyria styles, and there is always at least one.
The score's `defaultInitialMartyriaStyleId` names its default style, which is
always one of them; MCP reads and sets it as `defaultStyleId` through the
initial martyria style tools, not page setup. The app's wording picker offers
a few common wordings per language (`InitialMartyriaCommonWordings`); they are
wordings, not styles, and scores and mode keys never name them. A new score,
and a score saved before initial martyria styles existed, gets a new default
style in the Greek "Traditional sign" wording lettered in the neume font.

MCP lists score-owned definitions and, optionally, the common wordings as
preset definitions (whose IDs are placeholders) with
`get_initial_martyria_styles`, with how each names modes 1 to 8 aloud
(`modeReadings`, from the resolver's reading generator) beside the
definitions. `edit_initial_martyria_styles` manages those
definitions and the score default. It shares the editor's undoable style and
reference updates. ModeKey edits use score-owned IDs or null to inherit the
default. Rich text mode keys are edited inside the owning box with
`edit_rich_text_mode_key` and projected as `embeddedModeKeys`. Martyriae and
tempos in rich text are edited with `edit_rich_text_music_sign` and projected as
`embeddedMusicSigns` (`documents/musicSignEdits.ts`). Text added to a
mode key (`ModeKeyElement.content`) is read and edited as the `modeKeyLine`
property, which embedded keys have too. Range copy
carries named initial martyria styles and their paragraph styles across scores.

Music-font lettering is available for supported Greek sign wordings. Style
names are unique within the score. Styles retain their lettering when saved
and copied.

## Bars and measures

Bars are boundaries, not glyph slots: `barAfter` on any staff element (a bar
after it) and `barInside` on a neume with a split point such as Running
Elaphron. MCP exposes each as flat fields: `barAfterRole` (`MeasureEdge` or
`Subdivision`; null removes the bar), `barAfterGlyph` (the bar's type in Manual,
the one style where it can be set, with `barStylePreset` `None`; there every
bar needs one, so set it with a new bar or role; it must fit the role: a theseos
for a `Subdivision`, any other for a `MeasureEdge`),
`barAfterOffsetX` and `barAfterOffsetY`, and the
same with `barInside`. The other fields need a bar; changing the role drops the
saved glyph. A page setup change from Manual to another style removes every
saved glyph in the same undo step, because that style decides how bars look.
Changing to Manual saves the glyph the old style drew on every bar, and moves
bars to the side of an inline martyria where the old style
drew them (see `getBarTypeChanges` in `src/services/BarStyleChanges.ts`). Manual
does not use `barHeight`. Copying
elements between scores changes the copies the same way as a style change,
except that a bar after a martyria that starts the passage stays after it. Manual ignores `barMartyriaPlacement` and
`barMartyriaIncludesRightAligned`: a bar after a martyria is drawn after it. A
bar before a martyria is drawn after the element before it, unless it was placed
on the martyria (`barAfterOnMartyria`, or `onMartyria` on the start bar). Then it
is drawn directly before the martyria, or above it at half height. Martyriae
ignore bar offsets, so a bar with one, unless placed on the martyria, is drawn
after the neume before it. The other
styles keep that field but ignore it. There, `barMartyriaPlacement` applies to
right-aligned martyriae only if `barMartyriaIncludesRightAligned` is true;
otherwise a bar beside one is drawn after the last neume before it. Copying
elements between scores in Manual also copies a bar placed on a martyria that
starts the range. Copying whole measures in Karas or Manual copies the bars at
both ends, also when one is outside the range (after a martyria or above the next
neume, say); the opening one is added only if no measure starts there already. In every
style, a bar that would go above a right-aligned martyria with a `tempo` above it
is drawn after the martyria.

`Subdivision` is valid for `barAfterRole`, `barInsideRole`, and `set_start_bar`
only in Manual (`barStylePreset: None`) or Karas (`barStylePreset: Karas`),
where every stretch between bars is a measure. Other
styles discard subdivisions on paste and page setup changes.

In Simonos Petras (`barStylePreset: SimonosPetras`), only unusual measures are
marked: `barAfterStartsMeasure` (also on `barInside` and `startBar`) is true on
the `MeasureEdge` at the start of one, which runs to the next `MeasureEdge`.
Removing elements keeps what is left of such a measure (see
`src/services/MarkedMeasures.ts`). Other styles keep the field but ignore it.
Measures, beat counts and drawn glyphs derive from bars and the
page setup bar style (`barStylePreset` and its options), so the legacy
`measureBarLeft`/`measureBarRight` fields are not exposed.

A staff or alternate line that begins with a neume or martyria can also have a
bar before it, `startBar`. It belongs to the collection, not to an element:
`get_elements` returns it beside the page's elements, and the `edit_elements`
action `set_start_bar` sets or clears it. After any other first element the
bar is that element's `barAfter`.

Edits follow the editor's rules (`src/services/BarEditing.ts`,
`src/services/elementRemoval.ts`): removing elements keeps bars in place,
changing a neume to one without a split point moves the bar inside it to
before it (replacing one also keeps that bar, unless the replacement gives a
`barInsideRole`, null included), a bar directly before a neume with a split point goes
inside it (except one after a martyria or at the end of a marked measure, and in
Manual only at half height), a bar that could not be drawn
where it is goes just before the next neume or martyria (see
`getBarSettlements` in `src/services/BarSettlement.ts`), and in the Simonos Petras
style a removed note's `measureNumber` moves to the next note. A `barInside` on
a neume without a split point is rejected.

Where numbers start measures (Simonos Petras), a `measureNumber` is enough to
form a measure: once its beats are there, the same undo step stores a bar at
both ends, the first with `barAfterStartsMeasure`. A bar that only starts a
measure also has `barAfterStartOnly` (with `barInside` in place of `barAfter`
where the number is on a neume with a split point, whose first note is not in
the measure), which hides it in styles with bars only
at the end. A stored bar before the number's beats run out ends the measure
there, with a warning in the editor. Without a number, two such bars mark a
measure whose beats are drawn if they are a whole 2 to 12.

In Karas, the page setup field `barAutomaticNumbers` (`Off`, `MoreThanFour` or
`OtherThanFour`) also draws the count of unusual measures on their first note.
These numbers are only drawn: notes do not report them as `measureNumber`.
While they are on, a stored `measureNumber` draws nothing and can only be
cleared. Turning them off draws the stored ones again; changing to another bar
style removes them.

In Karas a `measureNumber` is stored as `Counted`, whatever number is given:
the note draws the beats of its measure. The other styles reject `Counted`.

Layout moves a drawn number left when it would touch its own neume or marks,
except in Melkite RTL scores. Setting `measureNumberOffsetX` or
`measureNumberOffsetY` (in em of the neume size, from the number's usual place)
turns that off for the note, also with 0. Clear both with null to turn it on
again.

## Glyph scaling

`glyphScaling` (off by default) lets each justified line's notes, martyriae and
tempos, with their lyrics and other attachments, be drawn slightly narrower or
wider to improve line breaks and spacing. Heights do not change.
`glyphScalingMinimum` (0.95 to 1, default 0.98) and `glyphScalingMaximum` (1 to
1.05, default 1.02) are the narrowest and widest; 1 turns off that direction.
They have no effect while `glyphScaling` is false, in right-to-left scores, in
footnote text, on centered lines, or in paragraphs with inline text boxes or
images. A very tight line may be drawn slightly narrower than the minimum.

## Footnotes

Clients can request `get_rich_text_format` with `topics: ["footnotes"]` for the
authoring workflow, constraints, and an executable rich-reference insertion example.

`edit_elements` supports `insert_footnote` with a main-score Note or Martyria `elementRef`
(and optional body `elements`) and `remove_footnote` with that musical reference.
Tempo elements cannot own footnotes and expose no footnote properties.
For a main-score RichTextBox, `insert_footnote` also requires `contentKey` and
`htmlOffset`: a UTF-16 offset in the stored panel HTML, within paragraph text or
immediately after a paragraph opening tag. Insertion inside tags, entities, or
surrogate pairs is rejected. The panel must be active for the box's layout.
Rich markers serialize as atomic `span.neanes-footnote` objects with a
`data-footnote-id` attribute; displayed numbers are generated. Markers render
with `font-variant-position: super`, using the font's superscript glyphs when
available and browser-synthesized glyphs otherwise. Surrounding inline formatting
wraps the marker and must be preserved when editing HTML. To remove a rich
reference, update that panel's HTML to remove its span, or remove the owning box.
The same transaction removes the body; undo restores both. Unknown or duplicate
references and references outside main-score rich textboxes are rejected.
Panel reference order is left/center/right for multipanel boxes and top/bottom
for inline boxes, in document order. Plain textbox references are unsupported.
Updating a rich textbox's `multipanel` moves its text, including references,
between `content` and `contentCenter`, as in the UI. Side panels keep their text
while it is off, but may not then hold references. If the update supplies the
destination field, nothing is moved. Insertions use the fields as given.
Each reference owns a separate body; nested and shared references are unsupported.
Read RichTextBox `footnoteReferences` with `properties: ["footnoteReferences"]`
to get `{footnoteId, contentKey}` entries in active panel/source order without
fetching HTML. The property is omitted when there are no active references.
It is read-only; `isNotNull` predicates locate boxes with references.
`insert_footnote` returns `createdFootnotes: [{footnoteId, elementRef, contentKey?}]`
for new bodies surviving the transaction. `elementRef` identifies their final
main-score owner; `contentKey` is present for rich references.
Use these IDs directly in body/marker edits; `includeCreated: false` suppresses
this list as well as created element references.

Read the musical anchor's read-only `footnoteId`, calculated `footnoteNumber` (automatic references only), and `footnoteMarker` (the displayed label), then use
`collection: { kind: "footnote", footnoteId }` with normal element readers/edits.
The body has its own elements and lyrics; an empty body has no elements and
lays out as its label line only. Musical state
starts from immediately after the anchor and then evolves independently. Rich
references use the context at their textbox. With no explicit body elements, a
rich reference creates an empty RichTextBox styled with Footnote Text; musical
references create an empty staff.
Removing its main-score reference removes the body in the same history operation;
copying the reference copies the body with a new identity.

`get_page_setup` / `update_page_setup` expose `footnoteFormat` (`numbers` or
`symbols`), `footnoteNumbering` (`continuous`, `page`, or `section`),
`footnoteLocation` (`bottomOfPage`, the default, or `belowText`, which places
the footnote area directly after the page's last line of text),
`footnoteSymbolSequence` (`standard` or `asterisks`), `firstFootnoteNumber`,
`showFootnoteHorizontalRule`, `footnoteHorizontalRuleLength` (percent),
`footnoteSpaceAboveRule`, `footnoteSpaceBelowRule`, `footnoteRuleThickness`,
`footnoteRuleColor`, and
`footnoteReferenceParentheses` (defaults to true; applies to Note and Martyria
reference markers). The API uses pixels for spacing and thickness. Page Setup
displays them in points (6 pt, 2.6 pt, and 1 pt by default). Only the space
above applies when the rule is hidden. Placement and collision clearance use
measured marker ink bounds. Symbol positions use the same 1-based
`firstFootnoteNumber`:
`U+002A`, `U+2020`, `U+2021`, `U+00A7`, `U+00B6`, `U+2016`, then each symbol
twice, three times, and so on. Starting values are limited to 1,000,000 for
numbers or a label of at most 64 repeated symbols (positions 1-384 in the
standard sequence, 1-64 in the asterisks sequence). Invalid starts are rejected
before applying settings; the automatic sequence itself can continue beyond this
starting-value limit.
The `asterisks` sequence uses `*`, `**`, `***`, and so on. Changing format or
symbol sequence preserves the start and numbering.
Page restarts follow physical pages, independent of displayed page numbers.
Section restarts use the same nonempty section running markers as the editor;
content before the first marker belongs to the initial section. Neither page
nor section restarts consume sequence entries for custom markers.
Use `update_footnote` with `footnoteId` and `marker` to change a marker. Null restores
automatic numbering; custom markers are trimmed, contain 1-16 Unicode characters
without control characters, and do not consume an automatic number. `get_elements`
for a footnote collection includes `footnote: {id, marker, label, number}`: `marker`
is the stored override or null, `label` is the displayed string, and `number` is
null for custom markers. Rich textbox references display the label directly;
musical references surround it with parentheses when
`footnoteReferenceParentheses` is enabled. Body labels have no parentheses.
Musical markers are centered above their anchor. Note and Martyria markers use vertical collision clearance from neumes,
barlines, attached marks, and other reference markers. Their ink starts with its bottom 0.75 neume-font em above
the musical baseline, rising only as needed for collision clearance.
Replacing a musical anchor preserves its footnote and marker offsets; explicit
replacement offsets override the inherited value independently for each axis.
Edit `footnoteOffsetX` / `footnoteOffsetY` on Note or Martyria elements (in neume-font em units; positive means right/down). Collision
clearance raises the marker after applying these offsets and accounts for
collision regions across the finished musical line, including neighboring
neumes, barlines, and other reference markers. Musical references do not reserve
horizontal space or change line/page breaks. The Footnote Properties dialog exposes these same
values in a positioning section that starts collapsed, with a draggable preview and reset control.
The preview includes the preceding and following musical elements on the same
line, dimmed and positioned using their page coordinates. Automatic marker
placement in the preview uses the same finished-line obstacles and preceding
reference markers as page layout.
Set `footnotePositionOverride: true` to disable automatic collision clearance for that
marker and use the offsets directly from the default baseline-relative position.
The dialog enables manual controls with an Override position checkbox; enabling it
preserves the current page position, and disabling it resets offsets to zero.
The override is saved, copied, and inherited when replacing musical anchors;
explicit replacement values (including `false`) take precedence.

Page occurrence readers include the `footnote` region; page line counts include
main and footnote lines. Range selections can identify the active footnote
collection. Footnote numbering follows document reference order across pages.
`get_staff_lyrics` and the `set_staff_lyrics` edit action also accept this
collection selector for independent authoritative footnote lyrics.
Rich-text references use the box's default font family and size for superscript
markers. Custom labels and automatic labels in continuous or section numbering
use their rendered width. With page restart, automatic rich-text references start with the configured
starting label's width. After pagination assigns the actual labels, the renderer
remeasures text at those widths. If measured growth causes a page break,
settlement can retain the break even if the new label is narrower. Custom
markers do not advance the sequence.

Editor automation and private workers lay out, measure text boxes, then lay out
again. Footnote bodies use natural heights even if a stored rich-text box is
scrollable. The fixed body gutter is 1.8em for the marker plus a 0.4em gap, both
relative to the body marker font size. Visual exports reconcile measured heights
with the existing pass limit and retain maxima for header/footer templates.
Whole-footnote pagination is used initially. An oversized body remains editable
and saveable, but settled page discovery/visual export fails explicitly until it
fits. Run the self-launching `footnotes` integration scenario for both document
scopes and real editor/rendering behavior.

Footnote typography uses the built-in `footnote-text`, `footnote-body-marker`,
and `footnote-reference` paragraph styles. Superscript is not a paragraph-style
property. The body-marker style inherits Footnote Text, including its font size.
Body labels render on the baseline, with a period after numeric markers and no
period after symbols. Parenthesized musical references retain their existing
position and configured reference font size without scaling.
