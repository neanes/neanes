<template>
  <Dialog v-model:open="open">
    <DialogContent
      class="h-[42rem] max-h-[calc(100dvh-2rem)] grid-rows-[auto_minmax(0,1fr)_auto_auto] overflow-hidden sm:max-w-3xl"
      @escape-key-down="preventRepeatedEscape"
    >
      <DialogHeader>
        <DialogTitle>
          {{ $t(($) => $.dialog.pageSetup.root, { ns: 'dialog' }) }}
        </DialogTitle>
        <DialogDescription>
          {{ $t(($) => $.dialog.pageSetup.description, { ns: 'dialog' }) }}
        </DialogDescription>
      </DialogHeader>

      <form
        id="page-setup-form"
        class="contents"
        @submit.prevent="updatePageSetup"
      >
        <Tabs
          default-value="pageSize"
          orientation="vertical"
          class="grid min-h-0 grid-rows-[auto_minmax(0,1fr)] gap-4 overflow-hidden sm:grid-cols-[13rem_minmax(0,1fr)] sm:grid-rows-[minmax(0,1fr)]"
        >
          <ScrollArea class="col-start-1 row-start-1 min-h-0">
            <TabsList
              class="h-auto w-full flex-col items-stretch justify-start p-1"
            >
              <TabsTrigger
                v-for="section in sections"
                :key="section.value"
                :value="section.value"
                class="min-h-9 w-full flex-none justify-start whitespace-normal text-left"
              >
                <span
                  v-if="section.value === 'neumes'"
                  class="inline-grid size-4 shrink-0 place-items-center font-['Neanes'] text-[0.75rem] leading-none"
                  aria-hidden="true"
                >
                  {{ isonIcon }}
                </span>
                <component :is="section.icon" v-else />
                {{ $t(section.labelSelector, { ns: 'dialog' }) }}
              </TabsTrigger>
            </TabsList>
          </ScrollArea>

          <TabsContent
            v-for="section in sections"
            :key="section.value"
            :value="section.value"
            class="col-start-1 row-start-2 min-h-0 min-w-0 overflow-hidden sm:col-start-2 sm:row-start-1"
          >
            <ScrollArea class="h-full min-h-0 border">
              <FieldGroup class="p-4">
                <template v-if="section.value === 'pageSize'">
                  <Field orientation="horizontal">
                    <FieldLabel for="page-setup-dialog-paper-size">
                      {{
                        $t(($) => $.dialog.pageSetup.paperSize, {
                          ns: 'dialog',
                        })
                      }}
                    </FieldLabel>
                    <Select v-model="pageSize">
                      <SelectTrigger id="page-setup-dialog-paper-size">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectGroup>
                          <SelectItem
                            v-for="size in pageSizes"
                            :key="size.name"
                            :value="size.name"
                          >
                            {{ size.name }}
                          </SelectItem>
                        </SelectGroup>
                      </SelectContent>
                    </Select>
                  </Field>

                  <FieldGroup
                    v-if="form.pageSize === 'Custom'"
                    class="grid gap-4 sm:grid-cols-2"
                  >
                    <Field orientation="horizontal">
                      <FieldLabel for="page-setup-dialog-custom-width">
                        {{
                          $t(($) => $.dialog.pageSetup.width, {
                            ns: 'dialog',
                          })
                        }}
                      </FieldLabel>
                      <div class="flex items-center gap-2">
                        <InputUnit
                          id="page-setup-dialog-custom-width"
                          v-model="form.pageWidthCustom"
                          :unit="form.pageSizeUnit"
                          :min="1"
                          :max="10000"
                          :step="marginStep"
                          :format-options="fraction2FormatOptions"
                          @update:model-value="updatePageSize"
                        />
                        <span class="text-xs text-muted-foreground">
                          {{ $t(marginUnitLabel!, { ns: 'dialog' }) }}
                        </span>
                      </div>
                    </Field>

                    <Field orientation="horizontal">
                      <FieldLabel for="page-setup-dialog-custom-height">
                        {{
                          $t(($) => $.dialog.pageSetup.height, {
                            ns: 'dialog',
                          })
                        }}
                      </FieldLabel>
                      <div class="flex items-center gap-2">
                        <InputUnit
                          id="page-setup-dialog-custom-height"
                          v-model="form.pageHeightCustom"
                          :unit="form.pageSizeUnit"
                          :min="1"
                          :max="10000"
                          :step="marginStep"
                          :format-options="fraction2FormatOptions"
                          @update:model-value="updatePageSize"
                        />
                        <span class="text-xs text-muted-foreground">
                          {{ $t(marginUnitLabel!, { ns: 'dialog' }) }}
                        </span>
                      </div>
                    </Field>
                  </FieldGroup>

                  <Field orientation="horizontal">
                    <FieldLabel>
                      {{
                        $t(($) => $.dialog.pageSetup.orientation, {
                          ns: 'dialog',
                        })
                      }}
                    </FieldLabel>
                    <ToggleGroup
                      v-model="orientation"
                      type="single"
                      variant="outline"
                    >
                      <ToggleGroupItem value="portrait">
                        {{
                          $t(($) => $.dialog.pageSetup.portrait, {
                            ns: 'dialog',
                          })
                        }}
                      </ToggleGroupItem>
                      <ToggleGroupItem value="landscape">
                        {{
                          $t(($) => $.dialog.pageSetup.landscape, {
                            ns: 'dialog',
                          })
                        }}
                      </ToggleGroupItem>
                    </ToggleGroup>
                  </Field>

                  <Field orientation="horizontal">
                    <FieldContent>
                      <FieldLabel for="page-setup-dialog-unit">
                        {{
                          $t(($) => $.dialog.pageSetup.unit, { ns: 'dialog' })
                        }}
                      </FieldLabel>
                      <FieldDescription>
                        {{
                          $t(($) => $.dialog.pageSetup.unitDescription, {
                            ns: 'dialog',
                          })
                        }}
                      </FieldDescription>
                    </FieldContent>
                    <Select v-model="form.pageSizeUnit">
                      <SelectTrigger id="page-setup-dialog-unit">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectGroup>
                          <SelectItem
                            v-for="unit in pageSizeUnitOptions"
                            :key="unit.value"
                            :value="unit.value"
                          >
                            {{ $t(unit.labelSelector, { ns: 'dialog' }) }}
                          </SelectItem>
                        </SelectGroup>
                      </SelectContent>
                    </Select>
                  </Field>
                </template>

                <template v-else-if="section.value === 'margins'">
                  <Field orientation="horizontal">
                    <Checkbox
                      id="page-setup-dialog-facing-pages"
                      :model-value="form.facingPages"
                      @update:model-value="updateFacingPages"
                    />
                    <FieldContent>
                      <FieldLabel for="page-setup-dialog-facing-pages">
                        {{
                          $t(($) => $.dialog.pageSetup.facingPages, {
                            ns: 'dialog',
                          })
                        }}
                      </FieldLabel>
                    </FieldContent>
                  </Field>
                  <Field v-if="form.facingPages" orientation="horizontal">
                    <FieldContent>
                      <FieldLabel for="page-setup-dialog-page-layout-direction">
                        {{
                          $t(($) => $.dialog.pageSetup.direction, {
                            ns: 'dialog',
                          })
                        }}
                      </FieldLabel>
                      <FieldDescription>
                        {{
                          $t(($) => $.dialog.pageSetup.directionDescription, {
                            ns: 'dialog',
                          })
                        }}
                      </FieldDescription>
                    </FieldContent>
                    <Select v-model="form.direction">
                      <SelectTrigger
                        id="page-setup-dialog-page-layout-direction"
                      >
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectGroup>
                          <SelectItem
                            v-for="[
                              direction,
                              labelSelector,
                            ] in directionOptions"
                            :key="direction"
                            :value="direction"
                          >
                            {{ $t(labelSelector, { ns: 'dialog' }) }}
                          </SelectItem>
                        </SelectGroup>
                      </SelectContent>
                    </Select>
                  </Field>
                  <Field
                    v-for="row in marginRows"
                    :key="row.id"
                    orientation="horizontal"
                  >
                    <FieldLabel :for="row.id">
                      {{
                        $t(row.labelSelector(form.facingPages), {
                          ns: 'dialog',
                        })
                      }}
                    </FieldLabel>
                    <div class="flex items-center gap-2">
                      <InputUnit
                        :id="row.id"
                        :model-value="form[row.modelKey]"
                        :unit="form.pageSizeUnit"
                        :min="0"
                        :max="row.max.value"
                        :step="marginStep"
                        :format-options="fraction2FormatOptions"
                        @update:model-value="row.update"
                      />
                      <span class="text-xs text-muted-foreground">
                        {{ $t(marginUnitLabel!, { ns: 'dialog' }) }}
                      </span>
                    </div>
                  </Field>
                </template>

                <template v-else-if="section.value === 'spacing'">
                  <Field orientation="horizontal">
                    <FieldContent>
                      <FieldLabel for="page-setup-dialog-neume-spacing">
                        {{
                          $t(($) => $.dialog.pageSetup.neumeSpacing, {
                            ns: 'dialog',
                          })
                        }}
                      </FieldLabel>
                      <FieldDescription>
                        {{
                          $t(
                            ($) => $.dialog.pageSetup.neumeSpacingDescription,
                            {
                              ns: 'dialog',
                            },
                          )
                        }}
                      </FieldDescription>
                    </FieldContent>
                    <div class="flex items-center gap-2">
                      <InputUnit
                        id="page-setup-dialog-neume-spacing"
                        v-model="form.neumeDefaultSpacing"
                        :unit="form.pageSizeUnit"
                        :min="-neumeSpacingMax"
                        :max="neumeSpacingMax"
                        :step="spacingStep"
                        :format-options="fraction3FormatOptions"
                      />
                      <span class="text-xs text-muted-foreground">
                        {{ $t(marginUnitLabel!, { ns: 'dialog' }) }}
                      </span>
                    </div>
                  </Field>

                  <Field orientation="horizontal">
                    <FieldContent>
                      <FieldLabel
                        for="page-setup-dialog-martyria-vertical-offset"
                      >
                        {{
                          $t(($) => $.dialog.pageSetup.martyriaVerticalOffset, {
                            ns: 'dialog',
                          })
                        }}
                      </FieldLabel>
                      <FieldDescription>
                        {{
                          $t(
                            ($) =>
                              $.dialog.pageSetup
                                .martyriaVerticalOffsetDescription,
                            {
                              ns: 'dialog',
                            },
                          )
                        }}
                      </FieldDescription>
                    </FieldContent>
                    <div class="flex items-center gap-2">
                      <InputUnit
                        id="page-setup-dialog-martyria-vertical-offset"
                        v-model="form.martyriaVerticalOffset"
                        :unit="form.pageSizeUnit"
                        :min="-martyriaVerticalOffsetMax"
                        :max="martyriaVerticalOffsetMax"
                        :step="spacingStep"
                        :format-options="fraction3FormatOptions"
                      />
                      <span class="text-xs text-muted-foreground">
                        {{ $t(marginUnitLabel!, { ns: 'dialog' }) }}
                      </span>
                    </div>
                  </Field>

                  <Field orientation="horizontal">
                    <FieldContent>
                      <FieldLabel
                        for="page-setup-dialog-lyrics-vertical-offset"
                      >
                        {{
                          $t(($) => $.dialog.pageSetup.lyricsV, {
                            ns: 'dialog',
                          })
                        }}
                      </FieldLabel>
                      <FieldDescription>
                        {{
                          $t(($) => $.dialog.pageSetup.lyricsVDescription, {
                            ns: 'dialog',
                          })
                        }}
                      </FieldDescription>
                    </FieldContent>
                    <div class="flex items-center gap-2">
                      <InputUnit
                        id="page-setup-dialog-lyrics-vertical-offset"
                        :model-value="form.lyricsVerticalOffset"
                        :unit="form.pageSizeUnit"
                        :max="lyricsVerticalOffsetMax"
                        :step="spacingStep"
                        :format-options="fraction3FormatOptions"
                        @update:model-value="updateLyricsVerticalOffset"
                      />
                      <span class="text-xs text-muted-foreground">
                        {{ $t(marginUnitLabel!, { ns: 'dialog' }) }}
                      </span>
                    </div>
                  </Field>

                  <Field orientation="horizontal">
                    <FieldContent>
                      <FieldLabel
                        for="page-setup-dialog-lyrics-minimum-spacing"
                      >
                        {{
                          $t(($) => $.dialog.pageSetup.lyricsH, {
                            ns: 'dialog',
                          })
                        }}
                      </FieldLabel>
                      <FieldDescription>
                        {{
                          $t(($) => $.dialog.pageSetup.lyricsHDescription, {
                            ns: 'dialog',
                          })
                        }}
                      </FieldDescription>
                    </FieldContent>
                    <div class="flex items-center gap-2">
                      <InputUnit
                        id="page-setup-dialog-lyrics-minimum-spacing"
                        :model-value="form.lyricsMinimumSpacing"
                        :unit="form.pageSizeUnit"
                        :max="lyricsMinimumSpacingMax"
                        :step="spacingStep"
                        :format-options="fraction3FormatOptions"
                        @update:model-value="updateLyricsMinimumSpacing"
                      />
                      <span class="text-xs text-muted-foreground">
                        {{ $t(marginUnitLabel!, { ns: 'dialog' }) }}
                      </span>
                    </div>
                  </Field>

                  <Field orientation="horizontal">
                    <FieldContent>
                      <FieldLabel for="page-setup-dialog-hyphen-spacing">
                        {{
                          $t(($) => $.dialog.pageSetup.hyphens, {
                            ns: 'dialog',
                          })
                        }}
                      </FieldLabel>
                      <FieldDescription>
                        {{
                          $t(
                            ($) => $.dialog.pageSetup.hyphenSpacingDescription,
                            {
                              ns: 'dialog',
                            },
                          )
                        }}
                      </FieldDescription>
                    </FieldContent>
                    <div class="flex items-center gap-2">
                      <InputUnit
                        id="page-setup-dialog-hyphen-spacing"
                        :model-value="form.hyphenSpacing"
                        :unit="form.pageSizeUnit"
                        :min="0"
                        :max="hyphenSpacingMax"
                        :step="spacingStep"
                        :format-options="fraction3FormatOptions"
                        @update:model-value="updateHyphenSpacing"
                      />
                      <span class="text-xs text-muted-foreground">
                        {{ $t(marginUnitLabel!, { ns: 'dialog' }) }}
                      </span>
                    </div>
                  </Field>

                  <Field orientation="horizontal">
                    <FieldContent>
                      <FieldLabel for="page-setup-dialog-hyphen-clearance">
                        {{
                          $t(
                            ($) =>
                              $.dialog.pageSetup
                                .minimumSyllableToHyphenClearance,
                            {
                              ns: 'dialog',
                            },
                          )
                        }}
                      </FieldLabel>
                      <FieldDescription>
                        {{
                          $t(
                            ($) =>
                              $.dialog.pageSetup
                                .minimumSyllableToHyphenClearanceDescription,
                            {
                              ns: 'dialog',
                            },
                          )
                        }}
                      </FieldDescription>
                    </FieldContent>
                    <div class="flex items-center gap-2">
                      <InputUnit
                        id="page-setup-dialog-hyphen-clearance"
                        :model-value="form.minimumSyllableToHyphenClearance"
                        :unit="form.pageSizeUnit"
                        :min="0"
                        :max="minimumSyllableToHyphenClearanceMax"
                        :step="spacingStep"
                        :format-options="fraction3FormatOptions"
                        @update:model-value="
                          updateMinimumSyllableToHyphenClearance
                        "
                      />
                      <span class="text-xs text-muted-foreground">
                        {{ $t(marginUnitLabel!, { ns: 'dialog' }) }}
                      </span>
                    </div>
                  </Field>

                  <Field orientation="horizontal">
                    <FieldContent>
                      <FieldLabel for="page-setup-dialog-line-height">
                        {{
                          $t(($) => $.dialog.pageSetup.line, { ns: 'dialog' })
                        }}
                      </FieldLabel>
                      <FieldDescription>
                        {{
                          $t(($) => $.dialog.pageSetup.lineSpacingDescription, {
                            ns: 'dialog',
                          })
                        }}
                      </FieldDescription>
                    </FieldContent>
                    <div class="flex items-center gap-2">
                      <InputUnit
                        id="page-setup-dialog-line-height"
                        :model-value="form.lineHeight"
                        :unit="form.pageSizeUnit"
                        :min="0"
                        :max="lineHeightMax"
                        :step="spacingStep"
                        :format-options="fraction3FormatOptions"
                        @update:model-value="updateLineHeight"
                      />
                      <span class="text-xs text-muted-foreground">
                        {{ $t(marginUnitLabel!, { ns: 'dialog' }) }}
                      </span>
                    </div>
                  </Field>

                  <Field orientation="horizontal">
                    <Checkbox
                      id="page-setup-dialog-glyph-scaling"
                      :model-value="form.glyphScaling"
                      :disabled="form.melkiteRtl"
                      @update:model-value="form.glyphScaling = $event === true"
                    />
                    <FieldContent>
                      <FieldLabel for="page-setup-dialog-glyph-scaling">
                        {{
                          $t(($) => $.dialog.pageSetup.glyphScaling, {
                            ns: 'dialog',
                          })
                        }}
                      </FieldLabel>
                      <FieldDescription>
                        {{
                          $t(
                            ($) => $.dialog.pageSetup.glyphScalingDescription,
                            { ns: 'dialog' },
                          )
                        }}
                      </FieldDescription>
                    </FieldContent>
                  </Field>

                  <Field orientation="horizontal">
                    <FieldLabel for="page-setup-dialog-glyph-scaling-minimum">
                      {{
                        $t(($) => $.dialog.pageSetup.glyphScalingMinimum, {
                          ns: 'dialog',
                        })
                      }}
                    </FieldLabel>
                    <div class="flex items-center gap-2">
                      <InputUnit
                        id="page-setup-dialog-glyph-scaling-minimum"
                        v-model="form.glyphScalingMinimum"
                        unit="percent"
                        :min="95"
                        :max="100"
                        :step="0.5"
                        :disabled="!form.glyphScaling || form.melkiteRtl"
                        :format-options="fraction1FormatOptions"
                      />
                      <span class="text-xs text-muted-foreground">%</span>
                    </div>
                  </Field>

                  <Field orientation="horizontal">
                    <FieldLabel for="page-setup-dialog-glyph-scaling-maximum">
                      {{
                        $t(($) => $.dialog.pageSetup.glyphScalingMaximum, {
                          ns: 'dialog',
                        })
                      }}
                    </FieldLabel>
                    <div class="flex items-center gap-2">
                      <InputUnit
                        id="page-setup-dialog-glyph-scaling-maximum"
                        v-model="form.glyphScalingMaximum"
                        unit="percent"
                        :min="100"
                        :max="105"
                        :step="0.5"
                        :disabled="!form.glyphScaling || form.melkiteRtl"
                        :format-options="fraction1FormatOptions"
                      />
                      <span class="text-xs text-muted-foreground">%</span>
                    </div>
                  </Field>
                </template>

                <template v-else-if="section.value === 'footnotes'">
                  <Field orientation="horizontal">
                    <FieldLabel for="page-setup-footnote-location">{{
                      $t(($) => $.dialog.pageSetup.footnoteLocation, {
                        ns: 'dialog',
                      })
                    }}</FieldLabel>
                    <Select v-model="form.footnoteLocation">
                      <SelectTrigger id="page-setup-footnote-location"
                        ><SelectValue
                      /></SelectTrigger>
                      <SelectContent>
                        <SelectItem
                          v-for="[value, label] in footnoteLocationOptions"
                          :key="value"
                          :value="value"
                          >{{ $t(label, { ns: 'dialog' }) }}</SelectItem
                        >
                      </SelectContent>
                    </Select>
                  </Field>
                  <Field orientation="horizontal">
                    <FieldLabel for="page-setup-footnote-format">{{
                      $t(($) => $.dialog.pageSetup.footnoteFormat, {
                        ns: 'dialog',
                      })
                    }}</FieldLabel>
                    <Select v-model="footnoteFormat">
                      <SelectTrigger id="page-setup-footnote-format"
                        ><SelectValue
                      /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="numbers">{{
                          $t(($) => $.dialog.pageSetup.footnoteNumbers, {
                            ns: 'dialog',
                          })
                        }}</SelectItem>
                        <SelectItem value="standard">{{
                          $t(($) => $.dialog.pageSetup.footnoteSymbols, {
                            ns: 'dialog',
                          })
                        }}</SelectItem>
                        <SelectItem value="asterisks">{{
                          $t(($) => $.dialog.pageSetup.footnoteAsterisks, {
                            ns: 'dialog',
                          })
                        }}</SelectItem>
                      </SelectContent>
                    </Select>
                  </Field>
                  <Field orientation="horizontal">
                    <FieldLabel for="page-setup-footnote-numbering">{{
                      $t(($) => $.dialog.pageSetup.footnoteNumbering, {
                        ns: 'dialog',
                      })
                    }}</FieldLabel>
                    <Select v-model="form.footnoteNumbering">
                      <SelectTrigger id="page-setup-footnote-numbering"
                        ><SelectValue
                      /></SelectTrigger>
                      <SelectContent>
                        <SelectItem
                          v-for="[value, label] in footnoteNumberingOptions"
                          :key="value"
                          :value="value"
                          >{{ $t(label, { ns: 'dialog' }) }}</SelectItem
                        >
                      </SelectContent>
                    </Select>
                  </Field>
                  <Field orientation="horizontal">
                    <FieldLabel for="page-setup-first-footnote-number">{{
                      $t(($) => $.dialog.pageSetup.firstFootnoteNumber, {
                        ns: 'dialog',
                      })
                    }}</FieldLabel>
                    <FootnoteSymbolInput
                      v-if="form.footnoteFormat === 'symbols'"
                      id="page-setup-first-footnote-number"
                      v-model="form.firstFootnoteNumber"
                      :sequence="form.footnoteSymbolSequence"
                      @valid="footnoteSymbolValid = $event"
                    />
                    <InputUnit
                      v-else
                      id="page-setup-first-footnote-number"
                      v-model="form.firstFootnoteNumber"
                      unit="unitless"
                      :min="1"
                      :max="MAX_FOOTNOTE_START_NUMBER"
                      :step="1"
                      :format-options="fraction0FormatOptions"
                    />
                  </Field>
                  <Field orientation="horizontal">
                    <Checkbox
                      id="page-setup-footnote-parentheses"
                      :model-value="form.footnoteReferenceParentheses"
                      @update:model-value="
                        setBoolean('footnoteReferenceParentheses', $event)
                      "
                    />
                    <FieldLabel for="page-setup-footnote-parentheses">{{
                      $t(
                        ($) => $.dialog.pageSetup.footnoteReferenceParentheses,
                        { ns: 'dialog' },
                      )
                    }}</FieldLabel>
                  </Field>
                  <Field orientation="horizontal">
                    <Checkbox
                      id="page-setup-footnote-rule"
                      :model-value="form.showFootnoteHorizontalRule"
                      @update:model-value="
                        setBoolean('showFootnoteHorizontalRule', $event)
                      "
                    />
                    <FieldLabel for="page-setup-footnote-rule">{{
                      $t(($) => $.dialog.pageSetup.showFootnoteHorizontalRule, {
                        ns: 'dialog',
                      })
                    }}</FieldLabel>
                  </Field>
                  <Field orientation="horizontal">
                    <FieldLabel for="page-setup-footnote-rule-length">{{
                      $t(
                        ($) => $.dialog.pageSetup.footnoteHorizontalRuleLength,
                        { ns: 'dialog' },
                      )
                    }}</FieldLabel>
                    <InputUnit
                      id="page-setup-footnote-rule-length"
                      v-model="form.footnoteHorizontalRuleLength"
                      unit="unitless"
                      :min="1"
                      :max="100"
                      :step="1"
                      :format-options="fraction0FormatOptions"
                    />
                  </Field>
                  <Field orientation="horizontal">
                    <FieldLabel for="page-setup-footnote-space-above-rule">{{
                      $t(($) => $.dialog.pageSetup.footnoteSpaceAboveRule, {
                        ns: 'dialog',
                      })
                    }}</FieldLabel>
                    <InputUnit
                      id="page-setup-footnote-space-above-rule"
                      v-model="form.footnoteSpaceAboveRule"
                      unit="pt"
                      :min="0"
                      :step="0.01"
                      :format-options="fraction2FormatOptions"
                    />
                  </Field>
                  <Field orientation="horizontal">
                    <FieldLabel for="page-setup-footnote-space-below-rule">{{
                      $t(($) => $.dialog.pageSetup.footnoteSpaceBelowRule, {
                        ns: 'dialog',
                      })
                    }}</FieldLabel>
                    <InputUnit
                      id="page-setup-footnote-space-below-rule"
                      v-model="form.footnoteSpaceBelowRule"
                      unit="pt"
                      :min="0"
                      :step="0.01"
                      :format-options="fraction2FormatOptions"
                      :disabled="!form.showFootnoteHorizontalRule"
                    />
                  </Field>
                  <Field orientation="horizontal">
                    <FieldLabel for="page-setup-footnote-rule-thickness">{{
                      $t(($) => $.dialog.pageSetup.footnoteRuleThickness, {
                        ns: 'dialog',
                      })
                    }}</FieldLabel>
                    <InputUnit
                      id="page-setup-footnote-rule-thickness"
                      v-model="form.footnoteRuleThickness"
                      unit="pt"
                      :min="0"
                      :max="100"
                      :step="0.5"
                      :format-options="fraction1FormatOptions"
                      :disabled="!form.showFootnoteHorizontalRule"
                    />
                  </Field>
                  <Field orientation="horizontal">
                    <FieldLabel for="page-setup-footnote-rule-color">{{
                      $t(($) => $.dialog.pageSetup.color, { ns: 'dialog' })
                    }}</FieldLabel>
                    <ColorPicker
                      id="page-setup-footnote-rule-color"
                      v-model="form.footnoteRuleColor"
                      :disabled="!form.showFootnoteHorizontalRule"
                    />
                  </Field>
                </template>

                <template v-else-if="section.value === 'headersAndFooters'">
                  <Field
                    v-for="row in headerFooterCheckboxRows"
                    :key="row.id"
                    orientation="horizontal"
                  >
                    <Checkbox
                      :id="row.id"
                      :model-value="form[row.modelKey]"
                      @update:model-value="setBoolean(row.modelKey, $event)"
                    />
                    <FieldLabel :for="row.id">
                      {{ $t(row.labelSelector, { ns: 'dialog' }) }}
                    </FieldLabel>
                  </Field>

                  <Field orientation="horizontal">
                    <FieldContent>
                      <FieldLabel for="page-setup-dialog-first-page-number">
                        {{
                          $t(($) => $.dialog.pageSetup.firstPageNumber, {
                            ns: 'dialog',
                          })
                        }}
                      </FieldLabel>
                      <FieldDescription>
                        {{
                          $t(
                            ($) =>
                              $.dialog.pageSetup.firstPageNumberDescription,
                            {
                              ns: 'dialog',
                            },
                          )
                        }}
                      </FieldDescription>
                    </FieldContent>
                    <InputUnit
                      id="page-setup-dialog-first-page-number"
                      v-model="form.firstPageNumber"
                      unit="unitless"
                      :step="1"
                      :format-options="fraction0FormatOptions"
                      :default-value="1"
                    />
                  </Field>

                  <Field orientation="horizontal">
                    <FieldContent>
                      <FieldLabel for="page-setup-dialog-page-number-format">
                        {{
                          $t(($) => $.dialog.pageSetup.numerals, {
                            ns: 'dialog',
                          })
                        }}
                      </FieldLabel>
                      <FieldDescription>
                        {{
                          $t(($) => $.dialog.pageSetup.numeralsDescription, {
                            ns: 'dialog',
                          })
                        }}
                      </FieldDescription>
                    </FieldContent>
                    <Select
                      :model-value="form.numerals"
                      @update:model-value="updateNumerals"
                    >
                      <SelectTrigger id="page-setup-dialog-page-number-format">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectGroup>
                          <SelectItem
                            v-for="[numerals, labelSelector] in numeralsOptions"
                            :key="numerals"
                            :value="numerals"
                          >
                            {{ $t(labelSelector, { ns: 'dialog' }) }}
                          </SelectItem>
                        </SelectGroup>
                      </SelectContent>
                    </Select>
                  </Field>

                  <FieldSet>
                    <FieldLegend variant="label">
                      {{
                        $t(($) => $.dialog.pageSetup.headerHorizontalRule, {
                          ns: 'dialog',
                        })
                      }}
                    </FieldLegend>
                    <FieldGroup>
                      <Field orientation="horizontal">
                        <Checkbox
                          id="page-setup-dialog-header-hr"
                          :model-value="form.showHeaderHorizontalRule"
                          @update:model-value="
                            form.showHeaderHorizontalRule = $event === true
                          "
                        />
                        <FieldContent>
                          <FieldLabel for="page-setup-dialog-header-hr">
                            {{
                              $t(
                                ($) =>
                                  $.dialog.pageSetup
                                    .showHeaderHorizontalRuleDescription,
                                {
                                  ns: 'dialog',
                                },
                              )
                            }}
                          </FieldLabel>
                        </FieldContent>
                      </Field>

                      <template v-if="form.showHeaderHorizontalRule">
                        <FieldGroup class="grid gap-4 sm:grid-cols-3">
                          <Field orientation="horizontal">
                            <FieldLabel>
                              {{
                                $t(($) => $.dialog.pageSetup.color, {
                                  ns: 'dialog',
                                })
                              }}
                            </FieldLabel>
                            <ColorPicker
                              v-model="form.headerHorizontalRuleColor"
                            />
                          </Field>
                          <Field orientation="horizontal">
                            <FieldLabel>
                              {{
                                $t(($) => $.dialog.pageSetup.thickness, {
                                  ns: 'dialog',
                                })
                              }}
                            </FieldLabel>
                            <InputUnit
                              v-model="form.headerHorizontalRuleThickness"
                              unit="pt"
                              :min="0"
                              :max="100"
                              :step="0.5"
                              :format-options="fraction1FormatOptions"
                            />
                          </Field>
                          <Field orientation="horizontal">
                            <FieldLabel>
                              {{
                                $t(($) => $.dialog.pageSetup.marginTop, {
                                  ns: 'dialog',
                                })
                              }}
                            </FieldLabel>
                            <InputUnit
                              v-model="form.headerHorizontalRuleMarginTop"
                              unit="pt"
                              :min="0"
                              :max="1000"
                              :step="0.5"
                              :format-options="fraction1FormatOptions"
                            />
                          </Field>
                          <Field orientation="horizontal">
                            <FieldLabel>
                              {{
                                $t(($) => $.dialog.pageSetup.marginBottom, {
                                  ns: 'dialog',
                                })
                              }}
                            </FieldLabel>
                            <InputUnit
                              v-model="form.headerHorizontalRuleMarginBottom"
                              unit="pt"
                              :min="0"
                              :max="1000"
                              :step="0.5"
                              :format-options="fraction1FormatOptions"
                            />
                          </Field>
                        </FieldGroup>

                        <Field
                          v-if="form.headerDifferentFirstPage"
                          orientation="horizontal"
                        >
                          <Checkbox
                            id="page-setup-dialog-header-excludeHeaderHorizontalRuleFirstPage"
                            :model-value="
                              form.excludeHeaderHorizontalRuleFirstPage
                            "
                            @update:model-value="
                              form.excludeHeaderHorizontalRuleFirstPage =
                                $event === true
                            "
                          />
                          <FieldLabel
                            for="page-setup-dialog-header-excludeHeaderHorizontalRuleFirstPage"
                          >
                            {{
                              $t(
                                ($) =>
                                  $.dialog.pageSetup
                                    .excludeHorizontalRuleFirstPageDescription,
                                { ns: 'dialog' },
                              )
                            }}
                          </FieldLabel>
                        </Field>

                        <Field
                          v-if="form.headerFooterDifferentChapterOpening"
                          orientation="horizontal"
                        >
                          <Checkbox
                            id="page-setup-dialog-header-excludeHeaderHorizontalRuleChapterOpening"
                            :model-value="
                              form.excludeHeaderHorizontalRuleChapterOpening
                            "
                            @update:model-value="
                              form.excludeHeaderHorizontalRuleChapterOpening =
                                $event === true
                            "
                          />
                          <FieldLabel
                            for="page-setup-dialog-header-excludeHeaderHorizontalRuleChapterOpening"
                          >
                            {{
                              $t(
                                ($) =>
                                  $.dialog.pageSetup
                                    .excludeHorizontalRuleChapterOpeningDescription,
                                { ns: 'dialog' },
                              )
                            }}
                          </FieldLabel>
                        </Field>

                        <template v-if="form.headerDifferentOddEven">
                          <Field orientation="horizontal">
                            <Checkbox
                              id="page-setup-dialog-header-excludeHeaderHorizontalRuleOddPage"
                              :model-value="
                                form.excludeHeaderHorizontalRuleOddPage
                              "
                              @update:model-value="
                                form.excludeHeaderHorizontalRuleOddPage =
                                  $event === true
                              "
                            />
                            <FieldLabel
                              for="page-setup-dialog-header-excludeHeaderHorizontalRuleOddPage"
                            >
                              {{
                                $t(
                                  ($) =>
                                    $.dialog.pageSetup
                                      .excludeHorizontalRuleOddPageDescription,
                                  { ns: 'dialog' },
                                )
                              }}
                            </FieldLabel>
                          </Field>
                          <Field orientation="horizontal">
                            <Checkbox
                              id="page-setup-dialog-header-excludeHeaderHorizontalRuleEvenPage"
                              :model-value="
                                form.excludeHeaderHorizontalRuleEvenPage
                              "
                              @update:model-value="
                                form.excludeHeaderHorizontalRuleEvenPage =
                                  $event === true
                              "
                            />
                            <FieldLabel
                              for="page-setup-dialog-header-excludeHeaderHorizontalRuleEvenPage"
                            >
                              {{
                                $t(
                                  ($) =>
                                    $.dialog.pageSetup
                                      .excludeHorizontalRuleEvenPageDescription,
                                  { ns: 'dialog' },
                                )
                              }}
                            </FieldLabel>
                          </Field>
                        </template>
                      </template>
                    </FieldGroup>
                  </FieldSet>

                  <FieldSet>
                    <FieldLegend variant="label">
                      {{
                        $t(($) => $.dialog.pageSetup.footerHorizontalRule, {
                          ns: 'dialog',
                        })
                      }}
                    </FieldLegend>
                    <FieldGroup>
                      <Field orientation="horizontal">
                        <Checkbox
                          id="page-setup-dialog-footer-hr"
                          :model-value="form.showFooterHorizontalRule"
                          @update:model-value="
                            form.showFooterHorizontalRule = $event === true
                          "
                        />
                        <FieldContent>
                          <FieldLabel for="page-setup-dialog-footer-hr">
                            {{
                              $t(
                                ($) =>
                                  $.dialog.pageSetup
                                    .showFooterHorizontalRuleDescription,
                                {
                                  ns: 'dialog',
                                },
                              )
                            }}
                          </FieldLabel>
                        </FieldContent>
                      </Field>

                      <template v-if="form.showFooterHorizontalRule">
                        <FieldGroup class="grid gap-4 sm:grid-cols-3">
                          <Field orientation="horizontal">
                            <FieldLabel>
                              {{
                                $t(($) => $.dialog.pageSetup.color, {
                                  ns: 'dialog',
                                })
                              }}
                            </FieldLabel>
                            <ColorPicker
                              v-model="form.footerHorizontalRuleColor"
                            />
                          </Field>
                          <Field orientation="horizontal">
                            <FieldLabel>
                              {{
                                $t(($) => $.dialog.pageSetup.thickness, {
                                  ns: 'dialog',
                                })
                              }}
                            </FieldLabel>
                            <InputUnit
                              v-model="form.footerHorizontalRuleThickness"
                              unit="pt"
                              :min="0"
                              :max="100"
                              :step="0.5"
                              :format-options="fraction1FormatOptions"
                            />
                          </Field>
                          <Field orientation="horizontal">
                            <FieldLabel>
                              {{
                                $t(($) => $.dialog.pageSetup.marginTop, {
                                  ns: 'dialog',
                                })
                              }}
                            </FieldLabel>
                            <InputUnit
                              v-model="form.footerHorizontalRuleMarginTop"
                              unit="pt"
                              :min="0"
                              :max="1000"
                              :step="0.5"
                              :format-options="fraction1FormatOptions"
                            />
                          </Field>
                          <Field orientation="horizontal">
                            <FieldLabel>
                              {{
                                $t(($) => $.dialog.pageSetup.marginBottom, {
                                  ns: 'dialog',
                                })
                              }}
                            </FieldLabel>
                            <InputUnit
                              v-model="form.footerHorizontalRuleMarginBottom"
                              unit="pt"
                              :min="0"
                              :max="1000"
                              :step="0.5"
                              :format-options="fraction1FormatOptions"
                            />
                          </Field>
                        </FieldGroup>

                        <Field
                          v-if="form.headerDifferentFirstPage"
                          orientation="horizontal"
                        >
                          <Checkbox
                            id="page-setup-dialog-header-excludeFooterHorizontalRuleFirstPage"
                            :model-value="
                              form.excludeFooterHorizontalRuleFirstPage
                            "
                            @update:model-value="
                              form.excludeFooterHorizontalRuleFirstPage =
                                $event === true
                            "
                          />
                          <FieldLabel
                            for="page-setup-dialog-header-excludeFooterHorizontalRuleFirstPage"
                          >
                            {{
                              $t(
                                ($) =>
                                  $.dialog.pageSetup
                                    .excludeHorizontalRuleFirstPageDescription,
                                { ns: 'dialog' },
                              )
                            }}
                          </FieldLabel>
                        </Field>

                        <Field
                          v-if="form.headerFooterDifferentChapterOpening"
                          orientation="horizontal"
                        >
                          <Checkbox
                            id="page-setup-dialog-footer-excludeFooterHorizontalRuleChapterOpening"
                            :model-value="
                              form.excludeFooterHorizontalRuleChapterOpening
                            "
                            @update:model-value="
                              form.excludeFooterHorizontalRuleChapterOpening =
                                $event === true
                            "
                          />
                          <FieldLabel
                            for="page-setup-dialog-footer-excludeFooterHorizontalRuleChapterOpening"
                          >
                            {{
                              $t(
                                ($) =>
                                  $.dialog.pageSetup
                                    .excludeHorizontalRuleChapterOpeningDescription,
                                { ns: 'dialog' },
                              )
                            }}
                          </FieldLabel>
                        </Field>

                        <template v-if="form.headerDifferentOddEven">
                          <Field orientation="horizontal">
                            <Checkbox
                              id="page-setup-dialog-footer-excludeFooterHorizontalRuleOddPage"
                              :model-value="
                                form.excludeFooterHorizontalRuleOddPage
                              "
                              @update:model-value="
                                form.excludeFooterHorizontalRuleOddPage =
                                  $event === true
                              "
                            />
                            <FieldLabel
                              for="page-setup-dialog-footer-excludeFooterHorizontalRuleOddPage"
                            >
                              {{
                                $t(
                                  ($) =>
                                    $.dialog.pageSetup
                                      .excludeHorizontalRuleOddPageDescription,
                                  { ns: 'dialog' },
                                )
                              }}
                            </FieldLabel>
                          </Field>
                          <Field orientation="horizontal">
                            <Checkbox
                              id="page-setup-dialog-footer-excludeFooterHorizontalRuleEvenPage"
                              :model-value="
                                form.excludeFooterHorizontalRuleEvenPage
                              "
                              @update:model-value="
                                form.excludeFooterHorizontalRuleEvenPage =
                                  $event === true
                              "
                            />
                            <FieldLabel
                              for="page-setup-dialog-footer-excludeFooterHorizontalRuleEvenPage"
                            >
                              {{
                                $t(
                                  ($) =>
                                    $.dialog.pageSetup
                                      .excludeHorizontalRuleEvenPageDescription,
                                  { ns: 'dialog' },
                                )
                              }}
                            </FieldLabel>
                          </Field>
                        </template>
                      </template>
                    </FieldGroup>
                  </FieldSet>
                </template>

                <template v-else-if="section.value === 'miscellaneous'">
                  <Field
                    v-for="row in miscellaneousCheckboxRows"
                    :key="row.id"
                    orientation="horizontal"
                  >
                    <Checkbox
                      :id="row.id"
                      :model-value="form[row.modelKey]"
                      @update:model-value="
                        row.modelKey === 'melkiteRtl'
                          ? onMelkiteRtlChanged($event)
                          : setBoolean(row.modelKey, $event)
                      "
                    />
                    <FieldContent>
                      <FieldLabel :for="row.id">
                        {{ $t(row.labelSelector, { ns: 'dialog' }) }}
                      </FieldLabel>
                      <FieldDescription>
                        {{ $t(row.descriptionSelector, { ns: 'dialog' }) }}
                      </FieldDescription>
                    </FieldContent>
                  </Field>
                </template>

                <template v-else-if="section.value === 'dropCaps'">
                  <Field orientation="horizontal">
                    <FieldLabel for="page-setup-dialog-drop-cap-line-span">
                      {{
                        $t(($) => $.dialog.pageSetup.lineSpan, {
                          ns: 'dialog',
                        })
                      }}
                    </FieldLabel>
                    <InputUnit
                      id="page-setup-dialog-drop-cap-line-span"
                      v-model="form.dropCapDefaultLineSpan"
                      unit="unitless"
                      :min="1"
                      :max="10"
                      :step="1"
                      :format-options="fraction0FormatOptions"
                    />
                  </Field>
                </template>

                <template v-else-if="section.value === 'lyrics'">
                  <Field orientation="horizontal">
                    <FieldContent>
                      <FieldLabel for="page-setup-dialog-lyrics-melisma-cutoff">
                        {{
                          $t(
                            ($) => $.dialog.pageSetup.lyricsMelismaCutoffWidth,
                            {
                              ns: 'dialog',
                            },
                          )
                        }}
                      </FieldLabel>
                      <FieldDescription>
                        {{
                          $t(
                            ($) =>
                              $.dialog.pageSetup
                                .lyricsMelismaCutoffWidthDescription,
                            {
                              ns: 'dialog',
                            },
                          )
                        }}
                      </FieldDescription>
                    </FieldContent>
                    <InputUnit
                      id="page-setup-dialog-lyrics-melisma-cutoff"
                      v-model="form.lyricsMelismaCutoffWidth"
                      unit="pt"
                      :min="0"
                      :step="1"
                      :format-options="fraction0FormatOptions"
                    />
                  </Field>

                  <Field orientation="horizontal">
                    <Checkbox
                      id="page-setup-dialog-ignore-punctuation-when-positioning-lyrics"
                      :model-value="form.ignorePunctuationWhenPositioningLyrics"
                      @update:model-value="
                        form.ignorePunctuationWhenPositioningLyrics =
                          $event === true
                      "
                    />
                    <FieldContent>
                      <FieldLabel
                        for="page-setup-dialog-ignore-punctuation-when-positioning-lyrics"
                      >
                        {{
                          $t(
                            ($) =>
                              $.dialog.pageSetup
                                .ignorePunctuationWhenPositioningLyrics,
                            {
                              ns: 'dialog',
                            },
                          )
                        }}
                      </FieldLabel>
                      <FieldDescription>
                        {{
                          $t(
                            ($) =>
                              $.dialog.pageSetup
                                .ignorePunctuationWhenPositioningLyricsDescription,
                            { ns: 'dialog' },
                          )
                        }}
                      </FieldDescription>
                    </FieldContent>
                  </Field>
                </template>

                <template v-else-if="section.value === 'neumes'">
                  <FieldSet>
                    <FieldLegend variant="label">
                      {{
                        $t(($) => $.dialog.pageSetup.defaultStyling, {
                          ns: 'dialog',
                        })
                      }}
                    </FieldLegend>
                    <FieldDescription>
                      {{
                        $t(($) => $.dialog.pageSetup.neumesDescription, {
                          ns: 'dialog',
                        })
                      }}
                    </FieldDescription>
                    <FieldGroup class="gap-4">
                      <Field orientation="horizontal">
                        <FieldLabel>
                          {{
                            $t(($) => $.dialog.pageSetup.color, {
                              ns: 'dialog',
                            })
                          }}
                        </FieldLabel>
                        <ColorPicker v-model="form.neumeDefaultColor" />
                      </Field>
                      <Field orientation="horizontal">
                        <FieldLabel>
                          {{
                            $t(($) => $.dialog.pageSetup.size, {
                              ns: 'dialog',
                            })
                          }}
                        </FieldLabel>
                        <InputFontSize v-model="form.neumeDefaultFontSize" />
                      </Field>
                      <Field orientation="horizontal">
                        <FieldLabel for="page-setup-dialog-neume-font">
                          {{
                            $t(($) => $.dialog.pageSetup.font, {
                              ns: 'dialog',
                            })
                          }}
                        </FieldLabel>
                        <FontCombobox
                          id="page-setup-dialog-neume-font"
                          v-model="form.neumeDefaultFontFamily"
                          :options="neumeFontFamilies"
                          :disabled="form.melkiteRtl"
                        />
                      </Field>
                      <Field orientation="horizontal">
                        <FieldLabel>
                          {{
                            $t(($) => $.dialog.pageSetup.outline, {
                              ns: 'dialog',
                            })
                          }}
                        </FieldLabel>
                        <InputStrokeWidth
                          v-model="form.neumeDefaultStrokeWidth"
                        />
                      </Field>
                    </FieldGroup>
                  </FieldSet>

                  <FieldSet>
                    <FieldLegend variant="label">
                      {{
                        $t(($) => $.dialog.pageSetup.alternateLineStyling, {
                          ns: 'dialog',
                        })
                      }}
                    </FieldLegend>
                    <FieldDescription>
                      {{
                        $t(($) => $.dialog.pageSetup.alternateLineDescription, {
                          ns: 'dialog',
                        })
                      }}
                    </FieldDescription>
                    <FieldGroup class="gap-4">
                      <Field orientation="horizontal">
                        <FieldLabel>
                          {{
                            $t(($) => $.dialog.pageSetup.color, {
                              ns: 'dialog',
                            })
                          }}
                        </FieldLabel>
                        <ColorPicker v-model="form.alternateLineDefaultColor" />
                      </Field>
                      <Field orientation="horizontal">
                        <FieldLabel>
                          {{
                            $t(($) => $.dialog.pageSetup.size, {
                              ns: 'dialog',
                            })
                          }}
                        </FieldLabel>
                        <InputFontSize
                          v-model="form.alternateLineDefaultFontSize"
                        />
                      </Field>
                    </FieldGroup>
                  </FieldSet>
                </template>

                <template v-else-if="section.value === 'bars'">
                  <FieldDescription>
                    {{
                      $t(($) => $.dialog.pageSetup.barsDescription, {
                        ns: 'dialog',
                      })
                    }}
                  </FieldDescription>
                  <div
                    class="flex min-h-18 items-center justify-center overflow-hidden whitespace-nowrap rounded-md border bg-white px-3 py-2 text-black"
                    :style="barSampleStyle"
                    role="img"
                    :aria-label="
                      $t(($) => $.dialog.pageSetup.barSample, { ns: 'dialog' })
                    "
                  >
                    <div
                      v-for="(element, index) in barSample"
                      :key="index"
                      class="inline-flex"
                      :style="getPreviewGapStyle(element, index, 0)"
                    >
                      <NeumeBoxSyllable
                        v-if="isSyllableElement(element.elementType)"
                        :note="element as NoteElement"
                        :page-setup="form"
                        :beat-number-css="beatNumberCss"
                      />
                      <NeumeBoxMartyria
                        v-else
                        :neume="element as MartyriaElement"
                        :page-setup="form"
                      />
                    </div>
                  </div>
                  <FieldSet>
                    <FieldLegend variant="label">
                      {{
                        $t(($) => $.dialog.pageSetup.barsMeasuresGroup, {
                          ns: 'dialog',
                        })
                      }}
                    </FieldLegend>
                    <FieldGroup class="gap-4">
                      <Field orientation="horizontal">
                        <FieldContent>
                          <FieldLabel for="page-setup-bar-style">{{
                            $t(($) => $.dialog.pageSetup.barStyle, {
                              ns: 'dialog',
                            })
                          }}</FieldLabel>
                          <FieldDescription>{{
                            $t(
                              barStylePresetDescriptions[form.barStylePreset],
                              {
                                ns: 'dialog',
                              },
                            )
                          }}</FieldDescription>
                        </FieldContent>
                        <Select
                          :model-value="form.barStylePreset"
                          @update:model-value="
                            selectBarStyle($event as BarStylePreset)
                          "
                        >
                          <SelectTrigger id="page-setup-bar-style"
                            ><SelectValue
                          /></SelectTrigger>
                          <SelectContent>
                            <SelectItem
                              v-for="[value, label] in barStylePresetOptions"
                              :key="value"
                              :value="value"
                              >{{ $t(label, { ns: 'dialog' }) }}</SelectItem
                            >
                          </SelectContent>
                        </Select>
                      </Field>
                      <Field
                        v-if="barOptionOffered('barMeasureSides')"
                        orientation="horizontal"
                      >
                        <FieldLabel for="page-setup-bar-sides">{{
                          $t(($) => $.dialog.pageSetup.barMeasureSides, {
                            ns: 'dialog',
                          })
                        }}</FieldLabel>
                        <Select v-model="form.barMeasureSides">
                          <SelectTrigger id="page-setup-bar-sides"
                            ><SelectValue
                          /></SelectTrigger>
                          <SelectContent>
                            <SelectItem
                              v-for="[value, label] in barMeasureSidesOptions"
                              :key="value"
                              :value="value"
                              >{{ $t(label, { ns: 'dialog' }) }}</SelectItem
                            >
                          </SelectContent>
                        </Select>
                      </Field>
                      <Field
                        v-if="barOptionOffered('barPrintBeatNumbers')"
                        orientation="horizontal"
                      >
                        <Checkbox
                          id="page-setup-bar-print-beat-numbers"
                          :model-value="form.barPrintBeatNumbers"
                          @update:model-value="
                            form.barPrintBeatNumbers = $event === true
                          "
                        />
                        <FieldLabel for="page-setup-bar-print-beat-numbers">{{
                          $t(($) => $.dialog.pageSetup.barPrintBeatNumbers, {
                            ns: 'dialog',
                          })
                        }}</FieldLabel>
                      </Field>
                      <Field
                        v-if="barOptionOffered('barAutomaticNumbers')"
                        orientation="horizontal"
                      >
                        <FieldContent>
                          <FieldLabel for="page-setup-bar-automatic-numbers">{{
                            $t(($) => $.dialog.pageSetup.barAutomaticNumbers, {
                              ns: 'dialog',
                            })
                          }}</FieldLabel>
                          <FieldDescription>{{
                            $t(
                              ($) =>
                                $.dialog.pageSetup
                                  .barAutomaticNumbersDescription,
                              { ns: 'dialog' },
                            )
                          }}</FieldDescription>
                        </FieldContent>
                        <Select v-model="form.barAutomaticNumbers">
                          <SelectTrigger id="page-setup-bar-automatic-numbers"
                            ><SelectValue
                          /></SelectTrigger>
                          <SelectContent>
                            <SelectItem
                              v-for="[
                                value,
                                label,
                              ] in barAutomaticNumbersOptions"
                              :key="value"
                              :value="value"
                              >{{ $t(label, { ns: 'dialog' }) }}</SelectItem
                            >
                          </SelectContent>
                        </Select>
                      </Field>
                    </FieldGroup>
                  </FieldSet>
                  <FieldSet>
                    <FieldLegend variant="label">
                      {{
                        $t(($) => $.dialog.pageSetup.barsBarsGroup, {
                          ns: 'dialog',
                        })
                      }}
                    </FieldLegend>
                    <FieldGroup class="gap-4">
                      <Field
                        v-if="barOptionOffered('barHeight')"
                        orientation="horizontal"
                      >
                        <FieldLabel for="page-setup-bar-height">{{
                          $t(($) => $.dialog.pageSetup.barHeight, {
                            ns: 'dialog',
                          })
                        }}</FieldLabel>
                        <Select v-model="form.barHeight">
                          <SelectTrigger id="page-setup-bar-height"
                            ><SelectValue
                          /></SelectTrigger>
                          <SelectContent>
                            <SelectItem
                              v-for="[value, label] in barHeightOptions"
                              :key="value"
                              :value="value"
                              >{{ $t(label, { ns: 'dialog' }) }}</SelectItem
                            >
                          </SelectContent>
                        </Select>
                      </Field>
                      <Field
                        v-if="barOptionOffered('barMartyriaPlacement')"
                        orientation="horizontal"
                      >
                        <FieldLabel for="page-setup-bar-martyria">{{
                          $t(($) => $.dialog.pageSetup.barMartyriaPlacement, {
                            ns: 'dialog',
                          })
                        }}</FieldLabel>
                        <Select v-model="form.barMartyriaPlacement">
                          <SelectTrigger id="page-setup-bar-martyria"
                            ><SelectValue
                          /></SelectTrigger>
                          <SelectContent>
                            <SelectItem
                              v-for="[
                                value,
                                label,
                              ] in barMartyriaPlacementOptions"
                              :key="value"
                              :value="value"
                              >{{ $t(label, { ns: 'dialog' }) }}</SelectItem
                            >
                          </SelectContent>
                        </Select>
                      </Field>
                      <Field
                        v-if="
                          barOptionOffered('barMartyriaIncludesRightAligned')
                        "
                        orientation="horizontal"
                      >
                        <Checkbox
                          id="page-setup-bar-martyria-right-aligned"
                          :model-value="form.barMartyriaIncludesRightAligned"
                          @update:model-value="
                            form.barMartyriaIncludesRightAligned =
                              $event === true
                          "
                        />
                        <FieldLabel
                          for="page-setup-bar-martyria-right-aligned"
                          >{{
                            $t(
                              ($) =>
                                $.dialog.pageSetup
                                  .barMartyriaIncludesRightAligned,
                              { ns: 'dialog' },
                            )
                          }}</FieldLabel
                        >
                      </Field>
                      <Field
                        v-if="barOptionOffered('barLineBreak')"
                        orientation="horizontal"
                      >
                        <FieldLabel for="page-setup-bar-line-break">{{
                          $t(($) => $.dialog.pageSetup.barLineBreak, {
                            ns: 'dialog',
                          })
                        }}</FieldLabel>
                        <Select v-model="form.barLineBreak">
                          <SelectTrigger id="page-setup-bar-line-break"
                            ><SelectValue
                          /></SelectTrigger>
                          <SelectContent>
                            <SelectItem
                              v-for="[value, label] in barLineBreakOptions"
                              :key="value"
                              :value="value"
                              >{{ $t(label, { ns: 'dialog' }) }}</SelectItem
                            >
                          </SelectContent>
                        </Select>
                      </Field>
                    </FieldGroup>
                  </FieldSet>
                  <div v-if="!barStyleOptionsAreDefault(form)">
                    <Button
                      type="button"
                      variant="outline"
                      @click="restoreBarStyleDefaults(form)"
                    >
                      <PhArrowCounterClockwise />
                      {{
                        $t(($) => $.dialog.pageSetup.barRestoreDefaults, {
                          ns: 'dialog',
                        })
                      }}
                    </Button>
                  </div>
                </template>

                <template v-else-if="section.value === 'neumeStyles'">
                  <FieldSet>
                    <FieldLegend variant="label">
                      {{ $t(section.labelSelector, { ns: 'dialog' }) }}
                    </FieldLegend>
                    <div
                      class="grid grid-cols-[1.5rem_minmax(0,1fr)_auto_auto] items-center gap-x-2 gap-y-1"
                    >
                      <div aria-hidden="true" />
                      <div class="h-6 text-xs font-medium text-foreground">
                        {{
                          $t(($) => $.dialog.pageSetup.type, {
                            ns: 'dialog',
                          })
                        }}
                      </div>
                      <div class="h-6 text-xs font-medium text-foreground">
                        {{
                          $t(($) => $.dialog.pageSetup.color, {
                            ns: 'dialog',
                          })
                        }}
                      </div>
                      <div class="h-6 text-xs font-medium text-foreground">
                        {{
                          $t(($) => $.dialog.pageSetup.outline, {
                            ns: 'dialog',
                          })
                        }}
                      </div>

                      <template v-for="row in neumeColorRows" :key="row.option">
                        <Checkbox
                          :id="getNeumeColorOptionId(row.option)"
                          :model-value="
                            selectedNeumeColorOptions.includes(row.option)
                          "
                          @update:model-value="
                            toggleNeumeColorOption(row.option, $event)
                          "
                        />
                        <FieldLabel
                          :for="getNeumeColorOptionId(row.option)"
                          class="min-w-0"
                        >
                          {{ $t(row.labelSelector, { ns: 'dialog' }) }}
                        </FieldLabel>
                        <ColorPicker v-model="form[row.colorKey]" />
                        <InputStrokeWidth v-model="form[row.strokeKey]" />
                      </template>
                    </div>
                  </FieldSet>

                  <Field orientation="horizontal">
                    <FieldContent>
                      <FieldLabel>
                        {{
                          $t(($) => $.dialog.pageSetup.neumeBulkColor, {
                            ns: 'dialog',
                          })
                        }}
                      </FieldLabel>
                      <FieldDescription>
                        {{
                          $t(
                            ($) => $.dialog.pageSetup.neumeBulkColorDescription,
                            {
                              ns: 'dialog',
                            },
                          )
                        }}
                      </FieldDescription>
                    </FieldContent>
                    <div class="flex flex-wrap items-center gap-3">
                      <ColorPicker v-model="neumeBulkColor" />
                      <Button
                        type="button"
                        variant="outline"
                        @click="changeNeumeColorInBulk"
                      >
                        <PhPaintBucket />
                        {{
                          $t(($) => $.dialog.pageSetup.applyColor, {
                            ns: 'dialog',
                          })
                        }}
                      </Button>
                    </div>
                  </Field>
                </template>
              </FieldGroup>
            </ScrollArea>
          </TabsContent>
        </Tabs>
      </form>

      <div class="flex flex-col items-center border-y bg-white py-2 [--zoom:1]">
        <FieldTitle>
          {{ $t(($) => $.dialog.pageSetup.preview, { ns: 'dialog' }) }}
        </FieldTitle>
        <div class="flex justify-center">
          <div
            v-for="(element, index) in previewNeumes"
            :key="index"
            class="inline-flex"
            :style="
              getPreviewGapStyle(element, index, form.neumeDefaultSpacing)
            "
          >
            <template v-if="isSyllableElement(element.elementType)">
              <NeumeBoxSyllable
                class="syllable-box"
                :note="element as NoteElement"
                :page-setup="form"
                :beat-number-css="beatNumberCss"
              />
            </template>
            <template v-if="isMartyriaElement(element.elementType)">
              <NeumeBoxMartyria
                class="marytria-neume-box"
                :neume="element as MartyriaElement"
                :page-setup="form"
              />
            </template>
            <template v-if="isTempoElement(element.elementType)">
              <NeumeBoxTempo
                class="tempo-neume-box"
                :neume="element as TempoElement"
                :page-setup="form"
              />
            </template>
          </div>
        </div>
      </div>

      <DialogFooter>
        <DialogClose as-child>
          <Button variant="outline" type="button">
            {{ $t(($) => $.dialog.common.cancel, { ns: 'dialog' }) }}
          </Button>
        </DialogClose>
        <Button
          variant="outline"
          type="button"
          :disabled="!footnoteStartValid"
          @click="saveAsDefault"
        >
          <PhFloppyDisk />
          {{ $t(($) => $.dialog.common.setAsDefault, { ns: 'dialog' }) }}
        </Button>
        <Button variant="outline" type="button" @click="resetToSystemDefaults">
          <PhArrowCounterClockwise />
          {{ $t(($) => $.dialog.common.useSystemDefault, { ns: 'dialog' }) }}
        </Button>
        <Button
          type="submit"
          form="page-setup-form"
          :disabled="!footnoteStartValid"
        >
          <PhCheck />
          {{ $t(($) => $.dialog.common.update, { ns: 'dialog' }) }}
        </Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>
