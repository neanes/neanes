<template>
  <Dialog v-model:open="open">
    <DialogContent
      class="max-h-[calc(100dvh-2rem)] grid-rows-[auto_auto_minmax(0,1fr)_auto] sm:max-w-4xl"
      @open-auto-focus.prevent
    >
      <DialogHeader>
        <DialogTitle>{{
          $t(($) => $.dialog.initialMartyriaText.title, { ns: 'dialog' })
        }}</DialogTitle>
        <DialogDescription>{{
          $t(($) => $.dialog.initialMartyriaText.description, { ns: 'dialog' })
        }}</DialogDescription>
      </DialogHeader>
      <div ref="controls" class="flex flex-wrap items-center gap-1">
        <ParagraphStyleSelect
          trigger-class="w-52"
          :model-value="selectedStyleId ?? PARAGRAPH_STYLE_NONE_VALUE"
          :paragraph-styles="paragraphStyles"
          :disabled="!isCommandEnabled(MODE_KEY_TEXT_STYLE)"
          show-none-option
          :none-label="defaultStyleLabel"
          rich-text-portal
          @update:model-value="
            runCommand(MODE_KEY_TEXT_STYLE, {
              value: $event === PARAGRAPH_STYLE_NONE_VALUE ? undefined : $event,
            })
          "
          @update:open="onPopupToggled"
        />
        <FontCombobox
          class="w-48"
          :model-value="fontFamilyValue"
          :options="fontFamilyOptions"
          :selected-label-class="
            fontFamilyValue === RICH_TEXT_DEFAULT_FONT_FAMILY
              ? 'text-muted-foreground'
              : undefined
          "
          :disabled="!isCommandEnabled('fontFamily')"
          rich-text-portal
          @update:model-value="onFontFamilyChanged"
          @update:open="onPopupToggled"
        />
        <FontStyleSelect
          class="w-32"
          :model-value="fontStyleValue"
          :font-family="fontStyleFamilyValue"
          :options="fontStyleOptions"
          :disabled="fontStyleDisabled"
          rich-text-portal
          @update:model-value="onFontStyleChanged"
          @update:open="onPopupToggled"
        />
        <InputFontSize
          id="mode-key-text-dialog-font-size"
          class="w-36"
          :aria-label="
            $t(($) => $.toolbar.initialMartyria.size, { ns: 'toolbar' })
          "
          :model-value="fontSizeValue"
          :disabled="!isCommandEnabled('fontSize')"
          nullable
          :placeholder="fontSizePlaceholder"
          :default-value="resolvedActiveParagraphStyle.fontSize"
          @update:model-value="onFontSizeChanged"
          @focus-within="beginSelectionGuard(element)"
          @blur-within="endSelectionGuard(element, { refocus: false })"
        />
        <ToggleGroup
          type="multiple"
          variant="outline"
          :model-value="fontStyleValues"
          @update:model-value="onFontStyleValuesChanged"
        >
          <AppTooltip
            :tooltip="$t(($) => $.dialog.pageSetup.bold, { ns: 'dialog' })"
          >
            <ToggleGroupItem
              value="bold"
              :disabled="!isStyleToggleEnabled('bold')"
              @mousedown.prevent
            >
              <PhTextB />
            </ToggleGroupItem>
          </AppTooltip>
          <AppTooltip
            :tooltip="$t(($) => $.dialog.pageSetup.italic, { ns: 'dialog' })"
          >
            <ToggleGroupItem
              value="italic"
              :disabled="!isStyleToggleEnabled('italic')"
              @mousedown.prevent
            >
              <PhTextItalic />
            </ToggleGroupItem>
          </AppTooltip>
        </ToggleGroup>
        <ColorPicker
          :model-value="fontColorValue"
          :disabled="!isCommandEnabled('fontColor')"
          rich-text-portal
          @update:model-value="onFontColorChanged"
          @update:open="onPopupToggled"
        />
        <ParagraphStyleClearButton
          :disabled="!hasParagraphStyleOverrides"
          @clear="clearParagraphStyleFormatting"
        />
      </div>
      <div class="flex min-h-0 flex-col gap-2 overflow-y-auto">
        <!-- Shows the colors of the page, so it stays white in the dark theme. -->
        <div class="border bg-white">
          <div
            ref="line"
            class="mode-key-text-line"
            :style="lineStyle"
            @keydown.enter="onEnter"
          />
        </div>
        <p v-if="isTooWide" role="status" class="text-destructive">
          {{
            $t(($) => $.dialog.initialMartyriaText.tooWide, { ns: 'dialog' })
          }}
        </p>
      </div>
      <!-- Comes after the dialog, whose own mounting would hide it from
           assistive technology. -->
      <Teleport v-if="editor != null" to="body">
        <div ref="popups" />
      </Teleport>
      <DialogFooter class="sm:justify-between">
        <span class="inline-flex" @mousedown.prevent>
          <Button
            type="button"
            variant="outline"
            :disabled="!hasAddedText"
            @click="clearAllText"
          >
            {{
              $t(($) => $.dialog.initialMartyriaText.clearAllText, {
                ns: 'dialog',
              })
            }}
          </Button>
        </span>
        <div class="flex flex-col-reverse gap-2 sm:flex-row">
          <DialogClose as-child>
            <Button variant="outline" type="button">
              {{ $t(($) => $.dialog.common.cancel, { ns: 'dialog' }) }}
            </Button>
          </DialogClose>
          <Button type="button" @click="update">
            <PhCheck />
            {{ $t(($) => $.dialog.common.update, { ns: 'dialog' }) }}
          </Button>
        </div>
      </DialogFooter>
    </DialogContent>
  </Dialog>
