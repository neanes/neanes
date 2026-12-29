<template>
  <div
    ref="container"
    class="rich-text-box-container"
    :class="{ selected: selected }"
    :style="containerStyle"
    @click="$emit('select-single')"
  >
    <span class="handle"></span>
    <div
      v-if="element.multipanel || measurementEditors"
      :class="
        element.multipanel
          ? ['rich-text-box-multipanel-container', emptyPanels]
          : {
              'rich-text-measurement-single': true,
              'rich-text-measurement-scrollable':
                element.scrollable && !footnoteBody,
            }
      "
      :style="
        element.multipanel ? multipanelContainerStyle : singleMeasurementStyle
      "
    >
      <template v-if="staticRendering">
        <!-- eslint-disable vue/no-v-html -- Captured from a measurement editor. -->
        <div
          v-for="side in multipanelSides"
          :key="side"
          v-bind="staticRendering.panels[side]!.attributes"
          :class="['rich-text-editor', 'multipanel', side]"
          v-html="staticRendering.panels[side]!.html"
        />
        <!-- eslint-enable vue/no-v-html -->
      </template>
      <template v-else>
        <RichTextEditor
          v-if="element.multipanel || measurementEditors?.multipanel"
          :key="`left-${editorLanguage}-${configuredContentLanguage}-${paragraphStyleDefinitionKey}`"
          ref="editorLeft"
          class="rich-text-editor multipanel left"
          :owner="element"
          :footnote-markers="footnoteMarkers"
          :footnotes-editable="editMode && !recalc"
          :model-value="measurementEditors ? '' : contentLeft"
          :measurement-only="measurementEditors !== undefined"
          content-key="contentLeft"
          :config="editorConfig"
          @blur="onBlur"
          @ready="onEditorReadyMultipanelSide"
          @select-neume="emit('select-neume')"
          @edit-mode-key="onEditModeKey"
          @mode-key-change="update"
        />
        <RichTextEditor
          :key="`center-${editorLanguage}-${configuredContentLanguage}-${paragraphStyleDefinitionKey}`"
          ref="editorCenter"
          class="rich-text-editor multipanel center"
          :owner="element"
          :footnote-markers="footnoteMarkers"
          :footnotes-editable="editMode && !recalc"
          :model-value="measurementEditors ? '' : contentCenter"
          :measurement-only="measurementEditors !== undefined"
          content-key="contentCenter"
          :config="editorConfig"
          @blur="onBlur"
          @ready="onEditorReady"
          @select-neume="emit('select-neume')"
          @edit-mode-key="onEditModeKey"
          @mode-key-change="update"
        />
        <RichTextEditor
          v-if="element.multipanel || measurementEditors?.multipanel"
          :key="`right-${editorLanguage}-${configuredContentLanguage}-${paragraphStyleDefinitionKey}`"
          ref="editorRight"
          class="rich-text-editor multipanel right"
          :owner="element"
          :footnote-markers="footnoteMarkers"
          :footnotes-editable="editMode && !recalc"
          :model-value="measurementEditors ? '' : contentRight"
          :measurement-only="measurementEditors !== undefined"
          content-key="contentRight"
          :config="editorConfig"
          @blur="onBlur"
          @ready="onEditorReadyMultipanelSide"
          @select-neume="emit('select-neume')"
          @edit-mode-key="onEditModeKey"
          @mode-key-change="update"
        />
      </template>
    </div>
    <div v-else-if="element.inline" class="inline-container">
      <div class="inline-top-container" :style="textBoxTopContainerStyle">
        <div
          class="inline-top-inner-container"
          :style="textBoxTopInnerContainerStyle"
        >
          <RichTextEditor
            :key="`inline-top-${editorLanguage}-${contentLanguage}-${paragraphStyleDefinitionKey}`"
            ref="editor"
            class="rich-text-editor inline-top"
            :style="inlineTextBoxStyle"
            :class="{ 'center-outside-box': inlineCenterOutsideBox }"
            :owner="element"
            :footnote-markers="footnoteMarkers"
            :footnotes-editable="editMode && !recalc"
            :model-value="content"
            content-key="content"
            :config="editorConfig"
            @blur="onBlur"
            @ready="onEditorReadyInline"
            @select-neume="emit('select-neume')"
            @edit-mode-key="onEditModeKey"
            @mode-key-change="update"
          />
        </div>
      </div>
      <div class="inline-bottom-container" :style="textBoxBottomContainerStyle">
        <RichTextEditor
          :key="`inline-bottom-${editorLanguage}-${contentLanguage}-${paragraphStyleDefinitionKey}`"
          ref="editorBottom"
          class="rich-text-editor inline-bottom"
          :style="inlineTextBoxStyle"
          :class="{ 'center-outside-box': inlineCenterOutsideBox }"
          :owner="element"
          :footnote-markers="footnoteMarkers"
          :footnotes-editable="editMode && !recalc"
          :model-value="contentBottom"
          content-key="contentBottom"
          :config="editorConfig"
          @blur="onBlur"
          @ready="onEditorReadyInlineBottom"
          @select-neume="emit('select-neume')"
          @edit-mode-key="onEditModeKey"
          @mode-key-change="update"
        />
      </div>
    </div>
    <!-- eslint-disable vue/no-v-html -- Captured from a measurement editor. -->
    <div
      v-else-if="staticRendering"
      v-bind="staticRendering.panels.center.attributes"
      class="rich-text-editor single"
      :class="{ scrollable: element.scrollable && !footnoteBody }"
      :style="textBoxStyle"
      v-html="staticRendering.panels.center.html"
    />
    <!-- eslint-enable vue/no-v-html -->
    <RichTextEditor
      v-else-if="element.scrollable && !footnoteBody"
      :key="`scrollable-${editorLanguage}-${contentLanguage}-${paragraphStyleDefinitionKey}`"
      ref="editor"
      class="rich-text-editor single scrollable"
      :owner="element"
      :footnote-markers="footnoteMarkers"
      :footnotes-editable="editMode && !recalc"
      :model-value="content"
      content-key="content"
      :config="editorConfig"
      :style="textBoxStyle"
      @blur="onBlur"
      @ready="onEditorReady"
      @select-neume="emit('select-neume')"
      @edit-mode-key="onEditModeKey"
      @mode-key-change="update"
    />
    <RichTextEditor
      v-else
      :key="`single-${editorLanguage}-${contentLanguage}-${paragraphStyleDefinitionKey}`"
      ref="editor"
      class="rich-text-editor single"
      :owner="element"
      :footnote-markers="footnoteMarkers"
      :footnotes-editable="editMode && !recalc"
      :model-value="content"
      content-key="content"
      :config="editorConfig"
      :style="textBoxStyle"
      @blur="onBlur"
      @ready="onEditorReady"
      @select-neume="emit('select-neume')"
      @edit-mode-key="onEditModeKey"
      @mode-key-change="update"
    />
  </div>