</template>

<script setup lang="ts">
import {
  PhArrowCounterClockwise,
  PhArrowsInLineHorizontal,
  PhArticleNyTimes,
  PhBookOpenText,
  PhCheck,
  PhFile,
  PhFloppyDisk,
  PhGearFine,
  PhLineVertical,
  PhMusicNotes,
  PhPaintBucket,
  PhPalette,
  PhSplitHorizontal,
  PhTextT,
} from '@phosphor-icons/vue';
import type { SelectorParam } from 'i18next';
import type { Component, PropType } from 'vue';
import { computed, ref } from 'vue';

import ColorPicker from '@/components/ColorPicker.vue';
import FontCombobox from '@/components/FontCombobox.vue';
import FootnoteSymbolInput from '@/components/FootnoteSymbolInput.vue';
import InputFontSize from '@/components/InputFontSize.vue';
import InputStrokeWidth from '@/components/InputStrokeWidth.vue';
import { toDisplay } from '@/components/InputUnit.types';
import InputUnit from '@/components/InputUnit.vue';
import NeumeBoxMartyria from '@/components/NeumeBoxMartyria.vue';
import NeumeBoxSyllable from '@/components/NeumeBoxSyllable.vue';
import NeumeBoxTempo from '@/components/NeumeBoxTempo.vue';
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
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSet,
  FieldTitle,
} from '@/components/ui/field';
import { ScrollArea } from '@/components/ui/scroll-area';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { useBeatNumberCss } from '@/composables/useBeatNumberCss';
import {
  BarAutomaticNumbers,
  BarHeight,
  BarLineBreak,
  BarMartyriaPlacement,
  BarMeasureSides,
  BarStylePreset,
} from '@/models/Bar';
import type { MartyriaElement, TempoElement } from '@/models/Element';
import { ElementType, NoteElement } from '@/models/Element';
import type { FootnoteSymbolSequence } from '@/models/FootnoteNumbering';
import {
  Accidental,
  GorgonNeume,
  Ison,
  MeasureBar,
  MeasureNumber,
  QuantitativeNeume,
  TimeNeume,
  VocalExpressionNeume,
} from '@/models/Neumes';
import type { PageSize, PageSizeUnit } from '@/models/PageSetup';
import {
  PageSetup,
  pageSizes,
  resolvePageDimensions,
} from '@/models/PageSetup';
import {
  BUILT_IN_PARAGRAPH_STYLE_IDS,
  type ParagraphStyle,
  resolveParagraphStyle,
} from '@/models/ParagraphStyle';
import type { PageSetup as PageSetup_v1 } from '@/models/save/v1/PageSetup';
import type {
  BarStyleOptions,
  RememberedBarStyleOptions,
} from '@/services/BarStyles';
import {
  barStyleOptionKeys,
  barStyleOptionsAreDefault,
  getBarStyle,
  getBarStyleSample,
  loadRememberedBarStyleOptions,
  restoreBarStyleDefaults,
  selectBarStylePreset,
} from '@/services/BarStyles';
import { fontService } from '@/services/FontService';
import {
  isValidFootnoteStart,
  MAX_FOOTNOTE_START_NUMBER,
} from '@/services/FootnoteMarker';
import { NeumeMappingService } from '@/services/NeumeMappingService';
import { SaveService } from '@/services/SaveService';
import {
  fraction0FormatOptions,
  fraction1FormatOptions,
  fraction2FormatOptions,
  fraction3FormatOptions,
} from '@/utils/numberFormatOptions';
import { preventRepeatedEscape } from '@/utils/preventRepeatedEscape';
import { Unit } from '@/utils/Unit';
import { withZoom } from '@/utils/withZoom';