</template>

<script setup lang="ts">
import { PhCheck, PhTextB, PhTextItalic } from '@phosphor-icons/vue';
import type { EditorConfig } from 'ckeditor5';
import { useTranslation } from 'i18next-vue';
import type { CSSProperties } from 'vue';
import {
  computed,
  nextTick,
  onBeforeUnmount,
  onMounted,
  reactive,
  ref,
  shallowRef,
  toRaw,
  useTemplateRef,
  watch,
} from 'vue';

import {
  clearModeKeyEditorText,
  getModeKeyEditorContent,
  MODE_KEY_TEXT_STYLE,
  setModeKeyEditorContent,
} from '@/ckeditor-plugins/modekeytext/modekeychips';
import type {
  ModeKeyTextChip,
  ModeKeyTextConfig,
} from '@/ckeditor-plugins/modekeytext/modekeytext';
import AppTooltip from '@/components/AppTooltip.vue';
import ColorPicker from '@/components/ColorPicker.vue';
import FontCombobox from '@/components/FontCombobox.vue';
import FontStyleSelect from '@/components/FontStyleSelect.vue';
import InputFontSize from '@/components/InputFontSize.vue';
import ParagraphStyleSelect from '@/components/ParagraphStyleSelect.vue';
import ParagraphStyleClearButton from '@/components/properties/ParagraphStyleClearButton.vue';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { useResolvedInitialMartyriaStyle } from '@/composables/useResolvedInitialMartyriaStyle';
import {
  registerEditor,
  unregisterEditor,
  useActiveEditorForOwner,
  useEditorCommandObservableState,
  useEditorCommandStates,
} from '@/composables/useRichTextEditorRegistry';
import { provideRichTextPortalRoot } from '@/composables/useRichTextPortalRoot';
import {
  attachFocusZone,
  beginSelectionGuard,
  endSelectionGuard,
} from '@/composables/useRichTextSelectionGuard';
import {
  PARAGRAPH_STYLE_NONE_VALUE,
  useRichTextStyleCommands,
} from '@/composables/useRichTextStyleCommands';
import ModeKeyTextEditor from '@/modeKeyTextEditor';
import type { ModeKeyElement } from '@/models/Element';
import { getInitialMartyriaLexicon } from '@/models/InitialMartyriaLexicon';
import {
  getInitialMartyriaContext,
  getInitialMartyriaFlowDirection,
  getModeKeyContentTemplate,
  resolveInitialMartyriaStyle,
  toInitialMartyriaAppearance,
} from '@/models/InitialMartyriaResolver';
import {
  getInitialMartyriaNoteAppearance,
  type InitialMartyriaAppearance,
  type InitialMartyriaStyle,
  type ResolvedInitialMartyriaRun,
} from '@/models/InitialMartyriaStyle';
import {
  type ModeKeyChipKind,
  type ModeKeyContentItem,
  modeKeyContentPrintsSame,
  normalizeModeKeyContent,
  orderModeKeyContent,
} from '@/models/ModeKeyContent';
import { isModeKeyTooWide } from '@/models/ModeKeyLineBox';
import type { PageSetup } from '@/models/PageSetup';
import {
  getParagraphStyleDisplayName,
  type ParagraphStyle,
  resolveParagraphStyle,
} from '@/models/ParagraphStyle';
import { fontService } from '@/services/FontService';
import type { HistoryState } from '@/services/history/CommandService';
import {
  getInitialMartyriaGlyphFontSize,
  getInitialMartyriaNeumeBaselineCorrection,
  glyphText,
} from '@/services/InitialMartyriaPitchMeasurementService';
import { LayoutService } from '@/services/LayoutService';
import { toCssText } from '@/utils/cssText';
import { deepEquals } from '@/utils/deepEquals';
import { RICH_TEXT_DEFAULT_FONT_FAMILY } from '@/utils/fontConstants';
import { getTextShapingCss } from '@/utils/initialMartyriaTextCss';