</template>

<script setup lang="ts">
import {
  type Editor,
  type EditorConfig,
  type FontSizeOption,
  type LanguageDirection,
} from 'ckeditor5';
import { useTranslation } from 'i18next-vue';
import { debounce, throttle } from 'throttle-debounce';
import type { PropType, StyleValue } from 'vue';
import {
  computed,
  inject,
  nextTick,
  onBeforeUnmount,
  ref,
  useTemplateRef,
  watch,
} from 'vue';
import type { ComponentExposed } from 'vue-component-type-helpers';

import { Footnotes } from '@/ckeditor-plugins/footnotes/footnotes';
import InsertModeKey from '@/ckeditor-plugins/insertmodekey/insertmodekey';
import InsertModeKeyEditing from '@/ckeditor-plugins/insertmodekey/insertmodekeyediting';
import RichTextEditor from '@/components/RichTextEditor.vue';
import { useResizeObserver } from '@/composables/useResizeObserver';
import { useRichTextParagraphStyleDefinitions } from '@/composables/useRichTextParagraphStyleDefinitions';
import type InlineEditor from '@/customEditor';
import type {
  ModeKeyElement,
  RichTextBoxElement,
  RichTextFootnoteMarker,
} from '@/models/Element';
import { TextBoxAlignment } from '@/models/Element';
import type { InitialMartyriaStyle } from '@/models/InitialMartyriaStyle';
import type { PageSetup } from '@/models/PageSetup';
import {
  getTextBoxParagraphStyleFallbackId,
  type ParagraphStyle,
  resolveParagraphStyle,
} from '@/models/ParagraphStyle';
import { loadUnsizedImages } from '@/services/rendering/imageLoading';
import {
  staticRichTextKey,
  type StaticRichTextPanel,
  type StaticRichTextPanelName,
  type StaticRichTextRendering,
} from '@/services/rendering/staticRichText';
import {
  richTextBoxHeightCap,
  tokenizedTextBoxContent,
} from '@/services/rendering/textBoxMeasurement';
import {
  getFontFamilyWithFallback,
  getLegacyNeumeFontFamily,
} from '@/utils/getFontFamilyWithFallback';
import type { TokenMetadata, TokenScope } from '@/utils/replaceTokens';
import { replaceTokens } from '@/utils/replaceTokens';
import {
  applyRichTextLanguageToEditor,
  getInitialRichTextBoxLanguage,
  getRichTextLanguage,
  getRichTextLanguageCode,
  getRichTextLanguageDirection,
  hasMeaningfulRichTextEditorContent,
  inferRichTextEditorDirection,
  inferRichTextEditorLanguage,
  inferSharedRichTextEditorLanguage,
  RICH_TEXT_LANGUAGE_OPTIONS,
} from '@/utils/richTextLanguage';
import { Unit } from '@/utils/Unit';
import { withZoom } from '@/utils/withZoom';

const emit = defineEmits([
  'update',
  'update:height',
  'select-single',
  'select-neume',
  'edit-mode-key',
]);
const { t } = useTranslation();
const props = defineProps({
  layoutGeometry: {
    type: Object as PropType<
      Pick<RichTextBoxElement, 'width' | 'y' | 'height'>
    >,
    default: undefined,
  },
  // A moved line keeps its wrapper, and layout writes y on the raw element,
  // so the page passes y to refresh the scrollable height cap.
  layoutY: {
    type: Number,
    default: undefined,
  },
  footnoteBody: {
    type: Boolean,
    default: false,
  },
  footnoteMarkers: {
    type: Object as PropType<Readonly<Record<string, RichTextFootnoteMarker>>>,
    default: () => ({}),
  },
  element: {
    type: Object as PropType<RichTextBoxElement>,
    required: true,
  },
  pageSetup: {
    type: Object as PropType<PageSetup>,
    required: true,
  },
  inlinePageCenterOffset: {
    type: Number,
    default: undefined,
  },
  fonts: {
    type: Array as PropType<string[]>,
    required: true,
  },
  paragraphStyles: {
    type: Array as PropType<ParagraphStyle[]>,
    required: true,
  },
  initialMartyriaStyles: {
    type: Array as PropType<InitialMartyriaStyle[]>,
    required: true,
  },
  /** The score's default style, which a mode key without a style follows. */
  defaultInitialMartyriaStyleId: {
    type: String,
    required: true,
  },
  editMode: {
    type: Boolean,
    default: true,
  },
  selected: {
    type: Boolean,
    default: false,
  },
  metadata: {
    type: Object as PropType<TokenMetadata>,
    default: undefined,
  },
  tokenScope: {
    type: String as PropType<TokenScope>,
    default: 'body',
  },
  measurementEditors: {
    type: Object as PropType<{
      direction: LanguageDirection;
      multipanel: boolean;
    }>,
    default: undefined,
  },
  recalc: {
    type: Boolean,
    default: false,
  },
  editorLanguage: {
    type: String,
    default: 'en',
  },
});