type CheckboxValue = boolean | 'indeterminate';
type DialogSelector = SelectorParam<'dialog'>;
type BooleanPageSetupKey = {
  [K in keyof PageSetup]: PageSetup[K] extends boolean ? K : never;
}[keyof PageSetup] &
  keyof PageSetup;
type NeumeColorKey =
  | 'accidentalDefaultColor'
  | 'breathDefaultColor'
  | 'crossDefaultColor'
  | 'fthoraDefaultColor'
  | 'gorgonDefaultColor'
  | 'heteronDefaultColor'
  | 'isonDefaultColor'
  | 'koronisDefaultColor'
  | 'martyriaDefaultColor'
  | 'measureBarDefaultColor'
  | 'noteIndicatorDefaultColor'
  | 'tempoDefaultColor';
type NeumeStrokeKey =
  | 'accidentalDefaultStrokeWidth'
  | 'breathDefaultStrokeWidth'
  | 'crossDefaultStrokeWidth'
  | 'fthoraDefaultStrokeWidth'
  | 'gorgonDefaultStrokeWidth'
  | 'heteronDefaultStrokeWidth'
  | 'isonDefaultStrokeWidth'
  | 'koronisDefaultStrokeWidth'
  | 'martyriaDefaultStrokeWidth'
  | 'measureBarDefaultStrokeWidth'
  | 'noteIndicatorDefaultStrokeWidth'
  | 'tempoDefaultStrokeWidth';