/**
 * Edits the line of a standalone mode key, where text can be added around its
 * generated parts. Nothing reaches the score before Update.
 */
const props = defineProps<{
  element: ModeKeyElement;
  fonts: string[];
  pageSetup: PageSetup;
  paragraphStyles: ParagraphStyle[];
  initialMartyriaStyles: InitialMartyriaStyle[];
  defaultInitialMartyriaStyleId: string;
}>();

const emit = defineEmits<{
  update: [content: ModeKeyContentItem[] | null];
  'update:history': [state: HistoryState];
}>();
const open = defineModel<boolean>('open', { required: true });

const { t, i18next } = useTranslation();
const controls = useTemplateRef<HTMLElement>('controls');
const popups = useTemplateRef<HTMLElement>('popups');
const line = useTemplateRef<HTMLElement>('line');
const editor = shallowRef<ModeKeyTextEditor | null>(null);
const historyStates = useEditorCommandStates(editor, ['undo', 'redo']);
watch(
  () => ({
    canUndo: historyStates.undo.isEnabled,
    canRedo: historyStates.redo.isEnabled,
  }),
  (state) => emit('update:history', state),
  { immediate: true },
);
const hasAddedText = ref(false);
const isTooWide = ref(false);
let loadedContent: ModeKeyContentItem[] = [];

const { resolvedStyle, primaryAppearance } = useResolvedInitialMartyriaStyle({
  element: () => props.element,
  paragraphStyles: () => props.paragraphStyles,
  initialMartyriaStyles: () => props.initialMartyriaStyles,
  defaultInitialMartyriaStyleId: () => props.defaultInitialMartyriaStyleId,
});
const structure = computed(() => resolvedStyle.value.style.structure);
const template = computed(() =>
  getModeKeyContentTemplate(
    structure.value,
    getInitialMartyriaContext(props.element).mode,
  ),
);

const styleState = useEditorCommandObservableState(
  useActiveEditorForOwner(() => props.element),
  MODE_KEY_TEXT_STYLE,
  [],
);
const selectedStyleId = computed(() => {
  const id = styleState.value;
  return typeof id === 'string' && hasParagraphStyle(id) ? id : null;
});

function hasParagraphStyle(id: string) {
  return props.paragraphStyles.some((style) => style.id === id);
}

const primaryStyleId = computed(
  () => resolvedStyle.value.primaryParagraphStyleId,
);
const defaultStyleLabel = computed(() => {
  const label = t(($) => $.toolbar.richTextBox.default, { ns: 'toolbar' });
  const style = props.paragraphStyles.find(
    ({ id }) => id === primaryStyleId.value,
  );
  return style == null
    ? label
    : `${label} (${getParagraphStyleDisplayName(style, t)})`;
});