function onEditModeKey(editor: InlineEditor, element: ModeKeyElement) {
  emit('edit-mode-key', editor, element);
}

const container = useTemplateRef<HTMLElement>('container');
const editorRef =
  useTemplateRef<ComponentExposed<typeof RichTextEditor>>('editor');
const editorBottom =
  useTemplateRef<ComponentExposed<typeof RichTextEditor>>('editorBottom');
const editorLeft =
  useTemplateRef<ComponentExposed<typeof RichTextEditor>>('editorLeft');
const editorCenter =
  useTemplateRef<ComponentExposed<typeof RichTextEditor>>('editorCenter');
const editorRight =
  useTemplateRef<ComponentExposed<typeof RichTextEditor>>('editorRight');

const focusOnReady = ref(false);
const unmounting = ref(false);
const heightBottom = ref(0);
const heightTop = ref(0);
const debouncedPhoneHome = debounce(100, phoneHome);
const { observe: observeResize } = useResizeObserver();
const { observe: observeInlineTop } = useResizeObserver();
const { observe: observeInlineBottom } = useResizeObserver();
const { observe: observePanels } = useResizeObserver();

const htmlElement = computed(() => container.value!);

const defaultInitialLanguage = computed(() =>
  getInitialRichTextBoxLanguage(props.element, props.pageSetup),
);

const contentLanguage = computed(() =>
  getRichTextLanguageCode(defaultInitialLanguage.value ?? 'en'),
);

const configuredContentLanguage = computed(() =>
  props.measurementEditors === undefined
    ? contentLanguage.value
    : props.measurementEditors.direction === 'rtl'
      ? 'ar'
      : 'en',
);

const fallbackParagraphStyleId = computed(() =>
  getTextBoxParagraphStyleFallbackId(props.element.inline),
);

const resolvedParagraphStyle = computed(() =>
  resolveParagraphStyle(props.paragraphStyles, fallbackParagraphStyleId.value),
);

const { paragraphStyleDefinitions, paragraphStyleDefinitionKey } =
  useRichTextParagraphStyleDefinitions(() => props.paragraphStyles);

const editorConfig = computed((): EditorConfig => {
  const fontSizeOptions: FontSizeOption[] = [];

  for (let i = 8; i <= 72; i++) {
    fontSizeOptions.push({
      title: `${i}`,
      model: `${i}pt`,
    });
  }

  return {
    fontFamily: {
      options: [
        'default',
        'Source Serif',
        'GFS Didot',
        'GFS Porson',
        'Noto Naskh Arabic',
        'Old Standard',
        'Neanes',
        'NeanesStathisSeries',
        ...props.fonts,
      ],
    },
    fontSize: {
      supportAllValues: true,
      options: ['default', ...fontSizeOptions],
    },
    language: {
      ui: props.editorLanguage,
      content: configuredContentLanguage.value,
      textPartLanguage: RICH_TEXT_LANGUAGE_OPTIONS,
    },
    style: {
      definitions: paragraphStyleDefinitions.value,
    },
    licenseKey: 'GPL',
    insertNeume: {
      neumeDefaultFontFamily: props.pageSetup.neumeDefaultFontFamily,
      defaultFontSize: resolvedParagraphStyle.value.fontSize,
      defaultFontFamily: resolvedParagraphStyle.value.fontFamily,
    },
    extraPlugins: [InsertModeKey],
    insertModeKey: {
      label: t(($) => $.menu.insert.initialMartyria, { ns: 'menu' }),
      getPageSetup: () => props.pageSetup,
      getParagraphStyles: () => props.paragraphStyles,
      getInitialMartyriaStyles: () => props.initialMartyriaStyles,
      getDefaultInitialMartyriaStyleId: () =>
        props.defaultInitialMartyriaStyleId,
    },
  };
});

watch(
  [
    () => props.pageSetup,
    () => props.paragraphStyles,
    () => props.initialMartyriaStyles,
    () => props.defaultInitialMartyriaStyleId,
  ],
  () => {
    for (const editor of getActiveEditorInstances()) {
      editor?.plugins.get(InsertModeKeyEditing).refreshMountedModeKeys();
    }
  },
  { deep: true },
);

const content = computed(() => {
  return props.editMode || props.metadata == null
    ? props.element.content
    : replaceTokens(
        props.element.content,
        props.metadata,
        TextBoxAlignment.Center,
      );
});

const contentBottom = computed(() => {
  return props.editMode || props.metadata == null
    ? props.element.contentBottom
    : replaceTokens(
        props.element.contentBottom,
        props.metadata,
        TextBoxAlignment.Center,
      );
});

const contentLeft = computed(() => {
  return props.editMode || props.metadata == null
    ? props.element.contentLeft
    : replaceTokens(
        props.element.contentLeft,
        props.metadata,
        TextBoxAlignment.Left,
      );
});

const contentCenter = computed(() => {
  return props.editMode || props.metadata == null
    ? props.element.contentCenter
    : replaceTokens(
        props.element.contentCenter,
        props.metadata,
        TextBoxAlignment.Center,
      );
});

const contentRight = computed(() => {
  return props.editMode || props.metadata == null
    ? props.element.contentRight
    : replaceTokens(
        props.element.contentRight,
        props.metadata,
        TextBoxAlignment.Right,
      );
});

function getSelectedFontSize(editor: Editor): string | undefined {
  const fontSize = editor.model.document.selection.getAttribute('fontSize');
  return typeof fontSize === 'string' ? fontSize : undefined;
}

