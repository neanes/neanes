<template>
  <div ref="toolbarRoot" class="chrome-toolbar">
    <Toolbar class="chrome-toolbar-row" loop>
      <AppTooltip :tooltip="$t(($) => $.menu.edit.undo, { ns: 'menu' })">
        <ToolbarButton
          variant="secondary"
          class="chrome-button"
          :disabled="!isCommandEnabled('undo')"
          data-testid="rich-text-undo"
          @mousedown.prevent
          @click="runCommand('undo')"
        >
          <PhArrowCounterClockwise class="size-4" />
        </ToolbarButton>
      </AppTooltip>
      <AppTooltip :tooltip="$t(($) => $.menu.edit.redo, { ns: 'menu' })">
        <ToolbarButton
          variant="secondary"
          class="chrome-button"
          :disabled="!isCommandEnabled('redo')"
          data-testid="rich-text-redo"
          @mousedown.prevent
          @click="runCommand('redo')"
        >
          <PhArrowClockwise class="size-4" />
        </ToolbarButton>
      </AppTooltip>
      <ToolbarSeparator />
      <ParagraphStyleSelect
        trigger-class="w-48"
        :model-value="paragraphStyleValue"
        :paragraph-styles="paragraphStyles"
        :disabled="!isCommandEnabled('style')"
        :disabled-style-ids="disabledParagraphStyleIds"
        show-none-option
        :show-mixed-option="paragraphStyleValue === PARAGRAPH_STYLE_MIXED_VALUE"
        rich-text-portal
        @update:model-value="onParagraphStyleChanged"
        @update:open="
          $event
            ? beginSelectionGuard(element)
            : endSelectionGuard(element, { refocus: true })
        "
      />
      <ToolbarSeparator />
      <FontCombobox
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
        @update:open="
          $event
            ? beginSelectionGuard(element)
            : endSelectionGuard(element, { refocus: true })
        "
      />
      <FontStyleSelect
        class="w-40"
        :model-value="fontStyleValue"
        :font-family="fontStyleFamilyValue"
        :options="fontStyleOptions"
        :disabled="fontStyleDisabled"
        rich-text-portal
        @update:model-value="onFontStyleChanged"
        @update:open="
          $event
            ? beginSelectionGuard(element)
            : endSelectionGuard(element, { refocus: true })
        "
      />
      <InputFontSize
        id="toolbar-rich-text-font-size"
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
      <ToolbarSeparator />
      <ToolbarToggleGroup
        type="multiple"
        variant="outline"
        :model-value="fontStyleValues"
        @update:model-value="onFontStyleValuesChanged"
      >
        <AppTooltip
          :tooltip="$t(($) => $.dialog.pageSetup.bold, { ns: 'dialog' })"
        >
          <ToolbarToggleItem
            value="bold"
            class="chrome-button"
            :disabled="!isStyleToggleEnabled('bold')"
            @mousedown.prevent
          >
            <PhTextB class="size-4" />
          </ToolbarToggleItem>
        </AppTooltip>
        <AppTooltip
          :tooltip="$t(($) => $.dialog.pageSetup.italic, { ns: 'dialog' })"
        >
          <ToolbarToggleItem
            value="italic"
            class="chrome-button"
            :disabled="!isStyleToggleEnabled('italic')"
            @mousedown.prevent
          >
            <PhTextItalic class="size-4" />
          </ToolbarToggleItem>
        </AppTooltip>
      </ToolbarToggleGroup>
      <ToolbarToggleGroup
        type="single"
        variant="outline"
        :model-value="textDecorationValues[0]"
        @update:model-value="onTextDecorationValuesChanged"
      >
        <AppTooltip
          :tooltip="
            $t(($) => $.toolbar.richTextBox.underline, { ns: 'toolbar' })
          "
        >
          <ToolbarToggleItem
            value="underline"
            class="chrome-button"
            :disabled="!isStyleToggleEnabled('underline')"
            @mousedown.prevent
          >
            <PhTextUnderline class="size-4" />
          </ToolbarToggleItem>
        </AppTooltip>
      </ToolbarToggleGroup>
      <ToolbarSeparator />
      <ToolbarToggleGroup
        type="single"
        variant="outline"
        :model-value="alignmentValue"
        @update:model-value="onAlignmentChanged"
      >
        <AppTooltip
          :tooltip="$t(($) => $.toolbar.common.alignLeft, { ns: 'toolbar' })"
        >
          <ToolbarToggleItem
            value="left"
            class="chrome-button"
            :disabled="!isCommandEnabled('alignment')"
            @mousedown.prevent
          >
            <PhTextAlignLeft class="size-4" />
          </ToolbarToggleItem>
        </AppTooltip>
        <AppTooltip
          :tooltip="$t(($) => $.toolbar.common.alignCenter, { ns: 'toolbar' })"
        >
          <ToolbarToggleItem
            value="center"
            class="chrome-button"
            :disabled="!isCommandEnabled('alignment')"
            @mousedown.prevent
          >
            <PhTextAlignCenter class="size-4" />
          </ToolbarToggleItem>
        </AppTooltip>
        <AppTooltip
          :tooltip="$t(($) => $.toolbar.common.alignRight, { ns: 'toolbar' })"
        >
          <ToolbarToggleItem
            value="right"
            class="chrome-button"
            :disabled="!isCommandEnabled('alignment')"
            @mousedown.prevent
          >
            <PhTextAlignRight class="size-4" />
          </ToolbarToggleItem>
        </AppTooltip>
        <AppTooltip
          :tooltip="$t(($) => $.toolbar.common.alignJustify, { ns: 'toolbar' })"
        >
          <ToolbarToggleItem
            value="justify"
            class="chrome-button"
            :disabled="!isCommandEnabled('alignment')"
            @mousedown.prevent
          >
            <PhTextAlignJustify class="size-4" />
          </ToolbarToggleItem>
        </AppTooltip>
      </ToolbarToggleGroup>
      <ToolbarSeparator />
      <AppTooltip
        :tooltip="$t(($) => $.toolbar.richTextBox.outdent, { ns: 'toolbar' })"
      >
        <ToolbarButton
          variant="secondary"
          class="chrome-button"
          :disabled="!isCommandEnabled('outdent')"
          @mousedown.prevent
          @click="runCommand('outdent')"
        >
          <PhTextOutdent class="size-4" />
        </ToolbarButton>
      </AppTooltip>
      <AppTooltip
        :tooltip="$t(($) => $.toolbar.richTextBox.indent, { ns: 'toolbar' })"
      >
        <ToolbarButton
          variant="secondary"
          class="chrome-button"
          :disabled="!isCommandEnabled('indent')"
          @mousedown.prevent
          @click="runCommand('indent')"
        >
          <PhTextIndent class="size-4" />
        </ToolbarButton>
      </AppTooltip>
      <ToolbarSeparator />
      <AppTooltip
        :tooltip="
          $t(($) => $.toolbar.common.clearFormatting, {
            ns: 'toolbar',
          })
        "
      >
        <ToolbarButton
          variant="secondary"
          class="chrome-button"
          :disabled="!isCommandEnabled('removeFormat')"
          @mousedown.prevent
          @click="onClearFormatting"
        >
          <PhTextTSlash class="size-4" />
        </ToolbarButton>
      </AppTooltip>
      <ToolbarSeparator />
      <template v-if="musicSigns">
        <AppTooltip
          :tooltip="
            $t(($) => $.toolbar.richTextBox.insertMartyria, { ns: 'toolbar' })
          "
        >
          <ToolbarButton
            variant="secondary"
            class="chrome-button"
            data-testid="insert-rich-text-martyria"
            :disabled="!isCommandEnabled(INSERT_MUSIC_SIGN_COMMAND)"
            @mousedown.prevent
            @click="insertMusicSign({ kind: 'martyria', auto: true })"
          >
            <span
              class="martyria-toolbar-glyph text-destructive"
              :style="neumeGlyphStyle"
              >&#xe139;&#xe152;</span
            >
          </ToolbarButton>
        </AppTooltip>
        <!-- Keeps the focus in the text while the menu is open. -->
        <div data-testid="insert-rich-text-tempo" @mousedown.prevent>
          <ButtonWithMenu
            img-size="28px"
            :disabled="!isCommandEnabled(INSERT_MUSIC_SIGN_COMMAND)"
            :options="tempoMenuOptions"
            :tooltip="
              $t(($) => $.toolbar.richTextBox.insertTempo, { ns: 'toolbar' })
            "
            @select="insertTempo"
          />
        </div>
      </template>
      <AppTooltip
        v-if="element.elementType === ElementType.RichTextBox"
        :tooltip="
          $t(($) => $.toolbar.main.insertInitialMartyria, { ns: 'toolbar' })
        "
      >
        <ToolbarButton
          variant="secondary"
          class="chrome-button"
          :disabled="!isCommandEnabled(INSERT_MODE_KEY_COMMAND)"
          @mousedown.prevent
          @click="openModeKeyDialog"
        >
          <span
            class="inline-grid size-4 place-items-center font-['Source_Serif'] text-sm leading-none text-destructive"
            aria-hidden="true"
          >
            Ηχ
          </span>
        </ToolbarButton>
      </AppTooltip>
      <Popover
        :open="neumePopoverOpen"
        @update:open="neumePopoverOpen = $event"
      >
        <PopoverTrigger as-child>
          <ToolbarButton
            variant="secondary"
            class="chrome-button"
            :disabled="!isCommandEnabled(INSERT_NEUME_COMMAND)"
            :aria-label="
              $t(($) => $.toolbar.richTextBox.insertSymbol, { ns: 'toolbar' })
            "
            :title="
              $t(($) => $.toolbar.richTextBox.insertSymbol, { ns: 'toolbar' })
            "
            @mousedown.prevent
          >
            <span class="neume-toolbar-glyph" :style="neumeGlyphStyle"
              >&#xe000;</span
            >
          </ToolbarButton>
        </PopoverTrigger>
        <RichTextPopoverContent
          align="start"
          class="w-[380px] p-2"
          @close-auto-focus.prevent
        >
          <div class="grid gap-2">
            <p class="text-xs text-muted-foreground">
              {{
                $t(($) => $.toolbar.richTextBox.symbolsDescription, {
                  ns: 'toolbar',
                })
              }}
            </p>
            <div class="grid grid-cols-2 gap-1">
              <Button
                type="button"
                variant="outline"
                class="h-10"
                @mousedown.prevent
                @click="insertMartyria"
              >
                <span class="martyria-toolbar-glyph" :style="neumeGlyphStyle"
                  >&#xe139;&#xe152;</span
                >
                {{ $t(($) => $.toolbar.main.martyria, { ns: 'toolbar' }) }}
              </Button>
              <Button
                type="button"
                variant="outline"
                class="h-10"
                @mousedown.prevent
                @click="insertPlagal"
              >
                <span class="plagal-toolbar-glyph">&pi;&lambda;</span>
                {{ $t(($) => $.toolbar.richTextBox.plagal, { ns: 'toolbar' }) }}
              </Button>
            </div>
            <Select
              v-if="characterBlockOptions.length > 1"
              :model-value="selectedCharacterBlockName"
              @update:model-value="onCharacterBlockChanged"
            >
              <SelectTrigger class="w-full">
                <SelectValue />
              </SelectTrigger>
              <RichTextSelectContent>
                <SelectGroup>
                  <SelectItem
                    v-for="block in characterBlockOptions"
                    :key="block.name"
                    :value="block.name"
                  >
                    {{ block.name }}
                  </SelectItem>
                </SelectGroup>
              </RichTextSelectContent>
            </Select>

            <div class="neume-grid">
              <Button
                v-for="character in neumeCharacters"
                :key="character.neume"
                type="button"
                variant="outline"
                size="icon"
                class="neume-grid-button"
                :disabled="!isCommandEnabled(INSERT_NEUME_COMMAND)"
                @mousedown.prevent
                @click="insertSingleNeume(character.neume)"
              >
                <span
                  class="neume-grid-glyph"
                  :class="{ salt: character.salt != null }"
                  :style="neumeGlyphStyle"
                >
                  {{ character.label }}
                </span>
              </Button>
            </div>
          </div>
        </RichTextPopoverContent>
      </Popover>
      <ToolbarSeparator />
      <RichTextToolbarItem name="bulletedList" :owner="element" />
      <RichTextToolbarItem name="numberedList" :owner="element" />
      <RichTextToolbarItem name="link" :owner="element" />
      <AppTooltip
        v-if="isCommandEnabled('insertFootnote')"
        :tooltip="$t(($) => $.menu.footnotes.insert, { ns: 'menu' })"
      >
        <ToolbarButton
          variant="secondary"
          class="chrome-button"
          data-testid="insert-rich-text-footnote"
          :aria-label="$t(($) => $.menu.footnotes.insert, { ns: 'menu' })"
          @mousedown.prevent
          @click="runCommand('insertFootnote')"
        >
          <svg
            class="size-4"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="1.65"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
            focusable="false"
          >
            <path d="M10 4l2-2v8m-2 0h4M3 14h18M3 19h12" />
          </svg>
        </ToolbarButton>
      </AppTooltip>
      <RichTextToolbarItem name="horizontalLine" :owner="element" />
      <RichTextToolbarItem name="uploadImage" :owner="element" />
      <RichTextToolbarItem name="insertTable" :owner="element" />
      <ToolbarSeparator />
      <RichTextToolbarItem name="findAndReplace" :owner="element" />
    </Toolbar>
  </div>
