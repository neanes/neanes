<template>
  <PaneAccordion
    :open-sections="openSections"
    @update:open-sections="$emit('update:open-sections', $event)"
  >
    <template #legend>
      <template v-if="isEmbeddedModeKeySelected">{{
        $t(($) => $.menu.insert.initialMartyria, { ns: 'menu' })
      }}</template>
      <template v-else-if="selectedMusicSign?.sign.kind === 'martyria'">{{
        $t(($) => $.toolbar.main.martyria, { ns: 'toolbar' })
      }}</template>
      <template v-else-if="selectedMusicSign !== null">{{
        $t(($) => $.toolbar.common.tempoSign, { ns: 'toolbar' })
      }}</template>
      <template v-else>{{
        $t(($) => $.menu.insert.richTextBox, { ns: 'menu' })
      }}</template>
    </template>

    <PropertiesRichTextStyle
      id-prefix="properties-rich-text-box"
      :element="element"
      :fonts="fonts"
      :page-setup="pageSetup"
      :paragraph-styles="paragraphStyles"
      :initial-martyria-styles="initialMartyriaStyles"
      :default-initial-martyria-style-id="defaultInitialMartyriaStyleId"
      :fallback-paragraph-style-id="fallbackParagraphStyleId"
      :fallback-paragraph-style="resolvedParagraphStyle"
      @open-paragraph-styles-dialog="
        emit('open-paragraph-styles-dialog', $event)
      "
      @open-mode-key-dialog="onOpenModeKeyDialog"
      @open-mode-key-text-dialog="onOpenModeKeyTextDialog"
      @open-initial-martyria-style-dialog="
        emit('open-initial-martyria-style-dialog')
      "
    />

    <PaneSection
      v-if="!isObjectSelected"
      value="positioning"
      :title="$t(($) => $.toolbar.neume.positioning, { ns: 'toolbar' })"
    >
      <Field orientation="horizontal">
        <Switch
          id="properties-rich-text-box-inline"
          :model-value="element.inline"
          :disabled="hasFootnotes || element.multipanel"
          @update:model-value="updateBooleanProperty('inline', $event)"
        />
        <FieldLabel for="properties-rich-text-box-inline">
          {{ $t(($) => $.toolbar.common.inline, { ns: 'toolbar' }) }}
        </FieldLabel>
      </Field>

      <!-- Automation and saved files can set both flags. Inline is disabled
           while Multipanel is on, so always let the user turn that off. -->
      <Field
        v-if="element.multipanel || (!element.inline && !footnoteBody)"
        orientation="horizontal"
      >
        <Switch
          id="properties-rich-text-box-multipanel"
          :model-value="element.multipanel"
          :disabled="multipanelLocked"
          @update:model-value="updateBooleanProperty('multipanel', $event)"
        />
        <FieldLabel for="properties-rich-text-box-multipanel">
          {{ $t(($) => $.toolbar.textbox.multipanel, { ns: 'toolbar' }) }}
        </FieldLabel>
      </Field>

      <template v-if="element.inline">
        <Field orientation="horizontal">
          <FieldLabel for="properties-rich-text-box-width">{{
            $t(($) => $.toolbar.common.width, { ns: 'toolbar' })
          }}</FieldLabel>
          <InputUnit
            id="properties-rich-text-box-width"
            unit="pt"
            :nullable="true"
            :min="0.5"
            :max="maxWidth"
            :step="0.5"
            :model-value="element.customWidth"
            :format-options="fraction1FormatOptions"
            placeholder="fill"
            @update:model-value="
              updateElement({
                customWidth: $event,
              })
            "
          />
        </Field>

        <Field orientation="horizontal">
          <FieldLabel for="properties-rich-text-box-offset-y-top">{{
            $t(($) => $.toolbar.textbox.offsetYTop, { ns: 'toolbar' })
          }}</FieldLabel>
          <InputUnit
            id="properties-rich-text-box-offset-y-top"
            class="w-28"
            unit="pt"
            :min="-maxHeight"
            :max="maxHeight"
            :step="0.5"
            :model-value="element.offsetYTop"
            :format-options="fraction1FormatOptions"
            @update:model-value="updateNumberProperty('offsetYTop', $event)"
          />
        </Field>

        <Field orientation="horizontal">
          <FieldLabel for="properties-rich-text-box-offset-y-bottom">{{
            $t(($) => $.toolbar.textbox.offsetYBottom, { ns: 'toolbar' })
          }}</FieldLabel>
          <InputUnit
            id="properties-rich-text-box-offset-y-bottom"
            class="w-28"
            unit="pt"
            :min="-maxHeight"
            :max="maxHeight"
            :step="0.5"
            :model-value="element.offsetYBottom"
            :format-options="fraction1FormatOptions"
            @update:model-value="updateNumberProperty('offsetYBottom', $event)"
          />
        </Field>

        <Field orientation="horizontal">
          <Switch
            id="properties-rich-text-box-center-on-page"
            :model-value="element.centerOnPage"
            @update:model-value="updateBooleanProperty('centerOnPage', $event)"
          />
          <FieldLabel for="properties-rich-text-box-center-on-page">{{
            $t(($) => $.toolbar.textbox.centerOnPage, { ns: 'toolbar' })
          }}</FieldLabel>
        </Field>
      </template>

      <Field orientation="horizontal">
        <FieldLabel for="properties-rich-text-box-gap-above">{{
          $t(($) => $.toolbar.common.marginTop, { ns: 'toolbar' })
        }}</FieldLabel>
        <InputUnit
          id="properties-rich-text-box-gap-above"
          class="w-28"
          unit="pt"
          :min="-maxHeight"
          :max="maxHeight"
          :step="0.5"
          :model-value="element.marginTop"
          :format-options="fraction1FormatOptions"
          @update:model-value="
            updateElement({ marginTop: $event } as Partial<RichTextBoxElement>)
          "
        />
      </Field>

      <Field orientation="horizontal">
        <FieldLabel for="properties-rich-text-box-gap-below">{{
          $t(($) => $.toolbar.common.marginBottom, { ns: 'toolbar' })
        }}</FieldLabel>
        <InputUnit
          id="properties-rich-text-box-gap-below"
          class="w-28"
          unit="pt"
          :min="-maxHeight"
          :max="maxHeight"
          :step="0.5"
          :model-value="element.marginBottom"
          :format-options="fraction1FormatOptions"
          @update:model-value="
            updateElement({
              marginBottom: $event,
            } as Partial<RichTextBoxElement>)
          "
        />
      </Field>
    </PaneSection>

    <PaneSection
      v-if="!isObjectSelected && source === 'score'"
      value="running-marker"
      :title="$t(($) => $.toolbar.textbox.runningMarker, { ns: 'toolbar' })"
    >
      <Field>
        <FieldLabel for="properties-rich-text-box-running-marker-role">{{
          $t(($) => $.toolbar.textbox.runningMarkerRole, {
            ns: 'toolbar',
          })
        }}</FieldLabel>
        <Select
          :model-value="element.runningMarkerRole ?? RUNNING_MARKER_NONE_VALUE"
          @update:model-value="onRunningMarkerRoleChanged"
        >
          <SelectTrigger id="properties-rich-text-box-running-marker-role">
            <SelectValue />
          </SelectTrigger>
          <RichTextSelectContent>
            <SelectGroup>
              <SelectItem :value="RUNNING_MARKER_NONE_VALUE">
                {{ $t(($) => $.toolbar.common.none, { ns: 'toolbar' }) }}
              </SelectItem>
              <SelectItem value="chapter">
                {{
                  $t(($) => $.toolbar.textbox.runningMarkerChapter, {
                    ns: 'toolbar',
                  })
                }}
              </SelectItem>
              <SelectItem value="section">
                {{
                  $t(($) => $.toolbar.textbox.runningMarkerSection, {
                    ns: 'toolbar',
                  })
                }}
              </SelectItem>
            </SelectGroup>
          </RichTextSelectContent>
        </Select>
      </Field>

      <Field>
        <FieldLabel for="properties-rich-text-box-running-marker-text">{{
          $t(($) => $.toolbar.textbox.runningMarkerText, {
            ns: 'toolbar',
          })
        }}</FieldLabel>
        <Input
          id="properties-rich-text-box-running-marker-text"
          :model-value="element.runningMarkerText ?? ''"
          :placeholder="
            $t(($) => $.toolbar.textbox.runningMarkerTextPlaceholder, {
              ns: 'toolbar',
            })
          "
          @update:model-value="onRunningMarkerTextChanged"
        />
      </Field>
    </PaneSection>

    <PaneSection
      v-if="!isObjectSelected && !footnoteBody && !element.multipanel"
      value="scrollable"
      :title="$t(($) => $.toolbar.textbox.scrollable, { ns: 'toolbar' })"
    >
      <Field orientation="horizontal">
        <Switch
          id="properties-rich-text-box-scrollable"
          :model-value="element.scrollable"
          @update:model-value="updateBooleanProperty('scrollable', $event)"
        />
        <FieldLabel for="properties-rich-text-box-scrollable">{{
          $t(($) => $.toolbar.textbox.scrollable, { ns: 'toolbar' })
        }}</FieldLabel>
      </Field>
    </PaneSection>

    <PaneSection
      v-if="!isObjectSelected"
      :value="modeChangeInUse ? 'mode-change' : 'advanced'"
      :title="
        modeChangeInUse
          ? $t(($) => $.toolbar.textbox.modeChange, { ns: 'toolbar' })
          : $t(($) => $.toolbar.textbox.advanced, { ns: 'toolbar' })
      "
    >
      <Field orientation="horizontal">
        <Switch
          id="properties-rich-text-box-mode-change"
          :model-value="element.modeChange"
          @update:model-value="updateBooleanProperty('modeChange', $event)"
        />
        <FieldLabel for="properties-rich-text-box-mode-change">{{
          $t(($) => $.toolbar.textbox.modeChange, { ns: 'toolbar' })
        }}</FieldLabel>
      </Field>

      <template v-if="element.modeChange">
        <Field>
          <FieldLabel for="properties-rich-text-box-mode-change-physical-note">
            {{ $t(($) => $.toolbar.martyria.note, { ns: 'toolbar' }) }}
          </FieldLabel>
          <Select
            :model-value="element.modeChangePhysicalNote"
            @update:model-value="onModeChangePhysicalNoteChanged"
          >
            <SelectTrigger
              id="properties-rich-text-box-mode-change-physical-note"
              class="w-full"
            >
              <SelectValue />
            </SelectTrigger>
            <RichTextSelectContent>
              <SelectGroup>
                <SelectItem
                  v-for="note in notes"
                  :key="note.key"
                  :value="note.key"
                >
                  {{ $t(note.displayName, { ns: 'model' }) }}
                </SelectItem>
              </SelectGroup>
            </RichTextSelectContent>
          </Select>
        </Field>

        <Field>
          <FieldLabel for="properties-rich-text-box-mode-change-scale">{{
            $t(($) => $.toolbar.martyria.scale, { ns: 'toolbar' })
          }}</FieldLabel>
          <Select
            :model-value="element.modeChangeScale"
            @update:model-value="onModeChangeScaleChanged"
          >
            <SelectTrigger
              id="properties-rich-text-box-mode-change-scale"
              class="w-full"
            >
              <SelectValue />
            </SelectTrigger>
            <RichTextSelectContent>
              <SelectGroup>
                <SelectItem
                  v-for="scale in scales"
                  :key="scale.key"
                  :value="scale.key"
                >
                  {{ $t(scale.displayName, { ns: 'model' }) }}
                </SelectItem>
              </SelectGroup>
            </RichTextSelectContent>
          </Select>
        </Field>

        <Field>
          <FieldLabel for="properties-rich-text-box-mode-change-virtual-note">{{
            $t(($) => $.toolbar.textbox.virtualNote, { ns: 'toolbar' })
          }}</FieldLabel>
          <Select
            :model-value="element.modeChangeVirtualNote || SELECT_NONE_VALUE"
            @update:model-value="onModeChangeVirtualNoteChanged"
          >
            <SelectTrigger
              id="properties-rich-text-box-mode-change-virtual-note"
              class="w-full"
            >
              <SelectValue />
            </SelectTrigger>
            <RichTextSelectContent>
              <SelectGroup>
                <SelectItem :value="SELECT_NONE_VALUE">
                  {{ $t(($) => $.toolbar.common.none, { ns: 'toolbar' }) }}
                </SelectItem>
                <SelectItem
                  v-for="note in notes"
                  :key="note.key"
                  :value="note.key"
                >
                  {{ $t(note.displayName, { ns: 'model' }) }}
                </SelectItem>
              </SelectGroup>
            </RichTextSelectContent>
          </Select>
        </Field>

        <Field orientation="horizontal">
          <FieldLabel for="properties-rich-text-box-bpm">{{
            $t(($) => $.toolbar.common.bpm, { ns: 'toolbar' })
          }}</FieldLabel>
          <InputBpm
            id="properties-rich-text-box-bpm"
            :model-value="element.modeChangeBpm"
            @update:model-value="
              updateElement({
                modeChangeBpm: $event,
              })
            "
          />
        </Field>

        <Field orientation="horizontal">
          <Switch
            id="properties-rich-text-box-ignore-attractions"
            :model-value="element.modeChangeIgnoreAttractions"
            @update:model-value="
              updateBooleanProperty('modeChangeIgnoreAttractions', $event)
            "
          />
          <FieldLabel for="properties-rich-text-box-ignore-attractions">{{
            $t(($) => $.toolbar.common.ignoreAttractions, { ns: 'toolbar' })
          }}</FieldLabel>
        </Field>

        <Field orientation="horizontal">
          <Switch
            id="properties-rich-text-box-permanent-enharmonic-zo"
            :model-value="element.modeChangePermanentEnharmonicZo"
            @update:model-value="
              updateBooleanProperty('modeChangePermanentEnharmonicZo', $event)
            "
          />
          <FieldLabel for="properties-rich-text-box-permanent-enharmonic-zo">{{
            $t(($) => $.toolbar.initialMartyria.permanentEnharmonicZo, {
              ns: 'toolbar',
            })
          }}</FieldLabel>
        </Field>
      </template>
    </PaneSection>
  </PaneAccordion>
