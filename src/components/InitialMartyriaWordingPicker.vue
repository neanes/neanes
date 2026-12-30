<template>
  <Dialog v-model:open="open">
    <DialogContent
      class="grid h-[48rem] max-h-[calc(100dvh-4rem)] grid-rows-[auto_auto_minmax(min-content,1fr)_auto] overflow-y-auto sm:max-w-[60rem]"
      @escape-key-down="preventRepeatedEscape"
      @open-auto-focus="revealSelectedWording"
      @close-auto-focus="emit('close-auto-focus', $event)"
    >
      <DialogHeader>
        <DialogTitle>
          <template v-if="editingStyle == null">
            {{
              $t(($) => $.dialog.initialMartyriaStyles.addStyleTitle, { ns })
            }}
          </template>
          <template v-else>
            {{
              $t(($) => $.dialog.initialMartyriaStyles.changeWordingTitle, {
                ns,
              })
            }}
          </template>
        </DialogTitle>
        <DialogDescription>
          <template v-if="editingStyle == null">
            {{
              $t(($) => $.dialog.initialMartyriaStyles.addStyleDescription, {
                ns,
              })
            }}
          </template>
          <template v-else>
            {{
              $t(
                ($) => $.dialog.initialMartyriaStyles.changeWordingDescription,
                { ns },
              )
            }}
          </template>
        </DialogDescription>
      </DialogHeader>

      <div class="flex flex-col gap-3">
        <div class="flex flex-wrap items-center gap-3">
          <FieldLabel for="initial-martyria-picker-language" class="flex-none">
            {{ $t(($) => $.dialog.initialMartyriaStyles.language, { ns }) }}
          </FieldLabel>
          <Select :model-value="languageId" @update:model-value="setLanguage">
            <SelectTrigger id="initial-martyria-picker-language" class="w-48">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem
                v-for="id in orderedLanguageIds"
                :key="id"
                :value="id"
              >
                {{ getInitialMartyriaLanguageName(t, id) }}
              </SelectItem>
            </SelectContent>
          </Select>

          <Field
            v-if="!languageUsesGreekScript"
            orientation="horizontal"
            class="w-auto sm:ml-3"
          >
            <Switch
              id="initial-martyria-picker-transliterate"
              v-model="transliterateNoteNames"
            />
            <FieldContent>
              <FieldLabel for="initial-martyria-picker-transliterate">
                {{
                  $t(
                    ($) =>
                      $.dialog.initialMartyriaStyles.transliterateNoteNames,
                    { ns },
                  )
                }}
              </FieldLabel>
              <FieldDescription>
                {{
                  $t(
                    ($) =>
                      $.dialog.initialMartyriaStyles.transliterateNoteNamesHint,
                    { ns },
                  )
                }}
              </FieldDescription>
            </FieldContent>
          </Field>

          <!--
          Beside Transliterate, which has a description, the switch keeps to
          the top of the row so the two labels share a line.
        -->
          <Field
            orientation="horizontal"
            class="w-auto sm:ml-3"
            :class="!languageUsesGreekScript && 'self-start'"
          >
            <Switch id="initial-martyria-picker-with-sign" v-model="withSign" />
            <FieldContent>
              <FieldLabel for="initial-martyria-picker-with-sign">
                {{
                  $t(($) => $.dialog.initialMartyriaStyles.withModeSign, { ns })
                }}
              </FieldLabel>
            </FieldContent>
          </Field>
        </div>

        <section v-if="labelChoices.length > 1" class="flex flex-col gap-1.5">
          <h3 :id="labelVariantHeadingId" :class="headingClass">
            {{
              $t(($) => $.dialog.initialMartyriaStyles.labelVariantHeading, {
                ns,
              })
            }}
          </h3>
          <RadioGroup
            :model-value="labelChoiceValue"
            orientation="horizontal"
            class="flex flex-wrap gap-x-8 gap-y-2"
            :aria-labelledby="labelVariantHeadingId"
            @update:model-value="setLabelChoice"
          >
            <Field
              v-for="choice in labelChoices"
              :key="choice.value"
              orientation="horizontal"
              class="w-auto items-center"
            >
              <RadioGroupItem
                :id="`initial-martyria-picker-label-${choice.value}`"
                :value="choice.value"
              />
              <FieldLabel
                :for="`initial-martyria-picker-label-${choice.value}`"
              >
                {{ choice.label }}
              </FieldLabel>
            </Field>
          </RadioGroup>
        </section>

        <!--
          The checkbox sits beside the text rather than over its corner,
          where a long label would cover it. It stays until confirmed, so a
          font tried in the preview can be cleared again.
        -->
        <Alert
          v-if="editingStyleLanguageFont != null"
          role="status"
          class="flex items-center gap-2.5"
        >
          <PhInfo class="shrink-0" />
          <div class="flex min-w-0 flex-1 flex-col gap-0.5">
            <AlertTitle>
              {{
                $t(
                  ($) => $.dialog.initialMartyriaStyles.languageFontNoteTitle,
                  { ns },
                )
              }}
            </AlertTitle>
            <AlertDescription>
              {{
                $t(
                  ($) =>
                    $.dialog.initialMartyriaStyles.languageFontNoteDescription,
                  { ns, font: editingStyleLanguageFont },
                )
              }}
            </AlertDescription>
          </div>
          <Field orientation="horizontal" class="w-auto shrink-0">
            <Checkbox
              id="initial-martyria-picker-language-font"
              v-model="languageFontApplied"
            />
            <FieldLabel for="initial-martyria-picker-language-font">
              {{
                $t(($) => $.dialog.initialMartyriaStyles.useLanguageFont, {
                  ns,
                  font: editingStyleLanguageFont,
                })
              }}
            </FieldLabel>
          </Field>
        </Alert>
      </div>

      <!--
        The lists keep a usable height and the preview a capped one; a window
        too short for both scrolls the dialog rather than hiding the lists.
      -->
      <div
        class="grid grid-cols-2 gap-3"
        :class="
          list.offersPlagalChoice
            ? 'grid-rows-[minmax(min-content,1fr)_auto]'
            : 'grid-rows-[minmax(min-content,1fr)]'
        "
      >
        <section class="flex min-h-0 flex-col gap-1.5">
          <h3 :id="firstModeHeadingId" :class="headingClass">
            {{
              $t(($) => $.dialog.initialMartyriaStyles.firstModeHeading, {
                ns,
              })
            }}
          </h3>
          <ScrollArea :class="listScrollAreaClass">
            <div ref="firstModeList">
              <RadioGroupRoot
                :model-value="selected?.option.key"
                orientation="vertical"
                :aria-labelledby="firstModeHeadingId"
                @update:model-value="selectFirstModeOption"
              >
                <InitialMartyriaWordingRow
                  v-for="option in visibleOptions.options"
                  :key="option.key"
                  v-bind="firstModeRowProps(option)"
                  @commit="commitFirstModeOption"
                />
                <template v-if="visibleOptions.neumeFontOptions.length > 0">
                  <p :class="groupHeadingClass" aria-hidden="true">
                    {{
                      $t(($) => $.dialog.initialMartyriaStyles.neumeFontGroup, {
                        ns,
                      })
                    }}
                  </p>
                  <InitialMartyriaWordingRow
                    v-for="option in visibleOptions.neumeFontOptions"
                    :key="option.key"
                    v-bind="firstModeRowProps(option)"
                    @commit="commitFirstModeOption"
                  />
                </template>
              </RadioGroupRoot>
            </div>
          </ScrollArea>
        </section>

        <section
          v-if="list.offersPlagalChoice"
          class="flex min-h-0 flex-col gap-1.5"
        >
          <h3 :id="plagalHeadingId" :class="headingClass">
            {{
              $t(($) => $.dialog.initialMartyriaStyles.plagalHeading, { ns })
            }}
          </h3>
          <ScrollArea :class="listScrollAreaClass">
            <div ref="plagalList">
              <RadioGroupRoot
                v-if="selected != null"
                v-model="selectedKey"
                orientation="vertical"
                :aria-labelledby="plagalHeadingId"
              >
                <InitialMartyriaWordingRow
                  v-for="wording in selected.option.wordings"
                  :key="wording.key"
                  v-bind="plagalRowProps(wording)"
                  @commit="commitPlagalWording"
                />
              </RadioGroupRoot>
            </div>
          </ScrollArea>
        </section>

        <section
          class="flex min-h-0 flex-col gap-1.5"
          :class="list.offersPlagalChoice && 'col-span-2 max-h-[30dvh]'"
        >
          <h3 :id="previewHeadingId" :class="headingClass">
            {{
              $t(($) => $.dialog.initialMartyriaStyles.allModesPreview, { ns })
            }}
          </h3>
          <ScrollArea class="min-h-20 flex-1 border">
            <InitialMartyriaWordingPreview
              v-if="selected != null"
              class="p-3"
              :aria-labelledby="previewHeadingId"
              role="group"
              :base="preview.base"
              :structure="selected.wording.structure"
              :lettering="selected.wording.lettering"
              :paragraph-styles="preview.paragraphStyles"
              :page-setup="pageSetup"
              :compact="list.offersPlagalChoice"
            />
          </ScrollArea>
        </section>
      </div>

      <DialogFooter>
        <DialogClose as-child>
          <Button type="button" variant="outline">
            {{ $t(($) => $.dialog.common.cancel, { ns }) }}
          </Button>
        </DialogClose>
        <Button type="button" :disabled="!changesStyle" @click="commitSelected">
          <template v-if="editingStyle == null">
            {{ $t(($) => $.dialog.initialMartyriaStyles.addStyle, { ns }) }}
          </template>
          <template v-else>
            {{
              $t(($) => $.dialog.initialMartyriaStyles.changeWording, { ns })
            }}
          </template>
        </Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>
