# Layout ownership

`LayoutService.processPages` prepares line dimensions and footnote bodies, calls
`buildContentPages`, then positions main content and bottom-aligned footnotes.
The page builder works with prepared heights, footnote IDs, explicit and
remembered breaks, drop-cap continuation requirements, and measured page
reservations. It returns line membership, offsets, and whole-footnote ownership,
and reports overflow and the lines that triggered it.

Fill-width inline rich text takes the remaining width after musical line
breaking, up to a following right-aligned martyria or the end of the line.
Rich-text reference widths come from the labels assigned to the current pages.
Body gutters are fixed at 2.2 times the body marker font size (a 1.8em marker
area plus a 0.4em gap). Labels align against the body boundary and may extend
outward for long markers.

Page fitting uses the appropriate header and footer reservations for ordinary
and chapter-opening pages. It accounts for the first chapter marker in each
candidate group before placing those lines.

# Measurement

The editor, private worker, and visual exports use
`WorkspaceLayoutSettlement` to repeat layout and DOM measurement. Eligible
page-restarted references start with fresh heights and widths based on the
starting label. Once that geometry settles, each pass uses the widths of its
assigned labels. When measured growth among elements sharing a page in the
previous pass causes an overflow break, settlement remembers the first score
element of the movable line or group. It retains the
break even if a subsequent label is narrower and clears it after publication.
`LayoutReconciliation` applies the measured heights. Each operation retains the
largest height for repeated header/footer templates. In scores with footnotes,
it also retains the largest height for page-capped main-score rich-text boxes
at their current box and marker widths. This lets a box grow after moving to
a page with a larger cap. In footnote-free scores, main-score boxes can shrink
between passes. Footnote bodies use natural height, including rich-text boxes
with a stored scrollable setting.

Between passes only measured box heights change, and paragraph preparation
reads them only as the line height of a block text box, which is a paragraph
of its own. Each pass after the first therefore reuses every prepared
paragraph and its placed lines (`heightsOnly` in `processPages`), refreshes
those line heights, and paginates in full. Lines that move are re-placed.

Settlement rejects stale measurements and fails on the twelfth changed pass.
The measurement and rendering lifecycles handle cancellation. Overflow remains
editable and visual export validation rejects it.

The live editor always publishes a synchronous layout first, using the
current heights. For eligible page-restarted layouts this pass reuses
unchanged paragraphs like any other edit and keeps the page breaks the last
settlement of committed content retained (breaks measured with an
uncommitted rich-text draft are not carried), until the next settlement
replaces them. Once the user
has paused input for 750 ms, or 150 ms when no step of the workspace's last
settlement took 100 ms or more, the editor settles a detached copy offscreen
and publishes the result as a refinement. A key press or repeat (other than a
modifier alone), pointer press, or wheel scroll during the wait restarts it. Settlement
yields to the event loop between its passes, so input runs while it works;
an edit supersedes it, and other input does not. Publishing replays the
settled pass on the originals, reusing their last layout's paragraphs when no
change is pending and that layout was recorded, and re-renders the pages.
When the comparable detached pass took 100 ms or more, it publishes only once
input has paused for 750 ms: the last pass when the originals' last layout
lets the replay reuse every paragraph, and otherwise the first, which
prepares every paragraph (as after a draft was published, which records no
layout). Background settlement does no work while any pointer is pressed: if
the start delay ends during a press, release of the last pointer restarts it,
and a press during settlement pauses it at its next yield until release. A
detached pass expected to take 100 ms or more (the last pass, or before the
first, the longest step of the last settlement) also waits at its yield until
other input, such as a key press or wheel scroll, has paused for 750 ms. An explicit request
still starts and proceeds at once. The 20-second settlement limit counts only
settlement work, not these pauses or the wait to publish, so settlement is
not abandoned while input continues. The published settled pass is recorded,
so the next edit reuses it. Publishing keeps a focused lyric's caret and a
focused rich-text box that stays on its line.
Settlement that would move a focused rich-text box, or that finishes while a
plain text box or drop cap is focused, waits for blur. Interactions use
whichever layout is displayed; output (print, export, and MCP) starts
settlement at once and waits for the settled result. A failed settlement
leaves the synchronous layout displayed and drops the carried page breaks. Other live layouts retain their
debounced DOM height callbacks.