type PageDirection = PageSetup['direction'];
type PageNumerals = PageSetup['numerals'];

enum NeumeColorOptions {
  Accidentals = 'Accidentals',
  Breath = 'Breath',
  Cross = 'Cross',
  Fthoras = 'Fthoras',
  Gorgons = 'Gorgons',
  Heterons = 'Heterons',
  Ison = 'Ison',
  Koronis = 'Koronis',
  Martyria = 'Martyria',
  MeasureBars = 'MeasureBars',
  NoteIndicators = 'NoteIndicators',
  Tempos = 'Tempos',
}

const previewNoteConfigs = [
  {
    quantitativeNeume: QuantitativeNeume.Ison,
    gorgonNeume: GorgonNeume.Gorgon_Bottom,
    ison: Ison.Ga,
  },
  {
    quantitativeNeume: QuantitativeNeume.Ison,
    timeNeume: TimeNeume.Dipli,
    measureBarLeft: MeasureBar.MeasureBarRight,
    measureBarRight: MeasureBar.MeasureBarRight,
    measureNumber: MeasureNumber.Three,
  },
  {
    quantitativeNeume: QuantitativeNeume.Oligon,
    vocalExpressionNeume: VocalExpressionNeume.Antikenoma,
    ison: Ison.Ni,
  },
  {
    quantitativeNeume: QuantitativeNeume.Apostrophos,
  },
  {
    quantitativeNeume: QuantitativeNeume.Oligon,
    timeNeume: TimeNeume.Klasma_Top,
  },
  {
    quantitativeNeume: QuantitativeNeume.Oligon,
    gorgonNeume: GorgonNeume.Gorgon_Top,
    vocalExpressionNeume: VocalExpressionNeume.Psifiston,
    accidental: Accidental.Flat_2_Right,
  },
  {
    quantitativeNeume: QuantitativeNeume.Apostrophos,
  },
];