</template>

<script setup lang="ts">
import { PhInfo } from '@phosphor-icons/vue';
import { useTranslation } from 'i18next-vue';
import type { AcceptableValue } from 'reka-ui';
import { RadioGroupRoot } from 'reka-ui';
import { computed, nextTick, ref, useId, watch } from 'vue';

import InitialMartyriaWordingPreview from '@/components/InitialMartyriaWordingPreview.vue';
import InitialMartyriaWordingRow from '@/components/InitialMartyriaWordingRow.vue';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldLabel,
} from '@/components/ui/field';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { ScrollArea } from '@/components/ui/scroll-area';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import {
  createInitialMartyriaStyleFromWording,
  DEFAULT_INITIAL_MARTYRIA_WORDING_NAME,
  getCommonInitialMartyriaWording,
  getDefaultInitialMartyriaTransliteration,
} from '@/models/InitialMartyriaCommonWordings';
import {
  getMissingInitialMartyriaLanguageFont,
  withInitialMartyriaLanguageFont,
} from '@/models/InitialMartyriaLanguageFonts';
import {
  getInitialMartyriaLabel,
  getInitialMartyriaLabelVariants,
  usesGreekScript,
} from '@/models/InitialMartyriaLexicon';
import { getInitialMartyriaWordingKey } from '@/models/InitialMartyriaResolver';
import {
  INITIAL_MARTYRIA_LANGUAGE_IDS,
  type InitialMartyriaLabelVariant,
  type InitialMartyriaLanguageId,
  initialMartyriaLanguageIds,
  type InitialMartyriaLettering,
  type InitialMartyriaStructure,
  initialMartyriaStructureShowsModeSign,
  type InitialMartyriaStyle,
} from '@/models/InitialMartyriaStyle';
import type { PageSetup } from '@/models/PageSetup';
import type { ParagraphStyle } from '@/models/ParagraphStyle';
import { getInitialMartyriaLanguageName } from '@/utils/initialMartyriaLabels';
import { isOneOf } from '@/utils/isOneOf';
import { preventRepeatedEscape } from '@/utils/preventRepeatedEscape';

