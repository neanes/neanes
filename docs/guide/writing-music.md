<!-- markdownlint-disable MD041 -->

<script setup>
import {
  PhAlignRight,
  PhCrosshair,
  PhFile,
  PhParagraph,
  PhTextAlignCenter,
} from '@phosphor-icons/vue';
import martyriaIcon from '../../src/assets/icons/martyria.svg';
import tempoSignIcon from '../../src/assets/icons/agogi-poli-argi.svg';
</script>

# Writing Music

This chapter follows the everyday process of building a musical passage: enter quantitative neumes, add supporting signs, mark its musical structure, and control where it breaks across lines and pages. If Auto, Insert, and Single are unfamiliar, begin with [Getting Around and Editing a Score](/guide/editor-basics.html#choose-how-new-music-is-entered).

## Enter a passage

Leave **Auto** active when entering a new passage. Choose a quantitative neume in the Neume Selector, and Neanes advances to the next position. Continue choosing neumes to build the melody from left to right.

The outlined neume is both the current selection and the entry position. If Neanes replaces or inserts music somewhere unexpected, undo the edit and check the selection and entry mode before continuing.

As an alternative to clicking the Neume Selector, you may use the shortcuts in the [Neume Keyboard reference](/guide/keyboard.html).

## Add supporting signs

Select a quantitative neume to show its toolbar along the bottom of the editor. This toolbar contains the signs and settings that belong to that neume, including time signs, gorgons, vocal-expression signs, accidentals, fthoræ, measure numbers, note indicators, and ison indicators. The controls for bars are in the main toolbar; see [Add barlines and measure numbers](#add-barlines-and-measure-numbers).

![The selected-neume toolbar in dark mode](./images/guide-neume-toolbar-dark.png)

Hover over a control to see the sign's name and, when available, its keyboard shortcut. Choose a control to apply its sign to the selected neume.

Some controls provide a family of related signs. By default, press and hold the control, move to the desired sign, and release. To open these menus with a click instead, choose `Edit > Preferences` and change **Menu Interaction** to **Click to open menu**.

Supporting signs do not follow Auto, Insert, or Single. They always change the selected neume and leave the selection in place.

Neanes also uses attached fthoræ when calculating the scale of subsequent notes and automatic martyriæ. They therefore affect more than the appearance of the selected neume.

For most supporting signs:

- Choose the applied sign again to remove it.
- Choose a different sign in the same category to replace it.
- Use **Undo** if the result is not what you intended.

A disabled control means that the selected quantitative neume cannot accept that sign in the current position.

### Target part of a compound neume

Some quantitative neumes contain two or three components that can carry separate gorgons, fthoræ, or accidentals. When such a neume is selected, **Neume Select** appears at the end of the bottom toolbar.

Choose the button showing the component you want to target, then add the supporting sign. The highlighted component is the target for the next applicable gorgon, fthora, or accidental. Choose another component before applying a sign that belongs elsewhere in the same neume.

<div class="guide-screenshot-grid">
  <figure>
    <img
      src="./images/guide-neume-select-target-dark.png"
      alt="The secondary component selected in the Neume Select controls"
    />
    <figcaption><strong>Choose a component.</strong> The highlighted button is the current target.</figcaption>
  </figure>
</div>

If a sign appears on the wrong component, undo it, choose the intended component under **Neume Select**, and apply the sign again.

## Mark musical structure

### Insert another initial martyria

A score can contain more than the initial martyria created with a new score. Use another standard initial martyria when a later hymn or section begins in a new mode:

1. Select the element that should precede the new initial martyria. To add it at the end of the score, choose `Edit > Go to End`.
2. Choose `Insert > Initial Martyria`.
3. In the Initial Martyria dialog, choose a mode on the left and one of its supplied martyriæ on the right.

Neanes inserts the initial martyria after the selected element and uses it to establish the note and scale for the music that follows. To change it later, double-click it, right-click it and choose `Change Initial Martyria`, or use **Change Initial Martyria** in its bottom toolbar.

For wording and typography, the ambitus, or an initial martyria within a line of music, see [Initial Martyriæ](/guide/initial-martyria.html).

### Insert a martyria

Select the element that should precede the martyria, then choose **Martyria** <img :src="martyriaIcon" class="guide-action-icon guide-neume-action-icon" alt="" aria-hidden="true" /> in the main toolbar. The active entry mode controls whether Neanes advances and replaces the next element, inserts a new martyria, or changes only the selected element.

With **Auto** enabled, Neanes sets the martyria's note and scale from the initial martyria, the preceding melody, and any fthoræ. This usually gives the appropriate martyria for the music that came before it.

If the calculated note falls outside the range supported by Neanes, the martyria displays a question mark (`?`). Check the preceding melody and fthoræ, or turn off **Auto** and choose the martyria's **Note** and **Scale** manually.

Choose the martyria manually when it needs to introduce what follows instead. For example, if one hymn ends on Di and the next hymn begins on Pa, the martyria between them may need to show Pa rather than the final note of the preceding hymn. A manual choice can also be useful for a scale such as Spathi, whose martyria is not well defined within the tradition.

Select the martyria and open `View > Properties`. Turn off **Auto**, then choose its **Note** and **Scale**. Use **Martyria Sign Override** when the displayed martyria sign itself needs a different form.

The bottom toolbar for a selected martyria also lets you add a fthora or tempo sign, which belong to that martyria rather than becoming separate score elements. To add a bar beside a martyria, use the main toolbar; see [Add barlines and measure numbers](#add-barlines-and-measure-numbers).

To end a line with the martyria against the right margin, select it and choose **Align Right** <PhAlignRight class="guide-action-icon" weight="duotone" aria-hidden="true" /> in its bottom toolbar. You can also right-click the martyria and enable **Align Right**. Neanes moves the martyria to the right edge and begins the following material on a new line.

When **Align Right** is enabled, a **Neume** <span class="guide-inline-neume" aria-hidden="true">&#xe082;</span> control appears in the martyria's bottom toolbar. Use this control to add a quantitative neume directly to the right of the martyria. The added neume belongs to the martyria; it is not the same as choosing a quantitative neume in the Neume Selector, which enters a separate score element according to the active entry mode.

### Add a tempo sign

Choose **Tempo Sign** <img :src="tempoSignIcon" class="guide-action-icon guide-neume-action-icon" alt="" aria-hidden="true" /> in the main toolbar to insert a separate tempo sign. Open its menu to choose from the available signs.

Select a tempo sign and set its **BPM** in Properties when the playback speed should differ from its default. You can set the defaults for each tempo sign under `Edit > Preferences`.

To attach a tempo sign to a martyria instead, select the martyria and use its bottom toolbar. A martyria can carry a tempo sign to its left, above it, or to its right.

### Add barlines and measure numbers

The way you add bars depends on the bar style in Page Setup. **Bar** and **Subdivision** mark measures, so they are not available in the [**Bars Only**](#add-bars-in-the-bars-only-style) style, which new scores use until you choose another.

In **Karas**, select a quantitative neume or martyria and press <kbd>Ctrl</kbd>/<kbd>Cmd</kbd>+<kbd>B</kbd>, choose `Insert > Bar`, or choose **Bar** in the main toolbar to put a bar after it. The element stays selected, so you can keep adding signs to it, and choosing **Bar** again removes the bar. To put a bar before the selected element instead, press <kbd>Ctrl</kbd>/<kbd>Cmd</kbd>+<kbd>Alt</kbd>+<kbd>B</kbd>, choose `Insert > Bar Before`, or open the menu beside **Bar** and choose **Before**; do the same again to remove it.

A subdivision (theseos) splits a measure into groups. Only **Karas** has them. Press <kbd>Ctrl</kbd>/<kbd>Cmd</kbd>+<kbd>Shift</kbd>+<kbd>B</kbd>, choose `Insert > Subdivision`, or choose **Subdivision** in the main toolbar. Add <kbd>Alt</kbd> for one before the selected element. Using **Bar** on a subdivision turns it into a bar, and the other way around.

Some neumes, such as Running Elaphron and Kentemata with Oligon, hold a half-height bar above them, because a measure starts at their second note. A bar that would be directly before one of these neumes goes above it. A measure number on such a neume counts from the second note and appears to the right of the bar. There are two exceptions: a bar after a martyria stays with the martyria, and in **Simonos Petras** the bar at the end of a measure stays there. On one of these neumes, choosing **Bar** when the bar is after it moves a bar above the neume before removing it.

In **Insert** mode, neumes typed with the element selected go before the bar that follows it. To continue after the bar, press <kbd>Right Arrow</kbd> to select the bar, then type.

In **Karas**, to make several neumes one measure, select them and press <kbd>Ctrl</kbd>/<kbd>Cmd</kbd>+<kbd>B</kbd>. Neanes puts a bar at each end that does not already have one. If they are already one measure, this removes the bars at both ends, which joins it to the measures beside it.

In **Simonos Petras**, the **Bar** command makes the selected neumes a measure instead of placing a single bar. Its toolbar button is called **Mark as Measure**, and **Bar Before** and **Subdivision** are not available. See [Number measures as in the Simonos Petras scores](#number-measures-as-in-the-simonos-petras-scores).

When you cut or copy whole measures in **Karas** or **Bars Only**, the bars at both ends go with them. When you paste them, Neanes adds the bar before them only if there is not one already, and none at the start of a section. If the selection starts or ends partway through a measure, the bars at its ends are not copied.

A bar can also go before the first neume of a score. Moving left from that neume selects the bar, and moving left again goes to the start of the score.

#### Add bars in the Bars Only style

In the **Bars Only** style, which new scores and scores from earlier versions use until you choose another, you choose the type of each bar. In place of **Bar** and **Subdivision**, the right end of the main toolbar has a button for each type: single, double, and theseos at full height in the top row, and at half height in the bottom row. You can also hold <kbd>W</kbd> and press <kbd>J</kbd> (single), <kbd>K</kbd> (double), or <kbd>L</kbd> (theseos), adding <kbd>Shift</kbd> for half height.

Choose a type to add a bar before the selected element, choose it again to move the bar after the element, and again to remove it. If there are bars on both sides, the first press removes the one after. Choosing another type changes the bar after the element or, if there is none, the bar before it. With a bar selected, choosing a type changes that bar, and its current type is highlighted.

A half-height bar you add before a martyria goes above it, and a bar after a martyria stays after it. This also works for a martyria that is aligned right, except that a half-height bar goes after the martyria if it has a tempo sign above it. A bar you add after the last neume before a martyria stays between the two. To move it to the martyria, select the martyria and choose the type there.

When you cut or copy a martyria in **Bars Only**, the bars you placed on it go with it.

#### How bars are drawn

In the styles that mark measures, Neanes chooses how each bar is drawn from the bar style in Page Setup and the measures on either side. In styles that allow measure subdivisions, a subdivided measure gets double bars unless it is longer than 12 beats. A bar above a neume is at half height. The style also decides whether a bar next to a martyria goes above or after it, and where a bar is drawn when a line breaks there. Deleting all the neumes of a measure leaves the stronger of its two bars.

To change how a bar looks, choose its type in **Bars Only**. The other styles decide this themselves: in **Karas**, add a subdivision to a measure to give it double bars.

#### Add measure numbers

On a selected quantitative neume, the **Measure Number** control adds a number from 2 to 12 above the music; choose the same number again to remove it. What the number means depends on the bar style:

- **Simonos Petras**: you choose the number. It starts a measure of that many beats at its neume, and Neanes adds the bar where those beats end. See [Number measures as in the Simonos Petras scores](#number-measures-as-in-the-simonos-petras-scores).
- **Karas**: Neanes counts the number. **Measure Number** is a single button that adds a number above the selected neume, or removes it. You decide which neumes of a measure show one. To let Neanes number unusual measures instead, turn on [**Automatic beat numbers**](/guide/page-layout.html#choose-a-bar-style) in Page Setup; the control is then unavailable. The number shows the beats of the whole measure that the neume starts in, or of the measure that starts at a bar above the neume, and it updates when you move the bars. While you edit, a question mark shows where there is no number to draw: outside a measure, or where the beats are not a whole number from 2 to 12.
- With the **Bars Only** style, the number is printed as you typed it.

A measure number that would touch its neume or one of its signs, such as an ison indicator, moves a little to the left. If a number is too large to fit there, it stays in its usual place. A number on a neume with a bar above it goes to the right of the bar instead, and moves a little down, or up, if it would touch one of the neume's signs. To place a number yourself, use the **Neume Positioning** dialog. Neanes then leaves it where you put it, until you click **Reset position** beside its offsets.

To change the look of measure numbers, edit the **Beat Number** paragraph style. See [Style beat numbers](/guide/page-layout.html#style-beat-numbers).

### Number measures as in the Simonos Petras scores

With the **Simonos Petras** style, a number and the bar that ends its measure belong together. You can make a measure in two ways:

- **Choose the number:** select the first neume of the measure and choose its **Measure Number**. The bar appears once the measure has enough beats, so you can add the number before you type the rest. Neumes you type after that go after the bar.
- **Select the neumes:** select the neumes of the measure and press <kbd>Ctrl</kbd>/<kbd>Cmd</kbd>+<kbd>B</kbd>. Neanes counts their beats and puts the number on the first neume. Do the same again to remove the measure. If some of the neumes were in another numbered measure, the new one replaces it.

To remove a measure, delete its number or the bar that ends it. Either one removes both. To change how many beats it has, choose another number, and the bar moves.

Neanes remembers where each measure starts and ends in every bar style. The style and its options decide which of those bars are drawn, and whether the number is.

If you delete the numbered neume, the number moves to the next neume of the measure.

The music between numbered measures goes by twos, so a two-beat measure needs no number or bar. Neanes counts these measures from the start of the section, and starts again after each bar, numbered measure, and mode key. No measure goes past a mode key. They appear only in the editor, as described in [Follow measures as you write](#follow-measures-as-you-write). A neume held past the second beat joins the measures it covers into one, so the measures after it stay on the beat, and a warning marks the joined measure, as a measure of more than two beats needs a number.

Some measures cannot be numbered right away:

- **The beats are not a whole number from 2 to 12:** a measure made from selected neumes shows a gray question mark in place of the number. The question mark is not printed. Once you correct the beats, the number takes its place.
- **The number's beats end where no bar can go:** for example, in the middle of a held note. Neanes shows a warning and draws no bar. Correct the beats or the number, or add a bar yourself.
- **A bar you added comes too early:** it stays and ends the measure there, with a warning. Click the warning to move the bar to where the number says, or to change the number.

To make an upbeat a measure of its own, select it and press <kbd>Ctrl</kbd>/<kbd>Cmd</kbd>+<kbd>B</kbd>. It needs no number. Neanes marks any other single beat left before a bar or a number with a warning.

### Follow measures as you write

Neanes counts the beats of every measure as you write. Nothing described here is printed or exported.

- **Current measure:** the measure around the selection has a light tint behind its neumes. Its edge is dashed until you type the bar that closes it. To tint every measure, alternating, choose `View > Measures > Highlight All Measures`.
- **Status bar:** shows the measure and beat, for example _Measure 12 of 40 · beat 3 of 2+2+2_. **Simonos Petras** shows only the beat, for example _Measure · beat 2 of 3_. Measure numbers restart in each section and after each mode key. While a measure is still open, it shows how many beats it has so far. A measure longer than 12 beats shows _more than 12 beats_: Neanes stops counting there.
- **Warnings:** an amber triangle marks a measure longer than 12 beats, bars marked as a measure that grew past 12 beats (in **Simonos Petras**), a finished measure whose beats do not add up to a whole number, or a numbered measure whose beats do not match its number. Where measures without a number have two beats, it also marks a measure with any beats left over before the next bar or number, except an upbeat you made a measure. Click it to read the warning; for a number mismatch, **Fit bar** ends the measure where the number says, and **Change number** makes the number match the bar. For a measure joined by a held neume, **Number as** numbers the whole joined measure, and **Number the first** numbers only the beats up to and including the held neume, as pressing <kbd>Ctrl</kbd>/<kbd>Cmd</kbd>+<kbd>B</kbd> on those neumes would. For beats left over before a bar or number, a button marks them as a measure the same way: **Make it a pick-up** for one beat at the start, **Mark as a 1-beat measure** for one beat elsewhere, and **Number as** for more. The status bar counts the warnings; click the count, or choose `Edit > Next Measure Warning`, to go to the next one.

To turn off the tint or the warnings, clear **Highlight Current Measure** or **Show Warnings** under `View > Measures`.

## Control line and page breaks

Neanes normally chooses line and page breaks automatically. Add a forced break only when the musical or textual structure requires one at a specific place.

Select the element after which the break should occur, then choose one of these controls in the main toolbar:

- **Line Break** <PhParagraph class="guide-action-icon" weight="duotone" aria-hidden="true" /> starts the next element on a new line.
- **Centered Line Break** <svg class="guide-action-icon" viewBox="0 0 24 24" width="1em" height="1em" aria-hidden="true"><PhParagraph size="24" weight="duotone" transform="matrix(0.75 0 0 1 -2 0)" /><PhTextAlignCenter size="12" x="12" y="12" /></svg> centers the current line and starts the next element on a new line.
- **Page Break** <PhFile class="guide-action-icon" aria-hidden="true" /> starts the next element on a new page.

Choose the active break control again to remove the break. Choosing a different break type replaces the existing one. A marker above the selected element shows where the forced break is attached.

To discourage an automatic line break without forcing the next element onto a particular line, select the first of the two elements and enable **Keep with Next** in Properties. It cannot override a forced line or page break.

::: tip Prefer automatic layout
Forced breaks are useful for meaningful phrase boundaries and deliberate page turns. If many lines need manual breaks, adjust the spacing and line-width settings in [Page Layout and Books](/guide/page-layout.html) before placing more of them.
:::

## Adjust horizontal spacing

Use **Space After** when a note, martyria, or separate tempo sign needs a small one-off horizontal correction. Select the element, open `View > Properties`, expand **Positioning**, and change **Space After**:

- A positive value adds space before the next element.
- A negative value pulls the next element closer.

The value is measured in points and participates in line layout, so check the surrounding line after making a large adjustment. For spacing problems that repeat throughout the score, change the spacing settings in [Page Layout and Books](/guide/page-layout.html) instead.

## Fine-tune positions

Neanes positions supporting signs automatically. If one neume still has a collision, double-click it, right-click it and choose `Positioning`, or select it and choose **Positioning** <PhCrosshair class="guide-action-icon" aria-hidden="true" /> in the bottom toolbar.

Choose the affected sign, then drag its blue handle or edit its **Left** and **Top** values:

- Decrease **Left** to move the sign left; increase it to move right.
- Decrease **Top** to move the sign up; increase it to move down.

The adjustment applies only to the selected neume. Use it for an isolated problem, not to correct spacing throughout the score. For repeated problems, change Page Setup or allow the automatic line breaking to reflow the passage.

## Next steps

Learn how to [enter and manage lyrics](/guide/lyrics.html), or consult the [Neume Keyboard reference](/guide/keyboard.html) for an alternative way to enter music.