// Layout sets the space beside bars in the score; the previews have no layout.
function setPreviewBarSpacing(
  element: NoteElement | MartyriaElement,
  measureBarSpacing: number,
) {
  element.computedMeasureBarLeftLeadingSpacing =
    element.measureBarLeft != null ? measureBarSpacing : 0;
  element.computedMeasureBarRightTrailingSpacing =
    element.measureBarRight != null ? measureBarSpacing : 0;
}

function createPreviewNote(
  args: Partial<NoteElement>,
  measureBarSpacing: number,
): NoteElement {
  const note = new NoteElement();
  Object.assign(note, args);
  setPreviewBarSpacing(note, measureBarSpacing);
  return note;
}

function getPreviewGapStyle(
  element: { elementType: ElementType },
  index: number | string,
  neumeSpacing: number,
) {
  const numericIndex = Number(index);
  const glue =
    element.elementType === ElementType.Martyria
      ? fontService.getMartyriaGlue(form.value.neumeDefaultFontFamily)
      : fontService.getStandardGlue(form.value.neumeDefaultFontFamily);

  const gapWidth = form.value.neumeDefaultFontSize * glue.width + neumeSpacing;

  return {
    marginInlineStart: numericIndex > 0 ? withZoom(gapWidth) : undefined,
  };
}