</template>

<script setup lang="ts">
import {
  PhArrowClockwise,
  PhArrowCounterClockwise,
  PhTextAlignCenter,
  PhTextAlignJustify,
  PhTextAlignLeft,
  PhTextAlignRight,
  PhTextB,
  PhTextIndent,
  PhTextItalic,
  PhTextOutdent,
  PhTextTSlash,
  PhTextUnderline,
} from '@phosphor-icons/vue';
import type { Editor } from 'ckeditor5';
import type { PropType } from 'vue';
import { computed, ref } from 'vue';

import { INSERT_MODE_KEY_COMMAND } from '@/ckeditor-plugins/insertmodekey/insertmodekeycommand';
import {
  INSERT_NEUME_COMMAND,
  type InsertNeumeCommandParams,
} from '@/ckeditor-plugins/insertneume/insertneumecommand';
import {
  INSERT_NEUME_CHARACTER_BLOCKS,
  INSERT_NEUME_DEFAULT_ATTRIBUTES,
  INSERT_NEUME_DEFAULT_ATTRIBUTES_MARTYRIA,
  type InsertNeumeAttributes,
  type InsertNeumeAttributeSet,
} from '@/ckeditor-plugins/insertneume/insertneumeutil';
import { INSERT_MUSIC_SIGN_COMMAND } from '@/ckeditor-plugins/musicsign/insertmusicsigncommand';
import type { MusicSignData } from '@/ckeditor-plugins/musicsign/musicsigndata';
import AppTooltip from '@/components/AppTooltip.vue';
import ButtonWithMenu from '@/components/ButtonWithMenu.vue';
import FontCombobox from '@/components/FontCombobox.vue';
import FontStyleSelect from '@/components/FontStyleSelect.vue';
import InputFontSize from '@/components/InputFontSize.vue';
import ParagraphStyleSelect from '@/components/ParagraphStyleSelect.vue';
import RichTextPopoverContent from '@/components/RichTextPopoverContent.vue';
import RichTextSelectContent from '@/components/RichTextSelectContent.vue';
import RichTextToolbarItem from '@/components/RichTextToolbarItem.vue';
import { tempoMenuOptions } from '@/components/tempoMenuOptions';
import { Button } from '@/components/ui/button';
import { Popover, PopoverTrigger } from '@/components/ui/popover';
import {
  Select,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Toolbar,
  ToolbarButton,
  ToolbarSeparator,
  ToolbarToggleGroup,
  ToolbarToggleItem,
} from '@/components/ui/toolbar';
import { useDefaultBpm } from '@/composables/useDefaultBpm';
import { useActiveEditorForOwner } from '@/composables/useRichTextEditorRegistry';
import {
  attachFocusZone,
  beginSelectionGuard,
  endSelectionGuard,
} from '@/composables/useRichTextSelectionGuard';
import {
  PARAGRAPH_STYLE_MIXED_VALUE,
  useRichTextStyleCommands,
} from '@/composables/useRichTextStyleCommands';
import {
  type AnnotationElement,
  ElementType,
  type RichTextBoxElement,
} from '@/models/Element';
import type { Neume, TempoSign } from '@/models/Neumes';
import { Note, RootSign } from '@/models/Neumes';
import type { PageSetup } from '@/models/PageSetup';
import type {
  ParagraphStyle,
  ResolvedParagraphStyle,
} from '@/models/ParagraphStyle';
import { NeumeMappingService } from '@/services/NeumeMappingService';
import { TextMeasurementService } from '@/services/TextMeasurementService';
import { RICH_TEXT_DEFAULT_FONT_FAMILY } from '@/utils/fontConstants';