</template>

<script setup lang="ts">
import type { Editor } from 'ckeditor5';
import type { AcceptableValue } from 'reka-ui';
import type { PropType } from 'vue';
import { computed } from 'vue';

import { UPDATE_MODE_KEY_ATTRIBUTES_COMMAND } from '@/ckeditor-plugins/insertmodekey/updatemodekeyattributescommand';
import InputBpm from '@/components/InputBpm.vue';
import InputUnit from '@/components/InputUnit.vue';
import PaneAccordion from '@/components/pane/PaneAccordion.vue';
import PaneSection from '@/components/pane/PaneSection.vue';
import RichTextSelectContent from '@/components/RichTextSelectContent.vue';
import { Field, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import {
  useActiveEditorForOwner,
  useEditorCommandObservableState,
} from '@/composables/useRichTextEditorRegistry';
import { useSelectedMusicSign } from '@/composables/useSelectedMusicSign';
import type { ModeKeyElement, RichTextBoxElement } from '@/models/Element';
import type { InitialMartyriaStyle } from '@/models/InitialMartyriaStyle';
import {
  getNoteLabelSelector,
  getScaleLabelSelector,
} from '@/models/NeumeI18nMappings';
import type { PageSetup } from '@/models/PageSetup';
import {
  getTextBoxParagraphStyleFallbackId,
  type ParagraphStyle,
  resolveParagraphStyle,
} from '@/models/ParagraphStyle';
import { Scale, ScaleNote } from '@/models/Scales';
import { elementFootnoteIds } from '@/services/FootnoteService';
import { fraction1FormatOptions } from '@/utils/numberFormatOptions';
import { wouldHideFootnotesWithoutMultipanel } from '@/utils/richTextMultipanel';
import { Unit } from '@/utils/Unit';

import PropertiesRichTextStyle from './PropertiesRichTextStyle.vue';

type BooleanRichTextBoxProperty = {
  [K in keyof RichTextBoxElement]: RichTextBoxElement[K] extends boolean
    ? K
    : never;
}[keyof RichTextBoxElement];
type NumberRichTextBoxProperty = {
  [K in keyof RichTextBoxElement]: RichTextBoxElement[K] extends number
    ? K
    : never;
}[keyof RichTextBoxElement];

const notes = Object.values(ScaleNote).map((x) => ({
  key: x,
  displayName: getNoteLabelSelector(x),
}));

const scales = Object.values(Scale).map((x) => ({
  key: x,
  displayName: getScaleLabelSelector(x),
}));

const props = defineProps({
  footnoteBody: Boolean,
  element: {
    type: Object as PropType<RichTextBoxElement>,
    required: true,
  },
  fonts: {
    type: Array as PropType<string[]>,
    required: true,
  },
  openSections: {
    type: Array as PropType<string[]>,
    required: true,
  },
  pageSetup: {
    type: Object as PropType<PageSetup>,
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
  source: {
    type: String as PropType<'score' | 'header-footer'>,
    required: true,
  },
});

const emit = defineEmits<{
  'open-paragraph-styles-dialog': [styleId: string];
  'open-mode-key-dialog': [editor: Editor, element: ModeKeyElement];
  'open-mode-key-text-dialog': [
    editor: Editor,
    element: ModeKeyElement,
    textBoxWidth: number,
  ];
  'open-initial-martyria-style-dialog': [];
  'update:open-sections': [value: string[]];
  update: [value: Partial<RichTextBoxElement>];
}>();

const SELECT_NONE_VALUE = '__none__';
const RUNNING_MARKER_NONE_VALUE = '__none__';

const scopedEditor = useActiveEditorForOwner(() => props.element);
const embeddedModeKeyState = useEditorCommandObservableState(
  scopedEditor,
  UPDATE_MODE_KEY_ATTRIBUTES_COMMAND,
  ['element'],
);
const isEmbeddedModeKeySelected = computed(
  () =>
    embeddedModeKeyState.isEnabled &&
    embeddedModeKeyState.properties.element != null,
);

const { selected: selectedMusicSign } = useSelectedMusicSign(
  () => props.element,
);
const isObjectSelected = computed(
  () => isEmbeddedModeKeySelected.value || selectedMusicSign.value !== null,
);

// Martyrias and tempos in the text take the place of the override, so it is
// kept out of the way unless the box already uses it. Decided once per box, so
// the section stays put while its switch is used.
const modeChangeInUse = props.element.modeChange;

function onOpenModeKeyDialog(editor: Editor, element: ModeKeyElement) {
  emit('open-mode-key-dialog', editor, element);
}

function onOpenModeKeyTextDialog(editor: Editor, element: ModeKeyElement) {
  // Every panel can be as wide as the box.
  emit('open-mode-key-text-dialog', editor, element, props.element.width);
}

const maxWidth = computed(() => Unit.toPt(props.pageSetup.innerPageWidth));
const maxHeight = computed(() => Unit.toPt(props.pageSetup.innerPageHeight));
const fallbackParagraphStyleId = computed(() =>
  getTextBoxParagraphStyleFallbackId(props.element.inline),
);
const resolvedParagraphStyle = computed(() =>
  resolveParagraphStyle(props.paragraphStyles, fallbackParagraphStyleId.value),
);

const hasFootnotes = computed(
  () => elementFootnoteIds(props.element).length > 0,
);

const multipanelLocked = computed(
  () =>
    props.element.multipanel &&
    wouldHideFootnotesWithoutMultipanel(props.element),
);

function updateElement(value: Partial<RichTextBoxElement>) {
  emit('update', value);
}

function updateBooleanProperty(
  propertyName: BooleanRichTextBoxProperty,
  value: boolean | 'indeterminate',
) {
  updateElement({
    [propertyName]: value === true,
  } as Partial<RichTextBoxElement>);
}

function updateNumberProperty(
  propertyName: NumberRichTextBoxProperty,
  value: number | null,
) {
  if (value == null) {
    return;
  }

  updateElement({
    [propertyName]: value,
  } as Partial<RichTextBoxElement>);
}

function onModeChangePhysicalNoteChanged(value: AcceptableValue) {
  if (isScaleNote(value)) {
    updateElement({
      modeChangePhysicalNote: value,
    });
  }
}

function onModeChangeScaleChanged(value: AcceptableValue) {
  if (isScale(value)) {
    updateElement({
      modeChangeScale: value,
    });
  }
}

function onModeChangeVirtualNoteChanged(value: AcceptableValue) {
  if (value === SELECT_NONE_VALUE) {
    updateElement({
      modeChangeVirtualNote: null,
    });
  } else if (isScaleNote(value)) {
    updateElement({
      modeChangeVirtualNote: value,
    });
  }
}

function onRunningMarkerRoleChanged(value: AcceptableValue) {
  updateElement({
    runningMarkerRole:
      value === RUNNING_MARKER_NONE_VALUE || value == null
        ? null
        : (value as RichTextBoxElement['runningMarkerRole']),
  });
}

function onRunningMarkerTextChanged(value: string | number) {
  const text = String(value);

  updateElement({
    runningMarkerText: text.trim() === '' ? null : text,
  });
}

function isScale(value: unknown): value is Scale {
  return (
    typeof value === 'string' && Object.values(Scale).includes(value as Scale)
  );
}

function isScaleNote(value: unknown): value is ScaleNote {
  return (
    typeof value === 'string' &&
    Object.values(ScaleNote).includes(value as ScaleNote)
  );
}
</script>