import { getSample } from './InitialMartyriaStylesDialog.shared';
import {
  buildInitialMartyriaWordingList,
  chooseInitialMartyriaFirstModeOption,
  findInitialMartyriaWording,
  findInitialMartyriaWordingReplacement,
  FIRST_MODE,
  getInitialMartyriaWordingOptionName,
  getVisibleInitialMartyriaOptions,
  type InitialMartyriaFirstModeOption,
  type InitialMartyriaOptionNameWords,
  type InitialMartyriaWordingChoice,
  PLAGAL_FIRST_MODE,
} from './InitialMartyriaWordingList';

const ns = 'dialog';

const headingClass = 'text-sm font-medium';

/*
 * A list grows from nothing rather than from its length, which a
 * percentage basis would take in a dialog whose height is not set.
 */
const listScrollAreaClass = 'min-h-40 grow basis-0 border';

const groupHeadingClass =
  'border-b bg-muted/20 px-3 py-1 text-[11px] font-medium text-muted-foreground';

/**
 * Chooses how an initial martyria reads: a language, its word for the mode
 * where it has more than one, whether its note names are transliterated,
 * and a wording. A wording is chosen by how it writes the first mode and,
 * where that leaves a choice, how it writes the plagal modes; every option
 * is a preview of what it prints. The chosen wording is shown in all eight
 * modes with their readings. A click chooses and the confirm button takes
 * the choice; double-click or Enter takes it at once.
 */