const EXTRA_COMMAND_NAMES = [
  'undo',
  'redo',
  'outdent',
  'indent',
  'removeFormat',
  INSERT_MODE_KEY_COMMAND,
  INSERT_NEUME_COMMAND,
  INSERT_MUSIC_SIGN_COMMAND,
  'insertFootnote',
];

const props = defineProps({
  element: {
    type: Object as PropType<RichTextBoxElement | AnnotationElement>,
    required: true,
  },
  pageSetup: {
    type: Object as PropType<PageSetup>,
    required: true,
  },
  fonts: {
    type: Array as PropType<string[]>,
    required: true,
  },
  paragraphStyles: {
    type: Array as PropType<ParagraphStyle[]>,
    required: true,
  },
  fallbackParagraphStyle: {
    type: Object as PropType<ResolvedParagraphStyle>,
    required: true,
  },
  /** Offers martyrias and tempos, for text that has a place in the music. */
  musicSigns: Boolean,
});

const emit = defineEmits<{
  'open-mode-key-dialog': [editor: Editor, fontSize: number];
}>();

const {
  paragraphStyleValue,
  resolvedActiveParagraphStyle,
  fontFamilyValue,
  fontFamilyOptions,
  fontStyleValue,
  fontStyleFamilyValue,
  fontStyleOptions,
  fontStyleDisabled,
  fontStyleValues,
  textDecorationValues,
  fontSizeValue,
  fontSizePlaceholder,
  alignmentValue,
  isCommandEnabled,
  isStyleToggleEnabled,
  disabledParagraphStyleIds,
  runCommand,
  onFontFamilyChanged,
  onFontStyleChanged,
  onFontSizeChanged,
  onFontStyleValuesChanged,
  onTextDecorationValuesChanged,
  onAlignmentChanged,
  onParagraphStyleChanged,
  onClearFormatting,
} = useRichTextStyleCommands(props, EXTRA_COMMAND_NAMES);

