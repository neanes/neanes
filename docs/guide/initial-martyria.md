# Initial Martyriæ

An initial martyria establishes the starting note and scale for the music that follows. Choose a supplied initial martyria for the mode and starting pitch you need, then use a style to decide how it is written. You can [add short text](#add-text-to-an-initial-martyria) to it, such as a rubric or the name of a makam. Use a rich text box when it needs to sit alongside a longer heading, within a line of music, or in a fully custom setting.

## Choose an initial martyria

To add one before a hymn or section, select the element just before the insertion point and choose `Insert > Initial Martyria`. To insert at the very beginning of the score, choose `Edit > Go to Start` first. To change an existing one, double-click it, right-click it and choose **Change Initial Martyria**, or use the **Change Initial Martyria** button in its bottom toolbar.

In **Select Initial Martyria**, choose a mode, select the initial martyria with the starting pitch and signs you need, and press **Update**. Double-clicking a choice also applies it. For variants with an optional diatonic fthora, see [Show a diatonic fthora](/guide/faq.html#how-do-i-show-a-diatonic-fthora-in-the-initial-martyria).

The bottom toolbar also lets you choose a style, adjust the size and alignment, or attach a tempo sign. In `View > Properties`, use **Positioning** to set the **BPM**, **Gap Above**, or **Gap Below**. The **Initial Martyria** section contains **Ignore Attractions** and, for third and grave modes, **Permanent Enharmonic Zo**. See [Playback](/guide/playback.html) for how these settings affect the melody.

### Show the ambitus

Select a standalone initial martyria and enable **Show Ambitus** in Properties or in its right-click menu. The ambitus shows the lowest and highest notes from that initial martyria to the next mode change or the end of the score.

## Add text to an initial martyria

You can add your own text before, between, or after the parts of an initial martyria, for example `Of the Forerunner. Fourth Mode. Δι` or `Second Mode. When he took thee. Πα`.

![Four italic initial martyriæ with added text: a name in quotation marks, a word in upright parentheses, the title of a model melody, and a black rubric before the red mode name](./images/guide-initial-martyria-added-text.png)

1. Right-click the initial martyria and choose **Edit Text…**, or select it and use the **Edit Text** button in the bottom toolbar. For an initial martyria inside a rich text box, select it and choose **Edit Text** in Properties.
2. Click where the text should go and type. The shaded parts are the mode name, the mode sign if the wording shows one separately, and the starting note. They come from the mode and the style, so you cannot edit, move, or delete them here. The spaces and punctuation between them are ordinary text that you can change.
3. To format some of the text, select it and use the controls above the line to set its paragraph style, font, style, size, or color. Text that you do not format looks like the mode name.
4. Press **Update**.

![The Edit Initial Martyria Text dialog, with the mode name and starting note shaded and the added text between them](./images/guide-initial-martyria-edit-text-dialog.png)

The text stays when you choose a different initial martyria. To remove it, choose **Clear all text** in the same dialog and press **Update**. This also restores the original punctuation.

The text stays on one line, and Neanes warns you when it does not fit, counting the ambitus and tempo on the same line. Inside a rich text box, the warning appears when the text is wider than the box. Use a [rich text box](#insert-an-initial-martyria-in-rich-text) instead for a longer rubric that needs several lines, for text that contains neumes, or to reword the mode name itself.

## Initial Martyria Styles

A style controls the language, the wording of the mode name, whether a mode sign appears, and the typography. Styles are saved with the score. New scores start with the traditional neume-font form.

### Add or change a style

1. Open `Format > Initial Martyria Styles…`, or select an initial martyria and choose **Manage styles…** in Properties.
2. Choose **Add style**. To revise a style already in the score, use its pencil button (**Change wording**).
3. Choose a **Language**. If **Which term do you use?** appears, pick the term you use for the mode, such as **Mode** or **Tone** in English. Use **With mode sign** to choose whether the wording includes the traditional sign. Where available, **Transliterate starting note** shows a form such as `Pa` for `Πα`.
4. Under **How is the first mode written?**, choose the sample that matches the wording you want. For Greek, the **Neume font** group offers traditional lettering from the score's music font. If **How are the plagal modes written?** appears, choose a sample there as well. See [Choosing a wording](#choosing-a-wording) for an example.
5. Check the chosen wording and its readings under **All eight modes**. Click **Add style** or **Change wording** to accept your choice.
6. In the styles list, give the style a name and choose its paragraph styles as needed. Press **Update** to save the changes.

Use **Duplicate** to make a variation of an existing style, for example to keep the same wording at a different size. Editing a style updates every initial martyria that uses it. If you delete a style in use, choose its replacement under **Use instead**.

### Choosing a wording

For an English heading that reads **Mode 1** beside the mode sign, choose **English** and **Mode**, then turn on **With mode sign**. Under **How is the first mode written?**, select the sample that shows **Mode 1** with the sign.

Under **How are the plagal modes written?**, compare the samples showing **Plagal of Mode 1**, **Plagal Mode 1**, and **Mode 5**. Choose the one you want, then check how the headings look together under **All eight modes**.

The samples depend on the language, the term you choose, and **With mode sign**. For a heading that shows just the sign and starting note, choose a [bare initial martyria](#add-a-bare-initial-martyria).

### Set the default or style one initial martyria

To change the document default, click the star (**Set as default**) beside the style in **Initial Martyria Styles**, then press **Update**. This updates the initial martyriæ that follow the document default.

For an individual initial martyria, select it and choose a named style from **Style** in Properties or the bottom toolbar. Choose the **Default** entry, which includes the current style name, to follow the document default. Use **Size**, **Line Height**, **Color**, or **Outline** in Properties for a local adjustment. Clear the field's override to return it to the style's value.

### Set the typography

In **Initial Martyria Styles**, choose **Paragraph style** for non-Greek lettering and **Greek paragraph style** for Greek lettering. The dialog shows the controls used by the selected wording. When a wording offers **Use ordinal forms**, you can use the font's ordinal glyphs for suffixes such as the `st` in `1st`.

To edit the font, size, line height, color, or outline, open `Format > Paragraph Styles` and edit the paragraph style chosen for that lettering. By default, **Initial Martyria (Greek)** inherits from **Initial Martyria**, so changes to the parent also apply to Greek lettering wherever the Greek style inherits that setting. See [Paragraph Styles](/guide/text-and-styles.html) for how to share formatting across the score.

### Set the height

The **Line Height** of the paragraph style sets the height of an initial martyria, as a multiple of its text size. The text is centered in that height, so initial martyriæ with the same typography sit at the same height above the music, whatever their mode. The default is `2`. If you clear the field, the font's own line height is used.

The neumes above the starting note do not change the height, so some may extend beyond it. If one comes too close to the text or music around it, increase the **Line Height**, or set **Gap Above** or **Gap Below** for that initial martyria in Properties.

An initial martyria inside a [rich text box](#insert-an-initial-martyria-in-rich-text) takes its height the same way. Its line is as tall as the initial martyria or the text beside it, whichever is taller. For tighter lines, reduce the **Line Height** of the initial martyria.

Scores from earlier versions open with a line height of `2`, so some initial martyriæ, and the lines of text that contain them, may move slightly.

### Fonts and older scores

New Church Slavonic styles use the bundled **Old Standard** font for their text. If titla or Cyrillic numerals look wrong in an existing style, open **Change wording** and select **Use Old Standard** when offered. Check the preview, then click **Change wording** and **Update** to apply the font. Neanes assigns a paragraph style based on the one the martyria already uses, so it keeps its other typography settings.

When you open a score saved before initial martyria styles were introduced, its initial martyriæ use the traditional neume-font form. Look in the **Initial Martyria** paragraph style for the score's previous default size, color, and outline.

## Insert an initial martyria in rich text

Use this workflow to place a styled initial martyria beside text such as a hymn title or rubric.

1. Choose `Insert > Rich Text Box` and place the cursor where the initial martyria should appear.
2. In the rich-text toolbar, choose **Insert initial martyria** (Ηχ).
3. Choose a mode and an initial martyria, then press **Update**.
4. To customize it, select the inserted initial martyria while editing the box. In Properties, use **Style** to choose a document style, or **Change Initial Martyria** to choose a different starting pitch or set of signs. Type in the box to put text before or after it, and use **Edit Text** to [add text between its parts](#add-text-to-an-initial-martyria).

The inserted initial martyria sets the starting pitch and scale for the music after the box. If the box contains several, the last one sets the mode for the music that follows. A martyria or tempo sign placed before it in the text does not change that music. Leave **Mode Change Override** off to use the inserted initial martyria's settings. You can also [add a martyria or tempo sign](/guide/text-and-images.html#add-a-martyria-or-tempo-sign-to-a-heading) to the same box.

### Place it in the line of music

Select the rich text box and enable **Inline** under **Positioning** in Properties. The box has two content areas. The top aligns with the neumes and the bottom with the lyrics. Use **Top Y Offset** and **Bottom Y Offset** for small vertical adjustments. Enable **Center on Page** to center the box across the page instead of within the remaining space on its line.

## Add a bare initial martyria

A bare initial martyria shows the mode sign and starting note without spelling out the mode name. Use it when you want to introduce a hymn in your own words. Place the martyria beside your text in a rich text box so it still sets the starting pitch and scale for the music that follows.

1. Open `Format > Initial Martyria Styles…` and choose **Add style**.
2. Choose a **Language** and turn on **With mode sign**. Under **How is the first mode written?**, choose the sample that shows just the mode sign and starting note. For Greek, you can also choose that form under **Neume font**.
3. Click **Add style**, give the style a name, and press **Update** to save it with the score.
4. Type your heading in a rich text box and [insert an initial martyria](#insert-an-initial-martyria-in-rich-text) beside it. Select the inserted martyria and choose your new style under **Style** in Properties.

The **Language** choice can affect the order of the signs. Where available, **Transliterate starting note** shows a form such as `Pa` for `Πα`.

## Create a custom initial martyria

If the supplied initial martyriæ and styles cannot express what you need, assemble your own from text and individual symbols.

1. Choose `Insert > Rich Text Box` and enter the wording.
2. Insert the signs with **Insert Symbol** in the rich-text toolbar. These symbols do not affect the music, unlike the ones from **Insert Martyria** and **Insert Tempo Sign**. Select an inserted symbol to adjust its size, color, position, or spacing.
3. Select the box and open `View > Properties`. Under **Advanced**, turn on **Mode Change Override** and set **Note** and **Scale** for the music that follows.
4. Set **Parallagē Note** if a fthora maps the starting pitch to another note of the chosen scale. For example, for a Ni fthora on Ga, choose Ga as **Note** and Ni as **Parallagē Note**.

The [editable BYZX example](https://github.com/neanes/neanes/blob/master/examples/Custom%20Mode%20Key%20Demo.byzx) and its [PDF](https://github.com/neanes/neanes/blob/master/examples/Custom%20Mode%20Key%20Demo.pdf) show several custom settings.