const props = defineProps<{
  paragraphStyles: ParagraphStyle[];
  pageSetup: PageSetup;
  /** The style whose wording is changed, or null to add a style. */
  editingStyle: InitialMartyriaStyle | null;
  /** The language shown first when adding a style. */
  preferredLanguageId: InitialMartyriaLanguageId;
  /** The wordings of the document's other styles. */
  usedWordingKeys: Set<string>;
}>();

const emit = defineEmits<{
  select: [
    wording: {
      structure: InitialMartyriaStructure;
      lettering: InitialMartyriaLettering;
      /** Whether the style's text takes its language's own font. */
      useLanguageFont: boolean;
    },
  ];
  'close-auto-focus': [event: Event];
}>();

const open = defineModel<boolean>('open', { required: true });

const { t } = useTranslation();

const labelVariantHeadingId = useId();
const firstModeHeadingId = useId();
const plagalHeadingId = useId();
const previewHeadingId = useId();

const languageId = ref<InitialMartyriaLanguageId>(
  INITIAL_MARTYRIA_LANGUAGE_IDS.English,
);
const labelVariant = ref<InitialMartyriaLabelVariant | undefined>();
const transliterateNoteNames = ref(false);
/** Whether the lists show the wordings that print the sign or those that do not. */
const withSign = ref(true);

const languageUsesGreekScript = computed(() =>
  usesGreekScript(languageId.value),
);

/*
 * The radio group cannot hold an absent value, so the language's usual
 * word goes by a value no variant uses.
 */
const usualLabelValue = 'usual';

/** The words the language has for the mode, each shown as itself. */
const labelChoices = computed(() =>
  [undefined, ...getInitialMartyriaLabelVariants(languageId.value)].map(
    (variant) => ({
      value: variant ?? usualLabelValue,
      label: getInitialMartyriaLabel({
        languageId: languageId.value,
        labelVariant: variant,
      }),
    }),
  ),
);

const labelChoiceValue = computed(() => labelVariant.value ?? usualLabelValue);

function setLabelChoice(value: AcceptableValue) {
  if (value === usualLabelValue) {
    labelVariant.value = undefined;
  } else if (
    isOneOf(getInitialMartyriaLabelVariants(languageId.value), value)
  ) {
    labelVariant.value = value;
  }
}

const orderedLanguageIds = computed(() => [
  props.preferredLanguageId,
  ...initialMartyriaLanguageIds.filter(
    (id) => id !== props.preferredLanguageId,
  ),
]);

function setLanguage(value: AcceptableValue) {
  const id = value as InitialMartyriaLanguageId;
  if (id === languageId.value) {
    return;
  }
  languageId.value = id;
  labelVariant.value = undefined;
  transliterateNoteNames.value = getDefaultInitialMartyriaTransliteration(id);
}