function getFontSizeInPt(value: unknown) {
  if (typeof value !== 'string') {
    return null;
  }

  const match = value.trim().match(/^([\d.]+)(pt|px)$/);

  if (match == null) {
    return null;
  }

  const size = Number(match[1]);

  if (!Number.isFinite(size)) {
    return null;
  }

  return match[2] === 'pt' ? size : Unit.toPt(size);
}

function getMinimumFontSizeInEditor(editor: Editor) {
  const sizes: number[] = [];

  sizes.push(Unit.toPt(resolvedParagraphStyle.value.fontSize));

  const selectedFontSize = getSelectedFontSize(editor);

  const selectedFontSizeInPt = getFontSizeInPt(selectedFontSize);

  if (selectedFontSizeInPt != null) {
    sizes.push(selectedFontSizeInPt);
  }

  // Reused editors retain deleted content in CKEditor's graveyard.
  const roots = props.measurementEditors
    ? editor.model.document.getRoots()
    : editor.model.document.roots;
  for (const root of roots) {
    for (const item of editor.model.createRangeIn(root).getItems()) {
      const fontSize = item.getAttribute('fontSize');

      const fontSizeInPt = getFontSizeInPt(fontSize);

      if (fontSizeInPt != null) {
        sizes.push(fontSizeInPt);
      }
    }
  }

  return `${Math.min(...sizes)}pt`;
}

// The editor publishes settled geometry on raw elements. Explicit geometry
// props refresh these styles without remounting a focused CKEditor.
const layout = computed(() => props.layoutGeometry ?? props.element);

const containerStyle = computed(() => {
  const style: StyleValue = {
    width: withZoom(layout.value.width),
    height: withZoom(layout.value.height),
    '--ck-content-font-family': getFontFamilyWithFallback(
      resolvedParagraphStyle.value.fontFamily,
    ),
    '--ck-content-neume-font-family': getLegacyNeumeFontFamily(
      props.pageSetup.neumeDefaultFontFamily,
    ),
    '--ck-content-font-size': props.element.inline
      ? `${resolvedParagraphStyle.value.fontSize}px`
      : ckContentFontSize.value, // no zoom because we will apply zooming on the whole editor
    '--footnote-reference-family': getFontFamilyWithFallback(
      resolvedParagraphStyle.value.fontFamily,
    ),
    '--footnote-reference-size': `${resolvedParagraphStyle.value.fontSize}px`,
    '--ck-content-font-color': resolvedParagraphStyle.value.color,
    '--ck-content-line-height': `${resolvedParagraphStyle.value.lineHeight ?? 'normal'}`,
  };

  return style;
});

const textBoxStyle = computed(() => {
  const heightCap = richTextBoxHeightCap(
    props.element,
    props.pageSetup,
    props.footnoteBody,
    props.layoutY ?? layout.value.y,
  );
  const style: StyleValue = {
    width: `${layout.value.width}px`, // no zoom because we scale with the transform
    maxHeight: heightCap === undefined ? undefined : withZoom(heightCap),
  };

  return style;
});

const singleMeasurementStyle = computed(() => ({
  '--rich-text-measurement-width': textBoxStyle.value.width,
  '--rich-text-measurement-max-height': textBoxStyle.value.maxHeight,
}));

const textBoxTopInnerContainerStyle = computed(() => {
  // The top text box is aligned such that the middle of the oligon sits in middle of the font.
  const style: any = {
    top: withZoom(
      props.element.defaultNeumeFontAscent -
        props.pageSetup.neumeDefaultFontSize * props.element.oligonMidpoint -
        props.element.defaultLyricsFontHeight / 2 -
        (heightTop.value - props.element.defaultLyricsFontHeight) +
        props.element.offsetYTop,
    ),
    lineHeight: props.element.defaultLyricsFontHeight + 'px',
  };

  return style;
});

const inlinePageCenter = computed(() => {
  const center = props.inlinePageCenterOffset;
  if (!props.element.centerOnPage || center == null) {
    return undefined;
  }
  return props.pageSetup.melkiteRtl ? layout.value.width - center : center;
});

const inlineCenterOutsideBox = computed(() => {
  const center = inlinePageCenter.value;
  return center != null && (center <= 0 || center >= layout.value.width);
});

const inlineTextBoxStyle = computed<StyleValue>(() => {
  const { width } = layout.value;
  const physicalCenter = inlinePageCenter.value;
  if (physicalCenter == null) {
    return { width: `${width}px` };
  }

  // Center the content without extending the editor's background or hit area.
  const centerInBox = Math.min(width, Math.max(0, physicalCenter));
  const padding = 2 * centerInBox - width;
  return {
    width: `${width}px`, // no zoom because we scale with the transform
    paddingLeft: `${Math.max(0, padding)}px`,
    paddingRight: `${Math.max(0, -padding)}px`,
    '--inline-page-center-shift': `${physicalCenter - centerInBox}px`,
  };
});

const textBoxTopContainerStyle = computed(() => {
  const style: any = {
    height: withZoom(layout.value.height),
  };

  return style;
});

const textBoxBottomContainerStyle = computed(() => {
  // The bottom text box is aligned so that the baseline of the font is aligned with the lyrics baseline.
  const style: any = {
    top: withZoom(
      props.pageSetup.lyricsVerticalOffset -
        (heightBottom.value - props.element.defaultLyricsFontHeight) +
        props.element.offsetYBottom,
    ),
    lineHeight: props.element.defaultLyricsFontHeight + 'px',
  };

  return style;
});

const multipanelContainerStyle = computed(() => {
  const style: StyleValue = {
    width: `${layout.value.width}px`, // no zoom because we scale with the transform
    '--panel-gap': `${PANEL_GAP}px`,
    '--side-width': `${sideWidth.value}px`,
  };

  return style;
});

watch(
  () => resolvedParagraphStyle.value.fontSize,
  () => {
    refreshCkContentFontSize();
  },
);