const emit = defineEmits<{
  update: [pageSetup: PageSetup];
}>();

const props = defineProps({
  pageSetup: {
    type: Object as PropType<PageSetup>,
    required: true,
  },
  paragraphStyles: {
    type: Array as PropType<ParagraphStyle[]>,
    required: true,
  },
  fonts: {
    type: Array as PropType<string[]>,
    required: true,
  },
});

const open = defineModel<boolean>('open', { required: true });

const isonIcon = NeumeMappingService.getMapping(QuantitativeNeume.Ison).text;

const sections = [
  {
    value: 'pageSize',
    labelSelector: ($) => $.dialog.pageSetup.pageSize,
    icon: PhFile,
  },
  {
    value: 'margins',
    labelSelector: ($) => $.dialog.pageSetup.margins,
    icon: PhArrowsInLineHorizontal,
  },
  {
    value: 'spacing',
    labelSelector: ($) => $.dialog.pageSetup.spacing,
    icon: PhSplitHorizontal,
  },
  {
    value: 'footnotes',
    labelSelector: ($) => $.dialog.pageSetup.footnotes,
    icon: PhBookOpenText,
  },
  {
    value: 'headersAndFooters',
    labelSelector: ($) => $.dialog.pageSetup.headersAndFooters,
    icon: PhBookOpenText,
  },
  {
    value: 'miscellaneous',
    labelSelector: ($) => $.dialog.pageSetup.miscellaneous,
    icon: PhGearFine,
  },
  {
    value: 'dropCaps',
    labelSelector: ($) => $.dialog.pageSetup.dropCaps,
    icon: PhArticleNyTimes,
  },
  {
    value: 'lyrics',
    labelSelector: ($) => $.dialog.pageSetup.lyrics,
    icon: PhTextT,
  },
  {
    value: 'neumes',
    labelSelector: ($) => $.dialog.pageSetup.neumes,
    icon: PhMusicNotes,
  },
  {
    value: 'bars',
    labelSelector: ($) => $.dialog.pageSetup.bars,
    icon: PhLineVertical,
  },
  {
    value: 'neumeStyles',
    labelSelector: ($) => $.dialog.pageSetup.neumeStyles,
    icon: PhPalette,
  },
] as const satisfies ReadonlyArray<{
  value: string;
  labelSelector: DialogSelector;
  icon: Component;
}>;

const pageSizeUnitOptions = [
  { value: 'in', labelSelector: ($) => $.dialog.pageSetup.in },
  { value: 'cm', labelSelector: ($) => $.dialog.pageSetup.cm },
  { value: 'mm', labelSelector: ($) => $.dialog.pageSetup.mm },
  { value: 'pt', labelSelector: ($) => $.dialog.pageSetup.pt },
  { value: 'pc', labelSelector: ($) => $.dialog.pageSetup.pc },
] as const satisfies ReadonlyArray<{
  value: PageSizeUnit;
  labelSelector: DialogSelector;
}>;

const directionOptions = new Map<PageDirection, DialogSelector>([
  ['ltr', ($) => $.dialog.pageSetup.leftToRight],
  ['rtl', ($) => $.dialog.pageSetup.rightToLeft],
]);

const barStylePresetOptions = new Map<BarStylePreset, DialogSelector>([
  [BarStylePreset.None, ($) => $.dialog.pageSetup.barStyleManual],
  [
    BarStylePreset.SimonosPetras,
    ($) => $.dialog.pageSetup.barStyleSimonosPetras,
  ],
  [BarStylePreset.Karas, ($) => $.dialog.pageSetup.barStyleKaras],
]);