const {
  fontFamilyValue,
  fontFamilyOptions,
  resolvedActiveParagraphStyle,
  fontStyleValue,
  fontStyleFamilyValue,
  fontStyleOptions,
  fontStyleDisabled,
  fontSizeValue,
  fontSizePlaceholder,
  fontColorValue,
  hasParagraphStyleOverrides,
  fontStyleValues,
  isCommandEnabled,
  isStyleToggleEnabled,
  runCommand,
  onFontFamilyChanged,
  onFontStyleChanged,
  onFontSizeChanged,
  onFontColorChanged,
  onFontStyleValuesChanged,
  clearParagraphStyleFormatting,
} = useRichTextStyleCommands(
  reactive({
    element: computed(() => props.element),
    fonts: computed(() => props.fonts),
    paragraphStyles: computed(() => props.paragraphStyles),
    fallbackParagraphStyle: computed(() =>
      selectedStyleId.value == null
        ? resolveParagraphStyle(
            props.paragraphStyles,
            primaryStyleId.value,
            props.element.getParagraphStyleOverrides(),
          )
        : resolveParagraphStyle(props.paragraphStyles, selectedStyleId.value),
    ),
  }),
  [MODE_KEY_TEXT_STYLE],
);

provideRichTextPortalRoot(popups);
attachFocusZone(() => props.element, controls);
attachFocusZone(() => props.element, popups);

function onPopupToggled(isOpen: boolean) {
  if (isOpen) {
    beginSelectionGuard(props.element);
  } else {
    endSelectionGuard(props.element, { refocus: true });
  }
}

function getAppearanceCss(appearance: InitialMartyriaAppearance) {
  return {
    ...getTextShapingCss(appearance),
    color: appearance.color,
    fontSize: `${appearance.fontSize}px`,
  } as CSSProperties;
}

const lineStyle = computed(() => getAppearanceCss(primaryAppearance.value));

function getRunText(run: ResolvedInitialMartyriaRun) {
  switch (run.kind) {
    case 'gap':
      return ' ';
    case 'glyph':
      return run.glyphs
        .map((neume) => glyphText(neume, run.appearance.fontFamily))
        .join('');
    case 'text':
      return run.content.layout === 'inline'
        ? run.content.text
        : run.content.topCharacter + run.content.bottomCharacter;
    case 'startingPitch':
      return [run.cluster.primary, run.cluster.secondary]
        .filter((note) => note != null)
        .map(({ note }) =>
          run.noteText == null
            ? glyphText(note, run.appearance.fontFamily)
            : run.noteText.names[note],
        )
        .join(' ');
  }
}

function getRunAppearance(run: ResolvedInitialMartyriaRun) {
  if (run.kind === 'gap') {
    return primaryAppearance.value;
  }
  return run.kind === 'startingPitch'
    ? getInitialMartyriaNoteAppearance(run)
    : run.appearance;
}

/** What a chip shows: the generated words, signs or notes without marks. */
function getChipRuns(kind: ModeKeyChipKind) {
  const neumeFontFamily = props.pageSetup.neumeDefaultFontFamily;
  const glyphFontSize = getInitialMartyriaGlyphFontSize(
    resolvedStyle.value,
    neumeFontFamily,
  );
  const { runs } = resolveInitialMartyriaStyle({
    context: getInitialMartyriaContext(props.element),
    resolvedStyle: resolvedStyle.value,
    pageSetup: props.pageSetup,
    glyphFontSize,
    content: [{ kind }],
  });
  // Lowers the glyphs of the music font to the baseline of the text.
  const glyphOffset = getInitialMartyriaNeumeBaselineCorrection({
    initialMartyriaBaseline:
      fontService.getMetrics(neumeFontFamily).initialMartyriaBaseline,
    glyphFontSize,
  });
  return runs.map((run) => {
    const isWord =
      run.kind === 'gap' ||
      run.kind === 'text' ||
      (run.kind === 'startingPitch' && run.noteText != null);
    return {
      text: getRunText(run),
      isWord,
      css: {
        ...getAppearanceCss(getRunAppearance(run)),
        position: 'relative',
        top: isWord ? '0' : `${glyphOffset}px`,
      } satisfies CSSProperties,
    };
  });
}

function createEditorChip(kind: ModeKeyChipKind): ModeKeyTextChip {
  const runs = getChipRuns(kind);
  return {
    kind,
    label: t(($) => $.toolbar.initialMartyria[kind], { ns: 'toolbar' }),
    text: runs
      .filter((run) => run.isWord)
      .map((run) => run.text)
      .join('')
      .trim(),
    render: (host) => {
      host.replaceChildren(
        ...runs.map((run) => {
          const span = document.createElement('span');
          Object.assign(span.style, run.css);
          span.textContent = run.text;
          return span;
        }),
      );
    },
  };
}