onBeforeUnmount(() => {
  unmounting.value = true;
  debouncedPhoneHome.cancel();
  if (props.measurementEditors === undefined) {
    update();
  }
  // Observers are disconnected automatically by useResizeObserver's own
  // onBeforeUnmount hook.
});

function getEditorInstance() {
  return editorRef.value?.instance;
}

function getEditorInstanceBottom() {
  return editorBottom.value?.instance;
}

function getEditorInstanceLeft() {
  return editorLeft.value?.instance;
}

function getEditorInstanceCenter() {
  return editorCenter.value?.instance;
}

function getEditorInstanceRight() {
  return editorRight.value?.instance;
}

// Snapshot consumers wait for all editors, independently of height measurement.
const editorsReady = Promise.withResolvers<void>();
const readyEditors = new WeakSet<InlineEditor>();
function markEditorReady(editor: InlineEditor) {
  readyEditors.add(editor);
  const instances = props.measurementEditors?.multipanel
    ? [
        getEditorInstanceLeft(),
        getEditorInstanceCenter(),
        getEditorInstanceRight(),
      ]
    : getActiveEditorInstances();
  if (
    instances.every(
      (instance) => instance != null && readyEditors.has(instance),
    )
  ) {
    editorsReady.resolve();
  }
}

async function whenReady() {
  await editorsReady.promise;
  if (props.element.multipanel && staticRendering === undefined) {
    await document.fonts.ready;
    updatePanelLayout();
  }
  await nextTick();
}

async function measureTextBox() {
  await editorsReady.promise;
  await nextTick();
  if (props.measurementEditors) {
    if (props.element.multipanel) {
      loadMeasurementContent(getEditorInstanceLeft()!, contentLeft.value);
      loadMeasurementContent(getEditorInstanceCenter()!, contentCenter.value);
      loadMeasurementContent(getEditorInstanceRight()!, contentRight.value);
    } else {
      loadMeasurementContent(getEditorInstanceCenter()!, content.value);
    }
  }
  await document.fonts.ready;
  refreshCkContentFontSize();
  await nextTick();
  await loadUnsizedImages(container.value!);
  updatePanelLayout();
  await nextTick();
  const height = getHeight();
  if (height == null || !Number.isFinite(height)) {
    throw new Error('TEXT_BOX_MEASUREMENT_FAILED');
  }
  return { element: props.element, width: props.element.width, height };
}

function loadMeasurementContent(editor: InlineEditor, html: string) {
  const language = contentLanguage.value;
  editor.plugins.get(Footnotes).setMarkers(props.footnoteMarkers);
  editor.config.set('insertNeume', editorConfig.value.insertNeume);
  editor.data.set(html);
  applyInitialLanguage(editor);

  const view = editor.editing.view;
  const direction =
    inferRichTextEditorDirection(editor) ??
    editor.locale.contentLanguageDirection;
  view.change((writer) => {
    writer.setAttribute('lang', language, view.document.getRoot()!);
    writer.setAttribute('dir', direction, view.document.getRoot()!);
  });
}

function getActiveEditorInstances() {
  if (props.measurementEditors && !props.element.multipanel) {
    return [getEditorInstanceCenter()];
  }

  if (props.element.multipanel) {
    return [
      getEditorInstanceLeft(),
      getEditorInstanceCenter(),
      getEditorInstanceRight(),
    ];
  }

  if (props.element.inline) {
    return [getEditorInstance(), getEditorInstanceBottom()];
  }

  return [getEditorInstance()];
}

function phoneHome() {
  if (unmounting.value) {
    return;
  }
  const height = getHeight();
  if (height != null && Math.abs(props.element.height - height) > 0.001) {
    emit('update:height', height);
  }
}

// The space between the center and a side panel.
const PANEL_GAP = 8;

// The width of the wider side's text and its gap, or 0 with no side text. It
// decides how wide the center can be. CSS cannot give both sides the width of
// the wider one.
const sideWidth = ref(0);
// A class such as 'left-empty' for each panel without content.
const emptyPanels = ref('');

function updatePanelLayout() {
  const row = container.value?.querySelector<HTMLElement>(
    '.rich-text-box-multipanel-container',
  );
  if (row == null) {
    return;
  }
  // Read the widths without wrapping. Nothing is painted in between.
  row.classList.add('measuring');
  const zoom = Number(getComputedStyle(row).getPropertyValue('--zoom')) || 1;
  const widths = multipanelSides.map(
    (side) =>
      row.querySelector(`:scope > .${side}`)!.getBoundingClientRect().width /
      zoom,
  );
  row.classList.remove('measuring');
  const [left, , right] = widths;
  const widest = Math.max(left, right);
  // Round up, so rounding never wraps text that fits.
  sideWidth.value = widest < 0.01 ? 0 : Math.ceil(widest - 0.01) + PANEL_GAP;
  emptyPanels.value = multipanelSides
    .filter((_side, index) => widths[index] < 0.01)
    .map((side) => `${side}-empty`)
    .join(' ');
}

function observePanelLayout(editor: InlineEditor) {
  // Typing updates the layout before the next paint. Moving the caret also
  // renders, but cannot change the widths.
  const view = editor.editing.view;
  let contentChanged = false;
  // A plain 'change' would also report the root's isFocused, which changes with
  // every caret move.
  for (const type of ['children', 'attributes', 'text'] as const) {
    view.document.getRoot()!.on(`change:${type}`, () => {
      contentChanged = true;
    });
  }
  view.on(
    'render',
    () => {
      if (contentChanged) {
        contentChanged = false;
        updatePanelLayout();
      }
    },
    { priority: 'lowest' },
  );
  // Fonts, paragraph styles and images can change the widths without a render.
  // Wait a frame, since an observer must not resize what it observes.
  observePanels(
    [...container.value!.querySelectorAll<HTMLElement>('.ck-content')],
    () => requestAnimationFrame(updatePanelLayout),
  );
  updatePanelLayout();
}