/*
 * Whether the style being changed takes its language's own font, which the
 * user asks for.
 */
const languageFontApplied = ref(false);

/** Whether the style takes its language's own font. A new style always does. */
const takesLanguageFont = computed(
  () => props.editingStyle == null || languageFontApplied.value,
);

/*
 * The font the style being changed lacks for the language shown, offered to
 * the user. Fonts are not inspected for glyphs, so the offer is worded as a
 * fix to try.
 */
const editingStyleLanguageFont = computed(() =>
  props.editingStyle == null
    ? null
    : getMissingInitialMartyriaLanguageFont(
        languageId.value,
        props.editingStyle.paragraphStyleId,
        props.paragraphStyles,
      ),
);

/*
 * Previews take the typography of the style being changed, so they show
 * what it will look like; a new style starts from the default typography.
 * Text in a language with a font of its own is set in it as it will be once
 * taken: always for a new style, and for a changed one once asked for.
 */
const preview = computed(() => {
  const base =
    props.editingStyle ??
    createInitialMartyriaStyleFromWording(
      getCommonInitialMartyriaWording(DEFAULT_INITIAL_MARTYRIA_WORDING_NAME),
      '',
    );
  if (!takesLanguageFont.value) {
    return { base, paragraphStyles: props.paragraphStyles };
  }
  const { paragraphStyleId, paragraphStyles } = withInitialMartyriaLanguageFont(
    languageId.value,
    base.paragraphStyleId,
    props.paragraphStyles,
    // The preview's paragraph style is never shown by name.
    () => '',
  );
  return { base: { ...base, paragraphStyleId }, paragraphStyles };
});

const currentKey = computed(() =>
  props.editingStyle == null
    ? null
    : getInitialMartyriaWordingKey(props.editingStyle),
);

/** Every wording of the language and mode word. */
const list = computed(() =>
  buildInitialMartyriaWordingList({
    languageId: languageId.value,
    labelVariant: labelVariant.value,
    transliterateNoteNames: transliterateNoteNames.value,
  }),
);

/** The options shown in each lettering, given the With sign switch. */
const visibleOptions = computed(() =>
  getVisibleInitialMartyriaOptions(list.value, withSign.value),
);

/** Every option a wording can be chosen from. */
const choosableOptions = computed(() => [
  ...visibleOptions.value.options,
  ...visibleOptions.value.neumeFontOptions,
]);

/** The chosen wording, starting from the style's current one. */
const selectedKey = ref<string | null>(null);

/** The chosen wording and the first-mode option it is chosen by. */
const selected = computed(() =>
  findInitialMartyriaWording(choosableOptions.value, selectedKey.value),
);

function selectFirstModeOption(value: AcceptableValue) {
  const option = choosableOptions.value.find((item) => item.key === value);
  if (option != null) {
    selectedKey.value = chooseInitialMartyriaFirstModeOption(
      option,
      selected.value?.wording ?? null,
    ).key;
  }
}

watch(choosableOptions, async (options, previousOptions) => {
  if (findInitialMartyriaWording(options, selectedKey.value) == null) {
    const previous = findInitialMartyriaWording(
      previousOptions,
      selectedKey.value,
    )?.wording;
    selectedKey.value =
      findInitialMartyriaWordingReplacement(options, previous ?? null, {
        labelVariant: labelVariant.value,
        transliterateNoteNames: transliterateNoteNames.value,
      })?.key ?? null;
  }
  await nextTick();
  revealSelectedWording();
});

const nameWords = computed<InitialMartyriaOptionNameWords>(() => ({
  sign: t(($) => $.dialog.initialMartyriaStyles.signPlaceholder, { ns }),
  neumeFont: (name) =>
    t(($) => $.dialog.initialMartyriaStyles.neumeFontOptionName, {
      ns,
      name,
    }),
}));

const firstModeSample = getSample(FIRST_MODE);

const plagalSample = getSample(PLAGAL_FIRST_MODE);

function isInUse(key: string) {
  return key !== currentKey.value && props.usedWordingKeys.has(key);
}