const barStylePresetDescriptions: Record<BarStylePreset, DialogSelector> = {
  [BarStylePreset.None]: ($) => $.dialog.pageSetup.barStyleManualDescription,
  [BarStylePreset.SimonosPetras]: ($) =>
    $.dialog.pageSetup.barStyleSimonosPetrasDescription,
  [BarStylePreset.Karas]: ($) => $.dialog.pageSetup.barStyleKarasDescription,
};

const barHeightOptions = new Map<BarHeight, DialogSelector>([
  [BarHeight.Half, ($) => $.dialog.pageSetup.barHeightHalf],
  [BarHeight.Full, ($) => $.dialog.pageSetup.barHeightFull],
]);

const barMeasureSidesOptions = new Map<BarMeasureSides, DialogSelector>([
  [BarMeasureSides.End, ($) => $.dialog.pageSetup.barSidesEnd],
  [BarMeasureSides.Both, ($) => $.dialog.pageSetup.barSidesBoth],
]);

const barAutomaticNumbersOptions = new Map<BarAutomaticNumbers, DialogSelector>(
  [
    [BarAutomaticNumbers.Off, ($) => $.dialog.pageSetup.barAutomaticNumbersOff],
    [
      BarAutomaticNumbers.MoreThanFour,
      ($) => $.dialog.pageSetup.barAutomaticNumbersMoreThanFour,
    ],
    [
      BarAutomaticNumbers.OtherThanFour,
      ($) => $.dialog.pageSetup.barAutomaticNumbersOtherThanFour,
    ],
  ],
);

const barMartyriaPlacementOptions = new Map<
  BarMartyriaPlacement,
  DialogSelector
>([
  [BarMartyriaPlacement.Above, ($) => $.dialog.pageSetup.barMartyriaAbove],
  [BarMartyriaPlacement.After, ($) => $.dialog.pageSetup.barMartyriaAfter],
]);

const barLineBreakOptions = new Map<BarLineBreak, DialogSelector>([
  [BarLineBreak.End, ($) => $.dialog.pageSetup.barLineBreakEnd],
  [BarLineBreak.Start, ($) => $.dialog.pageSetup.barLineBreakStart],
  [BarLineBreak.Both, ($) => $.dialog.pageSetup.barLineBreakBoth],
]);

const numeralsOptions = new Map<PageNumerals, DialogSelector>([
  ['westernArabic', ($) => $.dialog.pageSetup.westernArabic],
  ['easternArabic', ($) => $.dialog.pageSetup.easternArabic],
]);

const form = ref(new PageSetup());
const beatNumberCss = useBeatNumberCss(
  () => props.paragraphStyles,
  () => form.value,
);
const footnoteSymbolValid = ref(true);
// Whether the score's style offers an option (see barStyleOptionKeys).
function barOptionOffered(key: keyof BarStyleOptions) {
  return barStyleOptionKeys[form.value.barStylePreset].includes(key);
}
// The options to restore when the user selects a style again: the ones last
// chosen in it, those chosen in it while the dialog is open, and the score's
// own for its style. Unlike the stored options, these keep every option of a
// style left while the dialog is open, so going back restores all of them.
let rememberedBarStyleOptions: RememberedBarStyleOptions =
  loadRememberedBarStyleOptions();
function selectBarStyle(preset: BarStylePreset) {
  rememberedBarStyleOptions = {
    ...rememberedBarStyleOptions,
    [form.value.barStylePreset]: getBarStyle(form.value),
  };
  selectBarStylePreset(form.value, preset, rememberedBarStyleOptions);
}
// Leaves out the score's neume spacing, which could make the sample overflow.
const barSample = computed(() => {
  const elements = getBarStyleSample(form.value);
  elements.forEach((element) =>
    setPreviewBarSpacing(element, standardGlueWidth.value),
  );
  return elements;
});
// The sample is drawn at 22px whatever the score's neume size.
const barSampleStyle = computed(() => ({
  '--zoom': 22 / form.value.neumeDefaultFontSize,
}));
const standardGlueWidth = computed(
  () =>
    form.value.neumeDefaultFontSize *
    fontService.getStandardGlue(form.value.neumeDefaultFontFamily).width,
);
const footnoteStartValid = computed(
  () =>
    isValidFootnoteStart(
      form.value.firstFootnoteNumber,
      form.value.footnoteFormat,
      form.value.footnoteSymbolSequence,
    ) &&
    (form.value.footnoteFormat !== 'symbols' || footnoteSymbolValid.value),
);
const footnoteFormat = computed({
  get: () =>
    form.value.footnoteFormat === 'numbers'
      ? 'numbers'
      : form.value.footnoteSymbolSequence,
  set: (value: 'numbers' | FootnoteSymbolSequence) => {
    form.value.footnoteFormat = value === 'numbers' ? 'numbers' : 'symbols';
    if (value !== 'numbers') {
      form.value.footnoteSymbolSequence = value;
    }
  },
});
const footnoteLocationOptions = new Map<
  PageSetup['footnoteLocation'],
  DialogSelector
>([
  ['bottomOfPage', ($) => $.dialog.pageSetup.footnoteBottomOfPage],
  ['belowText', ($) => $.dialog.pageSetup.footnoteBelowText],
]);
const footnoteNumberingOptions = new Map<
  PageSetup['footnoteNumbering'],
  DialogSelector
>([
  ['continuous', ($) => $.dialog.pageSetup.footnoteContinuous],
  ['page', ($) => $.dialog.pageSetup.footnoteRestartPage],
  ['section', ($) => $.dialog.pageSetup.footnoteRestartSection],
]);
const neumeBulkColor = ref('#000000');

const previewNeumes = computed(() => {
  const measureBarSpacing =
    standardGlueWidth.value + form.value.neumeDefaultSpacing;

  return [
    {
      elementType: ElementType.Tempo,
      neume: 'Moderate',
    },
    ...previewNoteConfigs.map((config) =>
      createPreviewNote(config, measureBarSpacing),
    ),
    {
      elementType: ElementType.Martyria,
      auto: true,
      note: 'Thi',
      rootSign: 'DeltaDotted',
      scale: 'Diatonic',
      fthora: 'HardChromaticPa_Top',
      verticalOffset: form.value.martyriaVerticalOffset,
    },
  ] as any;
});
const selectedNeumeColorOptions = ref<NeumeColorOptions[]>([]);

const neumeFontFamilies = computed(() => {
  if (form.value.melkiteRtl) {
    return [{ label: 'EZ Psaltica RTL', value: 'NeanesRTL' }];
  } else {
    return [
      { label: 'EZ Psaltica', value: 'Neanes' },
      { label: 'Stathis Series', value: 'NeanesStathisSeries' },
    ];
  }
});
const neumeSpacingMax = computed(() =>
  Math.round(toDisplay(form.value.pageWidth, form.value.pageSizeUnit) ?? 0),
);
const martyriaVerticalOffsetMax = computed(() =>
  Math.round(toDisplay(form.value.pageHeight, form.value.pageSizeUnit) ?? 0),
);
const pageSize = computed({
  get: () => form.value.pageSize,
  set: (value: PageSize) => {
    form.value.pageSize = value;
    updatePageSize();
  },
});
const landscape = computed({
  get: () => form.value.landscape,
  set: (value: boolean) => {
    form.value.landscape = value;
    updatePageSize();
  },
});
const orientation = computed({
  get: () => (landscape.value ? 'landscape' : 'portrait'),
  set: (value: 'portrait' | 'landscape' | undefined) => {
    if (value == null) {
      return;
    }

    landscape.value = value === 'landscape';
  },
});
const marginUnitLabel = computed<SelectorParam<'dialog'> | undefined>(() => {
  switch (form.value.pageSizeUnit) {
    case 'pc':
      return ($) => $.dialog.pageSetup.pc;
    case 'pt':
      return ($) => $.dialog.pageSetup.pt;
    case 'cm':
      return ($) => $.dialog.pageSetup.cm;
    case 'mm':
      return ($) => $.dialog.pageSetup.mm;
    case 'in':
      return ($) => $.dialog.pageSetup.in;
    default:
      console.warn(`Unknown page size unit: ${form.value.pageSizeUnit}`);
      return undefined;
  }
});
const marginStep = computed(() => {
  switch (form.value.pageSizeUnit) {
    case 'pc':
      return 1;
    case 'pt':
      return 1;
    case 'cm':
      return 0.1;
    case 'mm':
      return 1;
    case 'in':
      return 0.1;
    default:
      console.warn(`Unknown page size unit: ${form.value.pageSizeUnit}`);
      return 1;
  }
});
const spacingStep = computed(() => {
  switch (form.value.pageSizeUnit) {
    case 'pc':
      return 0.05;
    case 'pt':
      return 0.5;
    case 'cm':
      return 0.01;
    case 'mm':
      return 0.1;
    case 'in':
      return 0.005;
    default:
      console.warn(`Unknown page size unit: ${form.value.pageSizeUnit}`);
      return 1;
  }
});

const topMarginMax = computed(() =>
  toPositiveDisplay(
    form.value.pageHeight - form.value.bottomMargin - Unit.fromInch(0.5),
  ),
);
const bottomMarginMax = computed(() =>
  toPositiveDisplay(
    form.value.pageHeight - form.value.topMargin - Unit.fromInch(0.5),
  ),
);
const leftMarginMax = computed(() =>
  toPositiveDisplay(
    form.value.pageWidth - form.value.rightMargin - Unit.fromInch(0.5),
  ),
);
const rightMarginMax = computed(() =>
  toPositiveDisplay(
    form.value.pageWidth - form.value.leftMargin - Unit.fromInch(0.5),
  ),
);
const headerMarginMax = computed(() =>
  toPositiveDisplay(form.value.innerPageHeight),
);
const footerMarginMax = computed(() =>
  toPositiveDisplay(form.value.innerPageHeight),
);
const lyricsVerticalOffsetMax = computed(
  () =>
    toDisplay(
      form.value.innerPageHeight -
        resolvedLyricsStyle.value.fontSize -
        form.value.neumeDefaultFontSize,
      form.value.pageSizeUnit,
    ) ?? 0,
);
const lyricsMinimumSpacingMax = computed(() =>
  toPositiveDisplay(form.value.innerPageWidth),
);
const lineHeightMax = computed(() =>
  toPositiveDisplay(form.value.innerPageHeight),
);
const hyphenSpacingMax = computed(() =>
  toPositiveDisplay(form.value.innerPageWidth),
);

const minimumSyllableToHyphenClearanceMax = computed(() =>
  toPositiveDisplay(form.value.innerPageWidth),
);

const marginRows = [
  {
    id: 'page-setup-dialog-top-margin',
    labelSelector: () => ($) => $.dialog.common.top,
    modelKey: 'topMargin',
    max: topMarginMax,
    update: updateTopMargin,
  },
  {
    id: 'page-setup-dialog-bottom-margin',
    labelSelector: () => ($) => $.dialog.common.bottom,
    modelKey: 'bottomMargin',
    max: bottomMarginMax,
    update: updateBottomMargin,
  },
  {
    id: 'page-setup-dialog-left-margin',
    labelSelector: (facingPages: boolean) =>
      facingPages
        ? ($) => $.dialog.pageSetup.inside
        : ($) => $.dialog.common.left,
    modelKey: 'leftMargin',
    max: leftMarginMax,
    update: updateLeftMargin,
  },
  {
    id: 'page-setup-dialog-right-margin',
    labelSelector: (facingPages: boolean) =>
      facingPages
        ? ($) => $.dialog.pageSetup.outside
        : ($) => $.dialog.common.right,
    modelKey: 'rightMargin',
    max: rightMarginMax,
    update: updateRightMargin,
  },
  {
    id: 'page-setup-dialog-header-margin',
    labelSelector: () => ($) => $.dialog.pageSetup.header,
    modelKey: 'headerMargin',
    max: headerMarginMax,
    update: updateHeaderMargin,
  },
  {
    id: 'page-setup-dialog-footer-margin',
    labelSelector: () => ($) => $.dialog.pageSetup.footer,
    modelKey: 'footerMargin',
    max: footerMarginMax,
    update: updateFooterMargin,
  },
] as const satisfies ReadonlyArray<{
  id: string;
  labelSelector: (facingPages: boolean) => DialogSelector;
  modelKey:
    | 'topMargin'
    | 'bottomMargin'
    | 'leftMargin'
    | 'rightMargin'
    | 'headerMargin'
    | 'footerMargin';
  max: typeof topMarginMax;
  update: (value: number | null) => void;
}>;