const ckContentFontSize = ref(`${resolvedParagraphStyle.value.fontSize}px`);

// The export renderer prints rich text from the DOM its measurement editors
// rendered, so printing does not start an editor for each box.
const staticRichText = inject(staticRichTextKey, undefined);
const staticRendering =
  staticRichText !== undefined &&
  props.measurementEditors === undefined &&
  !props.recalc &&
  !props.editMode &&
  !props.element.inline
    ? staticRichText.get(
        props.element,
        tokenizedTextBoxContent(props.element, props.metadata),
      )
    : undefined;
const multipanelSides: StaticRichTextPanelName[] = ['left', 'center', 'right'];
if (staticRendering !== undefined) {
  ckContentFontSize.value = staticRendering.fontSize;
  sideWidth.value = staticRendering.sideWidth;
  emptyPanels.value = staticRendering.emptyPanels;
  editorsReady.resolve();
}

// CKEditor's zero-width inline filler (seven U+2060 word joiners), left at the
// selection. It has no width and would only add stray text to the PDF.
const inlineFiller = '\u2060'.repeat(7);

function capturePanel(editor: InlineEditor): StaticRichTextPanel {
  const root = editor.editing.view.getDomRoot()!;
  const attributes: Record<string, string> = {
    class: [...root.classList]
      .filter((name) => name.startsWith('ck'))
      .join(' '),
  };
  for (const name of ['lang', 'dir']) {
    const value = root.getAttribute(name);
    if (value !== null) {
      attributes[name] = value;
    }
  }
  return { attributes, html: root.innerHTML.replaceAll(inlineFiller, '') };
}

// The rendering of the content loaded by the last measureTextBox.
function captureRendering(): StaticRichTextRendering {
  return {
    fontSize: ckContentFontSize.value,
    sideWidth: sideWidth.value,
    emptyPanels: emptyPanels.value,
    panels: props.element.multipanel
      ? {
          left: capturePanel(getEditorInstanceLeft()!),
          center: capturePanel(getEditorInstanceCenter()!),
          right: capturePanel(getEditorInstanceRight()!),
        }
      : { center: capturePanel(getEditorInstanceCenter()!) },
  };
}

function getMinimumFontSizeInActiveEditors() {
  const activeEditors = getActiveEditorInstances().filter(
    (editor): editor is InlineEditor => editor != null,
  );

  if (activeEditors.length === 0) {
    return `${resolvedParagraphStyle.value.fontSize}px`;
  }

  const minimumSizes = activeEditors.map((editor) =>
    parseFloat(getMinimumFontSizeInEditor(editor)),
  );

  return `${Math.min(...minimumSizes)}pt`;
}

function refreshCkContentFontSize() {
  ckContentFontSize.value = getMinimumFontSizeInActiveEditors();
}

async function initializeCkContentFontSize() {
  refreshCkContentFontSize();
  await nextTick();
}

function emitRecalculatedHeightIfNeeded() {
  if (props.recalc) {
    debouncedPhoneHome();
  }
}

function observeCkContentFontSize(editor: InlineEditor) {
  editor.model.document.on('change:data', () => refreshCkContentFontSize());

  editor.model.document.selection.on(
    'change:attribute',
    (_evt, attributeName) => {
      if (attributeName === 'fontSize') {
        refreshCkContentFontSize();
      }
    },
  );
}

async function onEditorReady(editor: InlineEditor) {
  if (props.measurementEditors) {
    markEditorReady(editor);
    return;
  }

  applyInitialLanguage(editor);
  await initializeCkContentFontSize();
  markEditorReady(editor);

  emitRecalculatedHeightIfNeeded();

  if (focusOnReady.value) {
    editor.editing.view.focus();
    focusOnReady.value = false;
  }

  observeCkContentFontSize(editor);
  if (props.element.multipanel) {
    observePanelLayout(editor);
  }
  observeBlockHeight();
}

function observeBlockHeight() {
  observeResize(
    getHeightElements(),
    debounce(100, () => {
      const resizedHeight = getHeight();

      if (
        resizedHeight != null &&
        Math.abs(props.element.height - resizedHeight) > 0.001
      ) {
        if (props.recalc) {
          debouncedPhoneHome();
        } else {
          // A resize is pure geometry -- there is no pending edit to persist. Route
          // through `update:height` (-> updateRichTextBoxHeight, which only sets
          // the height), not `update` (-> updateRichTextBox), which merges
          // getPendingRichTextBoxUpdates() and would inject the editor's getData()
          // into this height-only change. element.content is stale while editing
          // (the focus-zone suppresses the blur that would flush it), so that merge
          // makes the update two-keyed, breaking the single-key `noHistory` guard
          // -> a spurious undo entry + full save on every height-changing font/size
          // change. (The injected content also echoes back through `:model-value`
          // to editor.data.set(); the selection collapse that once caused is now
          // prevented by RichTextEditor's own echo guard, but the churn is not.)
          emit('update:height', resizedHeight);
        }
      }
    }),
  );
}

async function onEditorReadyMultipanelSide(editor: InlineEditor) {
  if (props.measurementEditors) {
    markEditorReady(editor);
    return;
  }

  applyInitialLanguage(editor);
  await initializeCkContentFontSize();
  markEditorReady(editor);
  emitRecalculatedHeightIfNeeded();
  observeCkContentFontSize(editor);
  observePanelLayout(editor);
  observeBlockHeight();
}

function onEditorReadyInline(editor: InlineEditor) {
  applyInitialLanguage(editor);

  heightTop.value = getHeightTop() ?? 0;

  const element = editor.sourceElement;

  observeInlineTop(
    element!,
    throttle(100, () => {
      heightTop.value = getHeightTop() ?? 0;
    }),
  );

  markEditorReady(editor);
}