const getDefaultBpm = useDefaultBpm();
const scopedEditor = useActiveEditorForOwner(() => props.element);

function openModeKeyDialog() {
  const editor = scopedEditor.value;

  if (editor != null) {
    emit(
      'open-mode-key-dialog',
      editor,
      fontSizeValue.value ?? resolvedActiveParagraphStyle.value.fontSize,
    );
  }
}

// Keep the editor logically focused while focus is in the toolbar or the
// shared dropdown portal, and show the selection marker while a styling control
// is engaged.
const toolbarRoot = ref<HTMLElement | null>(null);
attachFocusZone(() => props.element, toolbarRoot);

const neumePopoverOpen = ref(false);
const characterBlockOptions = INSERT_NEUME_CHARACTER_BLOCKS;
const initialCharacterBlock = characterBlockOptions[0];
const selectedCharacterBlockName = ref(initialCharacterBlock.name);

const selectedCharacterBlock = computed(
  () =>
    characterBlockOptions.find(
      (block) => block.name === selectedCharacterBlockName.value,
    ) ?? initialCharacterBlock,
);

const neumeCharacters = computed(() => {
  return selectedCharacterBlock.value.neumes.map((neume) => {
    const mapping = NeumeMappingService.getMapping(neume);

    return {
      label: mapping.text,
      salt: mapping.salt,
      neume,
    };
  });
});

