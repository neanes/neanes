// The spans and their data are written exactly as the editor saves them, down
// to the order of the settings. Otherwise the editor rewrites the text during
// the run, which adds an undo step.
const widget = (name, data, content = '') =>
  `<span class="neanes-ck-${name}" data-neanes-${name}="${encodeURIComponent(
    JSON.stringify(data),
  )}">${content}</span>`;

const martyria = widget('music-sign', {
  version: 1,
  sign: { auto: true, kind: 'martyria' },
});
const modeKey = widget(
  'mode-key',
  {
    version: 1,
    attributes: {
      mode: 1,
      scale: 'Diatonic',
      scaleNote: 'Ga',
      martyria: 'ModeSign.Alpha',
      bpm: 120,
      ignoreAttractions: false,
      permanentEnharmonicZo: false,
    },
  },
  '&nbsp;',
);

const headingBox = () => ({
  elementType: 'RichTextBox',
  height: 40,
  content: `<p>End&nbsp;${martyria} Verse&nbsp;${modeKey}&nbsp;${martyria}</p>`,
});

// Adds two headings with an automatic martyria on each side of an initial
// martyria. The first martyria shows the note the music before the box reached,
// so an earlier edit has to update a box that starts a new mode.
export function richTextSignsScore(score) {
  const { elements } = score.staff;
  const { length } = elements;
  elements.splice(Math.floor((length * 3) / 4), 0, headingBox());
  elements.splice(Math.floor(length / 4), 0, headingBox());
  return score;
}