function onEditorReadyInlineBottom(editor: InlineEditor) {
  applyInitialLanguage(editor);

  if (focusOnReady.value) {
    editor.editing.view.focus();
    focusOnReady.value = false;
  }

  heightBottom.value = getHeightBottom() ?? 0;

  const element = editor.sourceElement;

  observeInlineBottom(
    element!,
    throttle(100, () => {
      heightBottom.value = getHeightBottom() ?? 0;
    }),
  );

  markEditorReady(editor);
}

function applyInitialLanguage(editor: InlineEditor) {
  const language = defaultInitialLanguage.value;

  if (language == null) {
    return;
  }

  const languageCode = getRichTextLanguageCode(language);
  const textDirection = getRichTextLanguageDirection(language);

  if (hasMeaningfulRichTextEditorContent(editor)) {
    if (inferRichTextEditorLanguage(editor) == null) {
      applyRichTextLanguageToEditor(editor, languageCode, textDirection);
    }

    return;
  }

  const command = editor.commands.get('textPartLanguage')!;

  if (!command.isEnabled) {
    return;
  }

  editor.execute('textPartLanguage', {
    languageCode,
    textDirection,
  });
}

function onBlur() {
  if (!unmounting.value) {
    update();
  }
}

function update() {
  const updates = getPendingUpdates();

  if (updates != null) {
    emit('update', updates);
  }
}

function getPendingUpdates() {
  const updates: Partial<RichTextBoxElement> = {};

  let updated = false;

  const height = getHeight();

  const contentEditors = [
    ['content', editorRef.value],
    ['contentBottom', editorBottom.value],
    ['contentLeft', editorLeft.value],
    ['contentCenter', editorCenter.value],
    ['contentRight', editorRight.value],
  ] as const;
  let hasStaleContent = false;
  for (const [property, component] of contentEditors) {
    if (!props.editMode || component?.instance == null) {
      continue;
    }
    // Teardown must not flush an editor superseded by an external model edit.
    if (!component.canFlush(props.element[property])) {
      hasStaleContent = true;
      continue;
    }
    const content = component.instance.getData();
    if (props.element[property] !== content) {
      updates[property] = content;
      updated = true;
    }
  }

  const activeEditors = getActiveEditorInstances();

  if (props.editMode && !hasStaleContent && activeEditors.some(Boolean)) {
    const hasMeaningfulContent = activeEditors.some(
      (editor) => editor != null && hasMeaningfulRichTextEditorContent(editor),
    );

    if (hasMeaningfulContent) {
      const language = inferSharedRichTextEditorLanguage(activeEditors);
      const currentLanguage = getRichTextLanguage(props.element);

      if (
        (currentLanguage?.toLowerCase() ?? null) !==
        (language?.toLowerCase() ?? null)
      ) {
        if (language == null) {
          updates.languageCode = null;
          updates.textDirection = null;
        } else {
          updates.languageCode = getRichTextLanguageCode(language);
          updates.textDirection = getRichTextLanguageDirection(language);
        }
        updated = true;
      }
    }
  }

  if (
    !hasStaleContent &&
    height != null &&
    !props.element.inline &&
    Math.abs(props.element.height - height) > 0.001
  ) {
    updates.height = height;
    updated = true;
  }

  if (props.element.inline) {
    heightBottom.value = getHeightBottom() ?? 0;
    heightTop.value = getHeightTop() ?? 0;
  }

  if (updated) {
    return updates;
  }

  return null;
}

// Panels aligned on a baseline start at different heights, so a multipanel box
// is as tall as the row that holds them.
function getHeightElements() {
  return [
    ...(container.value?.querySelectorAll<HTMLElement>(
      props.element.multipanel
        ? '.rich-text-box-multipanel-container'
        : '.ck-content',
    ) ?? []),
  ];
}

function getHeight() {
  const elements = getHeightElements();

  if (elements.length === 0) {
    return null;
  }

  const zoom = Number(getComputedStyle(elements[0]).getPropertyValue('--zoom'));

  return (
    Math.max(
      ...elements.map((element) => element.getBoundingClientRect().height),
    ) / zoom
  );
}

function getHeightBottom() {
  const element = container.value?.querySelector('.ck-content.inline-bottom');

  if (element == null) {
    return null;
  }

  const zoom = Number(getComputedStyle(element).getPropertyValue('--zoom'));

  return element.getBoundingClientRect().height / zoom;
}

function getHeightTop() {
  const element = container.value?.querySelector('.ck-content.inline-top');

  if (element == null) {
    return null;
  }

  const zoom = Number(getComputedStyle(element).getPropertyValue('--zoom'));

  return element.getBoundingClientRect().height / zoom;
}

function focus() {
  const editor =
    (props.element.multipanel
      ? getEditorInstanceCenter()
      : props.element.inline
        ? getEditorInstanceBottom()
        : getEditorInstance()) ??
    getEditorInstance() ??
    getEditorInstanceCenter() ??
    getEditorInstanceBottom() ??
    getEditorInstanceLeft() ??
    getEditorInstanceRight();

  if (editor == null) {
    focusOnReady.value = true;
    return;
  }

  editor.editing.view.focus();
}

defineExpose({
  whenReady,
  measureTextBox,
  captureRendering,
  focus,
  getPendingUpdates,
  htmlElement,
});
</script>

<style scoped>
:deep(p) {
  margin: 0;
}

.ck.ck-editor__editable_inline > *:first-child {
  margin-top: 0;
}

.ck.ck-editor__editable_inline > *:last-child {
  margin-bottom: 0;
}

.ck-focused:not(.multipanel) {
  background-color: white;
  position: relative;
  z-index: 1;
}