const headerFooterCheckboxRows = [
  {
    id: 'page-setup-dialog-show-header',
    labelSelector: ($) => $.dialog.pageSetup.includeHeader,
    modelKey: 'showHeader',
  },
  {
    id: 'page-setup-dialog-show-footer',
    labelSelector: ($) => $.dialog.pageSetup.includeFooter,
    modelKey: 'showFooter',
  },
  {
    id: 'page-setup-dialog-different-first-page',
    labelSelector: ($) => $.dialog.pageSetup.differentFirstPage,
    modelKey: 'headerDifferentFirstPage',
  },
  {
    id: 'page-setup-dialog-different-odd-even',
    labelSelector: ($) => $.dialog.pageSetup.differentOddAndEven,
    modelKey: 'headerDifferentOddEven',
  },
  {
    id: 'page-setup-dialog-rich-header-footer',
    labelSelector: ($) => $.dialog.pageSetup.richHeaderFooter,
    modelKey: 'richHeaderFooter',
  },
  {
    id: 'page-setup-dialog-different-chapter-opening',
    labelSelector: ($) => $.dialog.pageSetup.differentChapterOpening,
    modelKey: 'headerFooterDifferentChapterOpening',
  },
] as const satisfies ReadonlyArray<{
  id: string;
  labelSelector: DialogSelector;
  modelKey: BooleanPageSetupKey;
}>;

const miscellaneousCheckboxRows = [
  {
    id: 'page-setup-dialog-chrysanthine-accidentals',
    labelSelector: ($) => $.dialog.pageSetup.useChrysanthineAccidentals,
    descriptionSelector: ($) =>
      $.dialog.pageSetup.useChrysanthineAccidentalsDescription,
    modelKey: 'chrysanthineAccidentals',
  },
  {
    id: 'page-setup-dialog-no-fthora-restrictions',
    labelSelector: ($) => $.dialog.pageSetup.disableFthoraRestrictions,
    descriptionSelector: ($) =>
      $.dialog.pageSetup.disableFthoraRestrictionsDescription,
    modelKey: 'noFthoraRestrictions',
  },
  {
    id: 'page-setup-dialog-align-ison-indicators',
    labelSelector: ($) => $.dialog.pageSetup.alignIsonIndicators,
    descriptionSelector: ($) =>
      $.dialog.pageSetup.alignIsonIndicatorsDescription,
    modelKey: 'alignIsonIndicators',
  },
  {
    id: 'page-setup-dialog-melkite-rtl',
    labelSelector: ($) => $.dialog.pageSetup.melkiteRtl,
    descriptionSelector: ($) => $.dialog.pageSetup.melkiteRtlDescription,
    modelKey: 'melkiteRtl',
  },
  {
    id: 'page-setup-dialog-disable-melismata',
    labelSelector: ($) => $.dialog.pageSetup.disableGreekMelismata,
    descriptionSelector: ($) =>
      $.dialog.pageSetup.disableGreekMelismataDescription,
    modelKey: 'disableGreekMelismata',
  },
] as const satisfies ReadonlyArray<{
  id: string;
  labelSelector: DialogSelector;
  descriptionSelector: DialogSelector;
  modelKey: BooleanPageSetupKey;
}>;

const neumeColorRows = [
  {
    option: NeumeColorOptions.Accidentals,
    labelSelector: ($) => $.dialog.pageSetup.accidentals,
    colorKey: 'accidentalDefaultColor',
    strokeKey: 'accidentalDefaultStrokeWidth',
  },
  {
    option: NeumeColorOptions.Breath,
    labelSelector: ($) => $.dialog.pageSetup.breath,
    colorKey: 'breathDefaultColor',
    strokeKey: 'breathDefaultStrokeWidth',
  },
  {
    option: NeumeColorOptions.Cross,
    labelSelector: ($) => $.dialog.pageSetup.cross,
    colorKey: 'crossDefaultColor',
    strokeKey: 'crossDefaultStrokeWidth',
  },
  {
    option: NeumeColorOptions.Fthoras,
    labelSelector: ($) => $.dialog.pageSetup.fthoras,
    colorKey: 'fthoraDefaultColor',
    strokeKey: 'fthoraDefaultStrokeWidth',
  },
  {
    option: NeumeColorOptions.Gorgons,
    labelSelector: ($) => $.dialog.pageSetup.gorgons,
    colorKey: 'gorgonDefaultColor',
    strokeKey: 'gorgonDefaultStrokeWidth',
  },
  {
    option: NeumeColorOptions.Heterons,
    labelSelector: ($) => $.dialog.pageSetup.heterons,
    colorKey: 'heteronDefaultColor',
    strokeKey: 'heteronDefaultStrokeWidth',
  },
  {
    option: NeumeColorOptions.Ison,
    labelSelector: ($) => $.dialog.pageSetup.ison,
    colorKey: 'isonDefaultColor',
    strokeKey: 'isonDefaultStrokeWidth',
  },
  {
    option: NeumeColorOptions.Koronis,
    labelSelector: ($) => $.dialog.pageSetup.koronis,
    colorKey: 'koronisDefaultColor',
    strokeKey: 'koronisDefaultStrokeWidth',
  },
  {
    option: NeumeColorOptions.Martyria,
    labelSelector: ($) => $.dialog.pageSetup.martyriae,
    colorKey: 'martyriaDefaultColor',
    strokeKey: 'martyriaDefaultStrokeWidth',
  },
  {
    option: NeumeColorOptions.MeasureBars,
    labelSelector: ($) => $.dialog.pageSetup.measureBars,
    colorKey: 'measureBarDefaultColor',
    strokeKey: 'measureBarDefaultStrokeWidth',
  },
  {
    option: NeumeColorOptions.NoteIndicators,
    labelSelector: ($) => $.dialog.pageSetup.noteIndicators,
    colorKey: 'noteIndicatorDefaultColor',
    strokeKey: 'noteIndicatorDefaultStrokeWidth',
  },
  {
    option: NeumeColorOptions.Tempos,
    labelSelector: ($) => $.dialog.pageSetup.tempos,
    colorKey: 'tempoDefaultColor',
    strokeKey: 'tempoDefaultStrokeWidth',
  },
] as const satisfies ReadonlyArray<{
  option: NeumeColorOptions;
  labelSelector: DialogSelector;
  colorKey: NeumeColorKey;
  strokeKey: NeumeStrokeKey;
}>;

Object.assign(form.value, props.pageSetup);
normalizeDirection();

const resolvedLyricsStyle = computed(() =>
  resolveParagraphStyle(
    props.paragraphStyles,
    BUILT_IN_PARAGRAPH_STYLE_IDS.Lyrics,
  ),
);

function toPositiveDisplay(value: number) {
  return Math.max(0, toDisplay(value, form.value.pageSizeUnit) ?? 0);
}

function storageValue(value: number | null) {
  return value ?? 0;
}

function setBoolean(key: BooleanPageSetupKey, value: CheckboxValue) {
  form.value[key] = value === true;
}

function updateFacingPages(value: CheckboxValue) {
  form.value.facingPages = value === true;
  normalizeDirection();
}

function normalizeDirection() {
  if (!form.value.facingPages) {
    form.value.direction = 'ltr';
  }
}

function toggleNeumeColorOption(
  option: NeumeColorOptions,
  value: CheckboxValue,
) {
  const checked = value === true;
  const index = selectedNeumeColorOptions.value.indexOf(option);

  if (checked && index < 0) {
    selectedNeumeColorOptions.value.push(option);
  } else if (!checked && index >= 0) {
    selectedNeumeColorOptions.value.splice(index, 1);
  }
}

function getNeumeColorOptionId(option: NeumeColorOptions) {
  return `page-setup-dialog-neume-color-${option}`;
}

function changeNeumeColorInBulk() {
  const selectedOptions = new Set(selectedNeumeColorOptions.value);

  for (const row of neumeColorRows) {
    if (selectedOptions.has(row.option)) {
      form.value[row.colorKey] = neumeBulkColor.value;
    }
  }
}

function updateTopMargin(value: number | null) {
  form.value.topMargin = Math.min(
    Math.max(storageValue(value), 0),
    form.value.pageHeight - form.value.bottomMargin - Unit.fromInch(0.5),
  );
}

function updateBottomMargin(value: number | null) {
  form.value.bottomMargin = Math.min(
    Math.max(storageValue(value), 0),
    form.value.pageHeight - form.value.topMargin - Unit.fromInch(0.5),
  );
}

function updateLeftMargin(value: number | null) {
  form.value.leftMargin = Math.min(
    Math.max(storageValue(value), 0),
    form.value.pageWidth - form.value.rightMargin - Unit.fromInch(0.5),
  );
}

function updateRightMargin(value: number | null) {
  form.value.rightMargin = Math.min(
    Math.max(storageValue(value), 0),
    form.value.pageWidth - form.value.leftMargin - Unit.fromInch(0.5),
  );
}

function updateHeaderMargin(value: number | null) {
  form.value.headerMargin = Math.min(
    Math.max(storageValue(value), 0),
    form.value.innerPageHeight,
  );
}

function updateFooterMargin(value: number | null) {
  form.value.footerMargin = Math.min(
    Math.max(storageValue(value), 0),
    form.value.innerPageHeight,
  );
}

function updateLyricsVerticalOffset(value: number | null) {
  form.value.lyricsVerticalOffset = Math.min(
    storageValue(value),
    form.value.innerPageHeight -
      resolvedLyricsStyle.value.fontSize -
      form.value.neumeDefaultFontSize,
  );
}

function updateLyricsMinimumSpacing(value: number | null) {
  form.value.lyricsMinimumSpacing = Math.min(
    storageValue(value),
    form.value.innerPageWidth,
  );
}

function updateLineHeight(value: number | null) {
  form.value.lineHeight = Math.min(
    Math.max(storageValue(value), 0),
    form.value.innerPageHeight,
  );
}

function updateHyphenSpacing(value: number | null) {
  form.value.hyphenSpacing = Math.min(
    Math.max(storageValue(value), 0),
    form.value.innerPageWidth,
  );
}

function updateMinimumSyllableToHyphenClearance(value: number | null) {
  form.value.minimumSyllableToHyphenClearance = Math.min(
    Math.max(storageValue(value), 0),
    form.value.innerPageWidth,
  );
}

function onMelkiteRtlChanged(value: CheckboxValue) {
  form.value.melkiteRtl = value === true;
  onChangeMelkiteRtl();
}

function onChangeMelkiteRtl() {
  form.value.neumeDefaultFontFamily = form.value.melkiteRtl
    ? 'NeanesRTL'
    : 'Neanes';
}

function updateNumerals(value: unknown) {
  if (value !== 'westernArabic' && value !== 'easternArabic') {
    return;
  }

  form.value.numerals = value;
}

function isSyllableElement(elementType: ElementType) {
  return elementType == ElementType.Note;
}

function isMartyriaElement(elementType: ElementType) {
  return elementType == ElementType.Martyria;
}

function isTempoElement(elementType: ElementType) {
  return elementType == ElementType.Tempo;
}

function updatePageSize() {
  Object.assign(form.value, resolvePageDimensions(form.value));
}

function updatePageSetup() {
  if (!footnoteStartValid.value) {
    return;
  }
  normalizeDirection();
  emit('update', form.value);
  open.value = false;
}

function saveAsDefault() {
  if (!footnoteStartValid.value) {
    return;
  }
  normalizeDirection();
  let previous: PageSetup_v1 | null = null;
  try {
    previous = JSON.parse(localStorage.getItem('pageSetupDefault') ?? 'null');
  } catch (error) {
    console.error(error);
  }
  const defaults = SaveService.CreatePageSetupDefault(form.value, previous);

  localStorage.setItem('pageSetupDefault', JSON.stringify(defaults));
}

function resetToSystemDefaults() {
  form.value = new PageSetup();
}
</script>
