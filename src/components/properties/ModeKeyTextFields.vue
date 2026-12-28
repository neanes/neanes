<template>
  <div ref="fields" class="contents">
    <Field>
      <!-- Shows the colors of the page, so it stays white in the dark theme. -->
      <div class="rounded-md border bg-white">
        <div ref="line" class="mode-key-text-line" :style="lineStyle" />
      </div>
      <FieldDescription>{{
        $t(($) => $.toolbar.initialMartyria.textHelp, { ns: 'toolbar' })
      }}</FieldDescription>
      <FieldDescription v-if="isTooWide" role="status" class="text-destructive">
        {{
          $t(($) => $.toolbar.initialMartyria.textTooWide, { ns: 'toolbar' })
        }}
      </FieldDescription>
      <span class="inline-flex" @mousedown.prevent>
        <Button
          type="button"
          variant="outline"
          size="sm"
          :disabled="element.content == null && !isEdited"
          @click="clearAllText"
        >
          {{
            $t(($) => $.toolbar.initialMartyria.clearAllText, {
              ns: 'toolbar',
            })
          }}
        </Button>
      </span>
    </Field>

    <Field>
      <div class="flex min-h-6 items-center justify-between gap-2">
        <FieldLabel for="properties-mode-key-text-paragraph-style">{{
          $t(($) => $.toolbar.common.paragraphStyle, { ns: 'toolbar' })
        }}</FieldLabel>
        <ParagraphStyleClearButton
          :disabled="!hasParagraphStyleOverrides"
          @clear="clearParagraphStyleFormatting"
        />
      </div>
      <ParagraphStyleSelect
        id="properties-mode-key-text-paragraph-style"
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
    </Field>

    <Field>
      <div class="flex min-h-6 items-center justify-between gap-2">
        <FieldLabel for="properties-mode-key-text-font">{{
          $t(($) => $.dialog.pageSetup.font, { ns: 'dialog' })
        }}</FieldLabel>
        <ParagraphStyleClearButton
          :disabled="
            !isCommandEnabled('fontFamily') ||
            fontFamilyValue === RICH_TEXT_DEFAULT_FONT_FAMILY
          "
          @clear="onFontFamilyChanged(RICH_TEXT_DEFAULT_FONT_FAMILY)"
        />
      </div>
      <FontCombobox
        id="properties-mode-key-text-font"
        class="w-full max-w-full"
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
    </Field>

    <Field>
      <div class="flex min-h-6 items-center justify-between gap-2">
        <FieldLabel for="properties-mode-key-text-font-style">{{
          $t(($) => $.dialog.pageSetup.style, { ns: 'dialog' })
        }}</FieldLabel>
        <ParagraphStyleClearButton
          :disabled="
            !isCommandEnabled('fontStyle') || !fontStyleHasExplicitValue
          "
          @clear="clearFontStyleOverride"
        />
      </div>
      <div class="flex items-center gap-1">
        <FontStyleSelect
          id="properties-mode-key-text-font-style"
          class="min-w-0 flex-1"
          :model-value="fontStyleValue"
          :font-family="fontStyleFamilyValue"
          :options="fontStyleOptions"
          :disabled="fontStyleDisabled"
          rich-text-portal
          @update:model-value="onFontStyleChanged"
          @update:open="onPopupToggled"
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
      </div>
    </Field>

    <Field orientation="horizontal">
      <FieldLabel for="properties-mode-key-text-font-size">{{
        $t(($) => $.toolbar.initialMartyria.size, { ns: 'toolbar' })
      }}</FieldLabel>
      <div class="flex shrink-0 items-center gap-1">
        <InputFontSize
          id="properties-mode-key-text-font-size"
          class="w-36"
          :model-value="fontSizeValue"
          :disabled="!isCommandEnabled('fontSize')"
          nullable
          :placeholder="fontSizePlaceholder"
          :default-value="resolvedActiveParagraphStyle.fontSize"
          @update:model-value="onFontSizeChanged"
          @focus-within="beginSelectionGuard(element)"
          @blur-within="endSelectionGuard(element, { refocus: false })"
        />
        <ParagraphStyleClearButton
          :disabled="!isCommandEnabled('fontSize') || fontSizeValue == null"
          @clear="onFontSizeChanged(null)"
        />
      </div>
    </Field>

    <Field orientation="horizontal">
      <FieldLabel for="properties-mode-key-text-color">{{
        $t(($) => $.dialog.pageSetup.color, { ns: 'dialog' })
      }}</FieldLabel>
      <div class="flex shrink-0 items-center gap-1">
        <ColorPicker
          id="properties-mode-key-text-color"
          :model-value="fontColorValue"
          :disabled="!isCommandEnabled('fontColor')"
          rich-text-portal
          @update:model-value="onFontColorChanged"
          @update:open="onPopupToggled"
        />
        <ParagraphStyleClearButton
          :disabled="
            !isCommandEnabled('fontColor') || !fontColorHasExplicitValue
          "
          @clear="onFontColorChanged(null)"
        />
      </div>
    </Field>
  </div>