.rich-text-editor {
  padding: 0;
  box-sizing: border-box;
  overflow: visible;
  color: var(--ck-content-font-color);
  font-family: var(--ck-content-font-family);
  font-size: var(--ck-content-font-size);
  line-height: var(--ck-content-line-height);
  transform-origin: 0 0;
  transform: scale(var(--zoom, 1));
  border: none !important;
  --ck-editor-frame-border-radius: 0;
}

.rich-text-box-container {
  min-height: 10px;
}

.rich-text-box-container .handle {
  bottom: calc(50% - 5px);
  left: -10px;

  z-index: 1;

  display: none;
}

.rich-text-box-container.selected .handle {
  display: inline;
}

/* The center panel is as wide as its text and always in the middle of the box.
   It wraps where it would reach the wider side's text, but can always take half
   of the box, so that a long side wraps instead. An empty side leaves it the
   whole width. The panels sit left to right in every document, so the direction
   is fixed; each editor sets its own. The row is scaled instead of its panels,
   which would otherwise be laid out at the wrong size. */
.rich-text-box-multipanel-container {
  display: grid;
  grid-template-columns:
    minmax(0, 1fr) [center-start]
    fit-content(max(50%, 100% - 2 * var(--side-width)))
    [center-end] minmax(0, 1fr);
  align-items: first baseline;
  direction: ltr;
  transform-origin: 0 0;
  transform: scale(var(--zoom, 1));
}

.rich-text-box-multipanel-container > .rich-text-editor {
  grid-row: 1;
  overflow-wrap: anywhere;
  transform: none;
}

.rich-text-editor.multipanel {
  outline: 1px dotted black;
  box-sizing: border-box;
  min-width: 2.5rem;
}

.rich-text-box-multipanel-container > .left {
  grid-column: 1;
  justify-self: left;
  margin-right: var(--panel-gap);
  z-index: 1;
}

.rich-text-box-multipanel-container > .center {
  grid-column: center;
}

.rich-text-box-multipanel-container > .right {
  grid-column: 3;
  justify-self: right;
  margin-left: var(--panel-gap);
  z-index: 1;
}

/* A side with little text must not cover the center's text. */
.rich-text-box-multipanel-container > :is(.left, .right) {
  min-width: min(2.5rem, 100% - var(--panel-gap));
}

/* An empty side stays wide enough to click. It hangs outside the box where the
   center leaves no room for it. */
.rich-text-box-multipanel-container.left-empty > .left {
  margin-left: min(0px, var(--side-room, 100%) - 2.5rem - var(--panel-gap));
  min-width: 2.5rem;
}

.rich-text-box-multipanel-container.right-empty > .right {
  margin-right: min(0px, var(--side-room, 100%) - 2.5rem - var(--panel-gap));
  min-width: 2.5rem;
}

/* The sides are as wide as their content here, so 100% has no meaning. */
.rich-text-box-multipanel-container.center-empty > :is(.left, .right) {
  min-width: 2.5rem;
}

/* This comes after every min-width above. */
.rich-text-box-multipanel-container.measuring > .rich-text-editor {
  min-width: 0;
  width: max-content;
}

/* The rules below use :where() so that the last one that matches wins. */

/* With no center text, the sides can grow until they meet. */
.rich-text-box-multipanel-container:where(.center-empty) {
  grid-template-columns:
    fit-content(100%) [center-start] minmax(2.5rem, 1fr)
    [center-end] fit-content(100%);
}

/* A line, table or image takes its width from its panel and has no useful
   baseline. The center spans the box, which leaves the sides no room. */
.rich-text-box-multipanel-container:where(
  :has(> .rich-text-editor :is(hr, table, img))
) {
  grid-template-columns: [center-start] 1fr 0 1fr [center-end];
  align-items: start;
  --side-room: 0px;
}

/* Vue owns the wrapper classes. Keep the classes on CKEditor's editable
   roots stable while switching measurement layouts. */
.rich-text-measurement-single > .left,
.rich-text-measurement-single > .right {
  display: none;
}

.rich-text-measurement-single > .center {
  min-width: 0;
  width: var(--rich-text-measurement-width);
  max-height: var(--rich-text-measurement-max-height, none);
}

.rich-text-measurement-scrollable > .center {
  overflow-y: auto;
}

.inline-container {
  display: flex;
  flex-direction: column;
}

.inline-container,
.rich-text-editor.single {
  outline: 1px dotted black;
}

.selected .inline-container,
.selected .rich-text-editor.single {
  outline: 1px solid goldenrod;
}

.rich-text-editor.scrollable {
  overflow-y: auto;
}

.rich-text-editor.inline-top {
  white-space: nowrap !important;
  position: relative;
  border: none;
  overflow: visible;
}

.rich-text-editor.inline-bottom {
  display: inline-block;
  position: relative;
  white-space: nowrap !important;
  border: none;
  overflow: visible;
}

/* The padding collapses the content area when the center is outside the box.
   Center each block at the requested point using its own intrinsic width. */
.rich-text-editor.center-outside-box > :deep(*) {
  inline-size: max-content;
  translate: calc(var(--inline-page-center-shift) - 50%);
}

.rich-text-editor.center-outside-box:dir(rtl) > :deep(*) {
  translate: calc(var(--inline-page-center-shift) + 50%);
}

.inline-bottom-container,
.inline-top-container,
.inline-top-inner-container {
  display: inline-block;
  position: relative;
  border: none;
  overflow: visible;
}

.rich-text-editor.ck.ck-editor__editable.ck-focused {
  border: none !important;
  box-shadow: none;
  outline: var(--ck-focus-ring) !important;
}

@media print {
  .rich-text-box-container .handle {
    display: none !important;
  }

  .rich-text-editor.multipanel {
    border: none !important;
    outline: none !important;
  }

  :deep(.ck-widget) {
    outline: none !important;
  }

  :deep(.ck-editor__editable.ck-focused) {
    outline: none !important;
  }

  :deep(.ck-widget__type-around) {
    display: none !important;
  }
}
</style>