function rowProps(wording: InitialMartyriaWordingChoice) {
  return {
    base: preview.value.base,
    structure: wording.structure,
    lettering: wording.lettering,
    paragraphStyles: preview.value.paragraphStyles,
    pageSetup: props.pageSetup,
  };
}

/*
 * A first-mode option previews the first mode, which all its wordings
 * write alike, and is in use where any of them is.
 */
function firstModeRowProps(option: InitialMartyriaFirstModeOption) {
  const wording = option.wordings[0];
  return {
    ...rowProps(wording),
    value: option.key,
    sample: firstModeSample,
    name: getInitialMartyriaWordingOptionName(
      wording,
      FIRST_MODE,
      nameWords.value,
    ),
    inUse: option.wordings.some((item) => isInUse(item.key)),
  };
}

function plagalRowProps(wording: InitialMartyriaWordingChoice) {
  return {
    ...rowProps(wording),
    value: wording.key,
    sample: plagalSample,
    name: getInitialMartyriaWordingOptionName(
      wording,
      PLAGAL_FIRST_MODE,
      nameWords.value,
    ),
    inUse: isInUse(wording.key),
  };
}

const firstModeList = ref<HTMLElement | null>(null);
const plagalList = ref<HTMLElement | null>(null);

/*
 * Shows each list's chosen option, which may be far down a long list.
 * Changing a wording opens on the style's current options; a new list is
 * shown at its chosen option rather than wherever the last one was.
 */
function revealSelectedWording() {
  for (const container of [firstModeList.value, plagalList.value]) {
    const checked = container?.querySelector('[data-state="checked"]');
    if (checked != null) {
      checked.scrollIntoView({ block: 'nearest' });
    } else {
      container?.closest('[data-reka-scroll-area-viewport]')?.scrollTo(0, 0);
    }
  }
}

/*
 * Double-click or Enter on an option chooses it and takes the choice. Enter
 * goes to the focused option, which Home, End and Page keys move to without
 * checking, so the option is chosen from its own value rather than taken
 * from the current choice.
 */
function commitFirstModeOption(value: string) {
  selectFirstModeOption(value);
  commitSelected();
}

function commitPlagalWording(value: string) {
  selectedKey.value = value;
  commitSelected();
}

/*
 * Whether taking the chosen wording changes the style: it is another
 * wording, or the style takes its language's font.
 */
const changesStyle = computed(
  () =>
    selected.value != null &&
    (selected.value.wording.key !== currentKey.value ||
      (languageFontApplied.value && editingStyleLanguageFont.value != null)),
);

/*
 * Only the first choice after the picker opens counts: the options stay
 * clickable while the dialog animates closed. Taking the style's current
 * wording changes nothing.
 */
function commitSelected() {
  const wording = selected.value?.wording;
  if (!open.value || wording == null) {
    return;
  }
  if (changesStyle.value) {
    emit('select', {
      structure: wording.structure,
      lettering: wording.lettering,
      useLanguageFont: takesLanguageFont.value,
    });
  }
  open.value = false;
}

/*
 * Each opening starts from the style being changed, with its wording chosen
 * in both lists, or from the preferred language with its usual word and
 * transliteration, with its first option chosen.
 */
watch(
  open,
  (value) => {
    if (!value) {
      return;
    }
    const style = props.editingStyle;
    languageFontApplied.value = false;
    languageId.value = style?.structure.languageId ?? props.preferredLanguageId;
    labelVariant.value = style?.structure.labelVariant;
    transliterateNoteNames.value =
      style?.structure.transliterateNoteNames ??
      getDefaultInitialMartyriaTransliteration(languageId.value);
    withSign.value =
      style == null || initialMartyriaStructureShowsModeSign(style.structure);
    selectedKey.value =
      findInitialMartyriaWording(choosableOptions.value, currentKey.value) !=
      null
        ? currentKey.value
        : (findInitialMartyriaWordingReplacement(choosableOptions.value, null, {
            labelVariant: labelVariant.value,
            transliterateNoteNames: transliterateNoteNames.value,
          })?.key ?? null);
  },
  { immediate: true },
);
</script>