</template>

<script setup lang="ts">
import { PhTextB, PhTextItalic } from '@phosphor-icons/vue';
import type { EditorConfig, UndoCommand } from 'ckeditor5';
import { useTranslation } from 'i18next-vue';
import type { CSSProperties } from 'vue';
import {
  computed,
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
import { Field, FieldDescription, FieldLabel } from '@/components/ui/field';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { useModeKeyTextCommit } from '@/composables/useModeKeyTextCommits';
import { useResolvedInitialMartyriaStyle } from '@/composables/useResolvedInitialMartyriaStyle';
import {
  registerEditor,
  unregisterEditor,
  useActiveEditorForOwner,
  useEditorCommandObservableState,
} from '@/composables/useRichTextEditorRegistry';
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
  getModeKeyContentTemplate,
  resolveInitialMartyriaStyle,
  toInitialMartyriaAppearance,
} from '@/models/InitialMartyriaResolver';
import type {
  InitialMartyriaAppearance,
  InitialMartyriaStyle,
  ResolvedInitialMartyriaRun,
} from '@/models/InitialMartyriaStyle';
import {
  type ModeKeyChipKind,
  type ModeKeyContentItem,
  modeKeyContentPrintsSame,
  normalizeModeKeyContent,
  orderModeKeyContent,
} from '@/models/ModeKeyContent';
import type { PageSetup } from '@/models/PageSetup';
import {
  getParagraphStyleDisplayName,
  type ParagraphStyle,
  resolveParagraphStyle,
} from '@/models/ParagraphStyle';
import { fontService } from '@/services/FontService';
import {
  getInitialMartyriaGlyphFontSize,
  getInitialMartyriaNeumeBaselineCorrection,
  glyphText,
} from '@/services/InitialMartyriaPitchMeasurementService';
import { LayoutService } from '@/services/LayoutService';
import { deepEquals } from '@/utils/deepEquals';
import { RICH_TEXT_DEFAULT_FONT_FAMILY } from '@/utils/fontConstants';
import { getTextShapingCss } from '@/utils/initialMartyriaTextCss';

/**
 * The line of a standalone mode key, where text can be added around its
 * generated parts, and the look of the selected text. The text goes into the
 * score when the focus leaves these fields, as one step to undo.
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
  /** Names the element: the pane may already show another one by then. */
  update: [element: ModeKeyElement, content: ModeKeyContentItem[] | null];
}>();

const { t, i18next } = useTranslation();
const fields = useTemplateRef<HTMLElement>('fields');
const line = useTemplateRef<HTMLElement>('line');
const editor = shallowRef<ModeKeyTextEditor | null>(null);
const isEdited = ref(false);
const isTooWide = ref(false);
let loadedContent: ModeKeyContentItem[] = [];
let loadedOrder: ModeKeyChipKind[] = [];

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

const primaryStyleId = computed(() => {
  const { style } = resolvedStyle.value;
  return getInitialMartyriaLexicon(style.structure).usesGreekScript
    ? style.greekParagraphStyleId
    : style.paragraphStyleId;
});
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
  fontColorHasExplicitValue,
  fontStyleHasExplicitValue,
  hasParagraphStyleOverrides,
  fontStyleValues,
  isCommandEnabled,
  isStyleToggleEnabled,
  runCommand,
  onFontFamilyChanged,
  onFontStyleChanged,
  onFontSizeChanged,
  onFontColorChanged,
  clearFontStyleOverride,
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

attachFocusZone(() => props.element, fields);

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
  return run.kind === 'startingPitch' && run.noteText != null
    ? run.noteText.appearance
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

const chipLabels = computed<Record<ModeKeyChipKind, string>>(() => ({
  modeName: t(($) => $.toolbar.initialMartyria.modeName, { ns: 'toolbar' }),
  modeSign: t(($) => $.toolbar.initialMartyria.modeSign, { ns: 'toolbar' }),
  startingNote: t(($) => $.toolbar.initialMartyria.startingNote, {
    ns: 'toolbar',
  }),
}));

const chips = computed(() =>
  template.value.printed.map((kind) => ({ kind, runs: getChipRuns(kind) })),
);