const neumeGlyphStyle = computed(() => ({
  fontFamily: props.pageSetup.neumeDefaultFontFamily,
}));

function onCharacterBlockChanged(value: unknown) {
  if (typeof value === 'string') {
    selectedCharacterBlockName.value = value;
  }
}

function insertMusicSign(sign: MusicSignData) {
  runCommand(INSERT_MUSIC_SIGN_COMMAND, sign);
}

function insertTempo(neume: TempoSign) {
  insertMusicSign({ kind: 'tempo', neume, bpm: getDefaultBpm(neume) });
}

function insertSingleNeume(neume: Neume) {
  const defaultAttributes = getDefaultAttributesForNeume(neume);
  const args: InsertNeumeCommandParams = {
    neumeType: 'single',
    neume,
    ...defaultAttributes,
  };

  runCommand(INSERT_NEUME_COMMAND, args);
  neumePopoverOpen.value = false;
}

function insertMartyria() {
  const defaultAttributes = getDefaultMartyriaAttributes();

  runCommand(INSERT_NEUME_COMMAND, {
    neumeType: 'martyria',
    martyriaNote: Note.Pa,
    martyriaRootSign: RootSign.Alpha,
    ...defaultAttributes,
  } as InsertNeumeCommandParams);
  neumePopoverOpen.value = false;
}