function getParagraphStyleCssText(id: string) {
  if (!hasParagraphStyle(id)) {
    return null;
  }
  const style = resolveParagraphStyle(props.paragraphStyles, id);
  return toCssText({
    ...getAppearanceCss(toInitialMartyriaAppearance(style)),
    textDecoration: style.textDecoration ?? undefined,
  });
}

function readContent(current: ModeKeyTextEditor) {
  // The editor keeps every part, so its content is always valid.
  return normalizeModeKeyContent(
    getModeKeyEditorContent(current.model, template.value.order),
  )!;
}

function onContentChanged() {
  const content = readContent(editor.value!);
  const { generated, printed } = template.value;
  hasAddedText.value = !modeKeyContentPrintsSame(content, generated, printed);
  const copy = toRaw(props.element).clone();
  // A clone leaves out the tempo and the ambitus notes, which take up room too.
  const {
    tempo,
    tempoAlignRight,
    ambitusLowNote,
    ambitusLowRootSign,
    ambitusHighNote,
    ambitusHighRootSign,
  } = props.element;
  Object.assign(copy, {
    content,
    tempo,
    tempoAlignRight,
    ambitusLowNote,
    ambitusLowRootSign,
    ambitusHighNote,
    ambitusHighRootSign,
  });
  isTooWide.value = isModeKeyTooWide(
    LayoutService.layoutModeKey(copy, props.pageSetup, resolvedStyle.value),
    copy.alignment,
    props.pageSetup.innerPageWidth,
  );
}

function clearAllText() {
  clearModeKeyEditorText(editor.value!.model, template.value.generated);
  editor.value!.editing.view.focus();
}

function onEnter(event: KeyboardEvent) {
  // Enter also picks a word in an input method.
  if (!event.isComposing) {
    update();
  }
}

function update() {
  if (editor.value == null) {
    return;
  }
  const content = readContent(editor.value);
  if (!deepEquals(content, loadedContent)) {
    emit('update', hasAddedText.value ? content : null);
  }
  open.value = false;
}

let isClosed = false;

onMounted(async () => {
  // The dialog shows its content one step after it is mounted itself.
  await nextTick();
  const host = document.createElement('div');
  line.value!.replaceChildren(host);
  const config: EditorConfig & { modeKeyText: ModeKeyTextConfig } = {
    licenseKey: 'GPL',
    language: {
      ui: i18next.language,
      content:
        getInitialMartyriaFlowDirection(structure.value, props.pageSetup) ===
        'rtl'
          ? 'ar'
          : 'en',
    },
    root: {
      label: t(($) => $.dialog.initialMartyriaText.title, { ns: 'dialog' }),
    },
    modeKeyText: {
      chips: template.value.printed.map(createEditorChip),
      textDirection: getInitialMartyriaLexicon(structure.value).direction,
      getParagraphStyleCss: getParagraphStyleCssText,
    },
  };
  const created = await ModeKeyTextEditor.create(host, config);
  if (isClosed) {
    await created.destroy();
    return;
  }
  editor.value = created;
  registerEditor(created, props.element);
  const { generated, order, printed } = template.value;
  setModeKeyEditorContent(
    created.model,
    orderModeKeyContent(props.element.content ?? generated, order),
    printed,
  );
  loadedContent = readContent(created);
  onContentChanged();
  created.model.document.on('change:data', onContentChanged);
  created.model.change((writer) => {
    writer.setSelection(created.model.document.getRoot()!, 'end');
  });
  created.editing.view.focus();
});

onBeforeUnmount(() => {
  isClosed = true;
  if (editor.value != null) {
    unregisterEditor(editor.value);
    void editor.value.destroy();
  }
});
</script>

<style scoped>
.mode-key-text-line :deep(.ck-editor__editable) {
  min-height: 4rem;
  border-radius: 0;
  color: inherit;
  font-family: inherit;
  font-size: inherit;
  padding: 1rem;
  line-height: 1.5;
  text-align: center;
  white-space: pre-wrap;
}

/* CKEditor sets its first and last child apart, which are parts of a line
   here. The highlight kept while a popup is open would change the height. */
.mode-key-text-line :deep(.ck-editor__editable.ck-editor__editable > *) {
  margin-block: 0;
}
</style>
