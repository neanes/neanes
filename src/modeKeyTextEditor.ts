import 'ckeditor5/ckeditor5.css';

import {
  Clipboard,
  DecoupledEditor,
  FontColorEditing,
  FontFamilyEditing,
  FontSizeEditing,
  Paragraph,
  RemoveFormatEditing,
  SelectAllEditing,
  Typing,
  UndoEditing,
} from 'ckeditor5';

import DisableWidgetTypeAround from './ckeditor-plugins/disablewidgettypearound/disablewidgettypearound';
import FontStyle from './ckeditor-plugins/fontstyle/fontstyle';
import ModeKeyText from './ckeditor-plugins/modekeytext/modekeytext';
import NeanesFakeSelectionEditing from './ckeditor-plugins/richtextselection/richtextselection';

/** The one-line editor for the text around an initial martyria's parts. */
export default class ModeKeyTextEditor extends DecoupledEditor {}

ModeKeyTextEditor.builtinPlugins = [
  Clipboard,
  DisableWidgetTypeAround,
  FontColorEditing,
  FontFamilyEditing,
  FontSizeEditing,
  FontStyle,
  ModeKeyText,
  NeanesFakeSelectionEditing,
  // Never in the line itself, but pasted blocks convert to it before they are
  // joined into one line.
  Paragraph,
  RemoveFormatEditing,
  SelectAllEditing,
  Typing,
  UndoEditing,
];

ModeKeyTextEditor.defaultConfig = {
  toolbar: { items: [] },
  menuBar: { isVisible: false },
  fontFamily: { supportAllValues: true },
  fontSize: { supportAllValues: true, options: ['default'] },
  root: { modelElement: '$inlineRoot' },
};