function insertPlagal() {
  const neumeFont = getInsertNeumeConfigValue(
    'insertNeume.defaultFontFamily',
    props.fallbackParagraphStyle.fontFamily,
  );

  const piHeight = TextMeasurementService.getTextHeight(
    '\u03c0',
    `12px "${neumeFont}"`,
  );
  const fontHeight = TextMeasurementService.getFontHeight(
    `12px "${neumeFont}"`,
  );
  const adjustment = 0.2;
  const neumeLineHeight =
    fontHeight > 0 ? piHeight / fontHeight + adjustment : 1;

  runCommand(INSERT_NEUME_COMMAND, {
    neumeType: 'plagal',
    neumeFontSize: 1,
    neumeLineHeight,
  } as InsertNeumeCommandParams);
  neumePopoverOpen.value = false;
}

function getDefaultAttributesForNeume(neume: Neume) {
  const defaultAttributesConfig = getInsertNeumeConfigValue(
    'insertNeume.defaultAttributes',
    INSERT_NEUME_DEFAULT_ATTRIBUTES,
  );
  const neumeFont = getInsertNeumeConfigValue(
    'insertNeume.neumeDefaultFontFamily',
    props.pageSetup.neumeDefaultFontFamily,
  );
  const defaultAttributeSet = defaultAttributesConfig[neumeFont] as
    InsertNeumeAttributeSet[] | undefined;

  return defaultAttributeSet?.find((x) => x.neume === neume)?.attributes ?? {};
}

function getDefaultMartyriaAttributes() {
  const defaultAttributesConfig = getInsertNeumeConfigValue(
    'insertNeume.defaultAttributesMartyria',
    INSERT_NEUME_DEFAULT_ATTRIBUTES_MARTYRIA,
  );
  const neumeFont = getInsertNeumeConfigValue(
    'insertNeume.neumeDefaultFontFamily',
    props.pageSetup.neumeDefaultFontFamily,
  );

  return (defaultAttributesConfig[neumeFont] ??
    {}) as Partial<InsertNeumeAttributes>;
}

function getInsertNeumeConfigValue<T>(path: string, fallback: T) {
  return (scopedEditor.value?.config.get(path) as T | undefined) ?? fallback;
}
</script>

<style scoped>
.neume-toolbar-glyph,
.martyria-toolbar-glyph {
  font-size: 16pt;
  line-height: 1;
}

.martyria-toolbar-glyph {
  position: relative;
  top: -0.32em;
}

.plagal-toolbar-glyph {
  font-family: 'Source Serif', serif;
  font-size: 13px;
  line-height: 1;
}

.neume-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(40px, 1fr));
  gap: 4px;
  max-height: 300px;
  overflow: auto;
}

.neume-grid-button {
  height: 40px;
  width: 100%;
  overflow: visible;
}

.neume-grid-glyph {
  font-size: 16pt;
  line-height: 1;
}

.neume-grid-glyph.salt {
  font-feature-settings: 'salt';
}
</style>