function toEditorChip({
  kind,
  runs,
}: (typeof chips.value)[number]): ModeKeyTextChip {
  return {
    kind,
    label: chipLabels.value[kind],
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

function getParagraphStyleCss(id: string) {
  if (!hasParagraphStyle(id)) {
    return null;
  }
  const style = resolveParagraphStyle(props.paragraphStyles, id);
  const css = document.createElement('span').style;
  Object.assign(css, getAppearanceCss(toInitialMartyriaAppearance(style)), {
    textDecoration: style.textDecoration ?? '',
  });
  return css.cssText;
}

const direction = computed(
  () => getInitialMartyriaLexicon(structure.value).direction,
);

function readContent(current: ModeKeyTextEditor) {
  // The editor keeps every part, so its content is always valid.
  return normalizeModeKeyContent(
    getModeKeyEditorContent(current.model, loadedOrder),
  )!;
}

function loadContent(content: ModeKeyContentItem[] | null) {
  const current = editor.value!;
  loadedOrder = template.value.order;
  setModeKeyEditorContent(
    current.model,
    orderModeKeyContent(
      content ?? template.value.generated,
      template.value.order,
    ),
    template.value.printed,
  );
  // The steps so far belong to the content that was just replaced.
  for (const name of ['undo', 'redo']) {
    (current.commands.get(name) as UndoCommand).clearStack();
  }
  loadedContent = readContent(current);
  onContentChanged();
}

function onContentChanged() {
  const content = readContent(editor.value!);
  isEdited.value = !deepEquals(content, loadedContent);
  const copy = toRaw(props.element).clone();
  copy.content = content;
  isTooWide.value =
    LayoutService.layoutModeKey(copy, props.pageSetup, resolvedStyle.value)
      .width > props.pageSetup.innerPageWidth;
}

function commit() {
  if (editor.value == null) {
    return;
  }
  const content = readContent(editor.value);
  if (deepEquals(content, loadedContent)) {
    return;
  }
  loadedContent = content;
  isEdited.value = false;
  const { generated, printed } = template.value;
  emit(
    'update',
    props.element,
    modeKeyContentPrintsSame(content, generated, printed) ? null : content,
  );
}

function clearAllText() {
  loadContent(null);
  if (props.element.content != null) {
    emit('update', props.element, null);
  }
}

let creation = 0;

async function createEditor() {
  destroyEditor();
  const id = ++creation;
  const host = document.createElement('div');
  line.value!.replaceChildren(host);
  const config: EditorConfig & { modeKeyText: ModeKeyTextConfig } = {
    licenseKey: 'GPL',
    language: {
      ui: i18next.language,
      content: direction.value === 'rtl' ? 'ar' : 'en',
    },
    root: {
      label: t(($) => $.toolbar.initialMartyria.text, { ns: 'toolbar' }),
    },
    modeKeyText: {
      chips: chips.value.map(toEditorChip),
      getParagraphStyleCss,
    },
  };
  const created = await ModeKeyTextEditor.create(host, config);
  if (id !== creation) {
    await created.destroy();
    return;
  }
  editor.value = created;
  registerEditor(created, props.element);
  loadContent(props.element.content);
  created.model.document.on('change:data', onContentChanged);
  created.ui.focusTracker.on('change:isFocused', (_event, _name, isFocused) => {
    if (!isFocused) {
      commit();
    }
  });
}

function destroyEditor() {
  // An editor that is still being created destroys itself.
  creation++;
  const current = editor.value;
  if (current == null) {
    return;
  }
  commit();
  editor.value = null;
  unregisterEditor(current);
  void current.destroy();
}

onMounted(createEditor);
onBeforeUnmount(destroyEditor);
useModeKeyTextCommit(commit);

// The editor draws the chips and the styles once, so a change starts it over.
watch(
  () => ({
    chips: chips.value,
    generated: template.value.generated,
    direction: direction.value,
    styles: props.paragraphStyles.map((style) =>
      getParagraphStyleCss(style.id),
    ),
  }),
  (next, previous) => {
    if (!deepEquals(next, previous)) {
      void createEditor();
    }
  },
  { flush: 'post' },
);

watch(
  () => props.element.content,
  (content) => {
    if (editor.value == null) {
      return;
    }
    const next = normalizeModeKeyContent(
      orderModeKeyContent(
        content ?? template.value.generated,
        template.value.order,
      ),
    );
    if (!deepEquals(next, loadedContent)) {
      loadContent(content);
    }
  },
);
</script>

<style scoped>
.mode-key-text-line :deep(.ck-editor__editable) {
  min-height: 2.5rem;
  color: inherit;
  font-family: inherit;
  font-size: inherit;
  padding-block: 0.25rem;
  line-height: 1.5;
  white-space: pre-wrap;
}
</style>
