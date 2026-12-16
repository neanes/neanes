<template>
  <template
    v-if="
      overlays?.showDeveloperPanels &&
      overlays?.overlaysEnabled &&
      overlays?.showGuides &&
      (!printMode || overlays?.printOverlays)
    "
  >
    <span class="guide-line-vl" :style="getGuideStyleLeft(page)" />
    <span class="guide-line-vr" :style="getGuideStyleRight(page)" />
    <span class="guide-line-ht" :style="guideStyleTop" />
    <span class="guide-line-hb" :style="guideStyleBottom" />
  </template>
  <template
    v-if="
      overlays?.showDeveloperPanels &&
      overlays?.overlaysEnabled &&
      overlays?.showLyricBaselines &&
      (!printMode || overlays?.printOverlays)
    "
  >
    <span
      v-for="baseline in getDeveloperLyricBaselines(page)"
      :key="`developer-lyric-baseline-${pageIndex}-${baseline.key}`"
      class="developer-lyric-baseline"
      :style="baseline.style"
    />
  </template>
  <template
    v-if="
      overlays?.showDeveloperPanels &&
      overlays?.overlaysEnabled &&
      overlays?.showGlueWidths &&
      (!printMode || overlays?.printOverlays)
    "
  >
    <div
      v-for="(line, lineIndex) in page.allLines"
      :key="`developer-glue-line-${pageIndex}-${lineIndex}`"
    >
      <div
        v-for="overlay in getDeveloperGlueOverlays(
          page,
          line,
          lineIndex,
          pageIndex,
        )"
        :key="`developer-glue-${overlay.key}`"
        class="developer-glue-overlay"
        :class="{
          shrink: overlay.delta < 0,
          stretch: overlay.delta > 0,
        }"
        :style="overlay.wrapperStyle"
      >
        <div
          class="developer-glue-preferred"
          :class="{
            negative: overlay.preferredNegative,
          }"
          :style="overlay.preferredStyle"
        ></div>
        <div
          class="developer-glue-actual"
          :class="{
            negative: overlay.actualNegative,
          }"
          :style="overlay.actualStyle"
        ></div>
      </div>
    </div>
  </template>
  <template
    v-if="
      overlays?.showDeveloperPanels &&
      overlays?.overlaysEnabled &&
      (overlays?.showAnonymousBoxes || overlays?.showElementBoxes) &&
      (!printMode || overlays?.printOverlays)
    "
  >
    <div
      v-for="(line, lineIndex) in page.allLines"
      :key="`developer-anonymous-line-${pageIndex}-${lineIndex}`"
    >
      <div
        v-for="overlay in getDeveloperBoxOverlays(page, line, lineIndex)"
        :key="`developer-anonymous-${pageIndex}-${overlay.key}`"
        class="developer-box-overlay"
        :class="overlay.kind"
        :style="overlay.style"
        :title="overlay.label"
      ></div>
    </div>
  </template>

  <template v-if="score.pageSetup.showHeader && shouldRender(header)">
    <slot name="header-badge" />
    <template v-if="isRichTextBoxElement(header)">
      <TextBoxRich
        :key="`element-${workspaceId}-${header.id}-${header.keyHelper}`"
        :ref="setTemplateRef(`header-${pageIndex}`)"
        class="element-box"
        :element="header as RichTextBoxElement"
        :layout-geometry="richTextGeometry(header as RichTextBoxElement)"
        :edit-mode="!printMode && header == selectedHeaderFooterElement"
        :metadata="metadata"
        token-scope="header"
        :page-setup="score.pageSetup"
        :fonts="fonts"
        :paragraph-styles="score.paragraphStyles"
        :initial-martyria-styles="score.initialMartyriaStyles"
        :default-initial-martyria-style-id="score.defaultInitialMartyriaStyleId"
        :editor-language="editorLanguage"
        :selected="header == selectedHeaderFooterElement"
        :style="getHeaderStyle(page)"
        @click="emit('selectHeaderRichTextBox', pageIndex)"
        @select-neume="
          emit('selectHeaderRichTextBox', pageIndex);
          emit('showPropertiesPaneForRichTextNeume');
        "
        @update="
          emit('updateRichTextBox', header as RichTextBoxElement, $event)
        "
        @update:height="
          emit('updateRichTextBoxHeight', header as RichTextBoxElement, $event)
        "
        @edit-mode-key="
          (editor, modeKey) => {
            emit('selectHeaderRichTextBox', pageIndex);
            emit('editModeKey', editor, modeKey);
          }
        "
      />
    </template>
    <template v-else-if="isTextBoxElement(header)">
      <TextBox
        :key="`element-${workspaceId}-${header.id}-${header.keyHelper}`"
        :ref="setTemplateRef(`header-${pageIndex}`)"
        class="element-box"
        :element="header as TextBoxElement"
        :edit-mode="!printMode && header == selectedHeaderFooterElement"
        :metadata="metadata"
        token-scope="header"
        :page-setup="score.pageSetup"
        :selected="header == selectedHeaderFooterElement"
        :class="[
          {
            selectedTextbox: header == selectedHeaderFooterElement,
          },
        ]"
        :style="getHeaderStyle(page)"
        @click="emit('selectHeaderFooter', header)"
        @update="emit('updateTextBox', header! as TextBoxElement, $event)"
        @blur="emit('blurTextBox')"
      />
    </template>
    <div
      v-if="showHeaderRule"
      class="header-footer-hr"
      :style="getHeaderHorizontalRuleStyle(page, header.height)"
    ></div>
  </template>
  <div
    v-if="page.footnoteOverflow && !printMode"
    class="footnote-overflow-area"
    :style="{
      top: withZoom(score.pageSetup.pageHeight),
      width: withZoom(score.pageSetup.pageWidth),
      height: withZoom(
        page.footnoteOverflowBottom - score.pageSetup.pageHeight,
      ),
    }"
  />
  <div
    v-if="page.footnoteRuleTop !== null"
    class="footnote-rule"
    :style="footnoteRuleStyle"
  />
  <div
    v-for="footnote in page.footnotes"
    :key="`footnote-body-${footnote.id}`"
    :data-footnote-id="footnote.id"
    class="footnote-body"
    :class="{
      active: !printMode && interaction?.activeFootnoteId === footnote.id,
    }"
    :style="footnoteBodyAreaStyle(footnote)"
    @click.self="!printMode && emit('activateFootnote', footnote.id)"
  />
  <template v-if="!printMode">
    <span
      v-for="footnote in page.footnotes.filter(
        (footnote) => footnote.lines.length === 0,
      )"
      :key="`footnote-placeholder-${footnote.id}`"
      :data-footnote-id="footnote.id"
      class="footnote-placeholder"
      :class="
        emptyFootnoteCaret?.footnoteId === footnote.id ? caretClass : undefined
      "
      :style="footnotePlaceholderStyle(footnote)"
    >
      <span
        v-if="interaction?.activeFootnoteId !== footnote.id"
        class="placeholder-text"
        >{{
          i18next.t(($) => $.menu.footnotes.emptyPlaceholder, { ns: 'menu' })
        }}</span
      >
    </span>
    <span
      v-if="showPageStartCaret"
      class="page-start-caret"
      :class="caretClass"
      :style="pageStartCaretStyle"
    />
  </template>
  <button
    v-for="footnote in page.footnotes"
    :id="`footnote-${footnote.id}`"
    :key="`footnote-label-${footnote.id}`"
    :data-footnote-id="footnote.id"
    class="footnote-label"
    type="button"
    :style="footnoteBodyStyles.get(footnote.id)"
    :title="
      i18next.t(($) => $.menu.footnotes.returnToReference, { ns: 'menu' })
    "
    @click="!printMode && emit('activateFootnote', footnote.id)"
    @dblclick="
      !printMode && emit('returnToFootnoteReference', footnote.reference)
    "
  >
    <span class="footnote-body-marker" :style="bodyMarkerCss">{{
      footnoteBodyMarkerText(footnote.marker)
    }}</span>
  </button>
  <div
    v-if="page.footnoteOverflow && !printMode"
    class="footnote-overflow"
    :style="{
      top: withZoom(score.pageSetup.pageHeight),
      width: withZoom(score.pageSetup.pageWidth),
      height: withZoom(FOOTNOTE_OVERFLOW_NOTICE_HEIGHT),
      fontSize: withZoom(14),
    }"
    role="alert"
  >
    {{ i18next.t(($) => $.menu.footnotes.overflow, { ns: 'menu' }) }}
  </div>
  <div
    v-for="(line, lineIndex) in page.allLines"
    :key="getLineKey(line, lineIndex)"
    class="line"
    :data-footnote-id="line.footnoteId"
  >
    <div
      v-for="band in getMeasureBands(line)"
      :key="band.key"
      class="measure-tint"
      :class="band.classes"
      :style="band.style"
    />
    <span
      v-for="tick in getLineBarTicks(line)"
      :key="tick.key"
      class="bar-tick"
      :class="tick.classes"
      :style="tick.style"
      @click.exact.stop="emit('selectBar', tick.bar)"
    />
    <div
      v-for="element in elementsToRender(line.elements)"
      :id="element.id === null ? undefined : `element-${element.id}`"
      :key="`element-${workspaceId}-${element.id}-${element.keyHelper}`"
      class="element-box"
      :class="caretElement === element ? caretClass : undefined"
      :style="getElementStyle(element)"
      @contextmenu="emit('onScoreElementContextMenu', element)"
    >
      <span
        v-if="
          element instanceof FootnoteAnchorElement &&
          element.footnoteMarker !== null
        "
        class="footnote-reference"
        :data-footnote-id="element.footnoteId"
        :style="footnoteReferenceStyle(element)"
      >
        {{
          footnoteMarkerText(
            element.footnoteMarker!,
            score.pageSetup.footnoteReferenceParentheses,
          )
        }}
      </span>
      <template v-if="isSyllableElement(element)">
        <div
          :ref="setTemplateRef(`element-${getElementKey(element)}`)"
          class="neume-box"
        >
          <span v-if="element.pageBreak" class="page-break"><PhFile /></span>
          <span
            v-if="hasActiveKeepWithNext(element)"
            class="keep-with-next"
            :title="
              i18next.t(($) => $.toolbar.common.keepWithNext, {
                ns: 'toolbar',
              })
            "
            ><PhLinkSimpleHorizontal weight="bold"
          /></span>
          <span v-if="element.lineBreak" class="line-break"
            ><svg
              v-if="element.lineBreakType === LineBreakType.Center"
              viewBox="0 0 24 24"
            >
              <PhParagraph
                size="24"
                weight="fill"
                transform="matrix(0.75 0 0 1 -2 0)"
              />
              <PhTextAlignCenter size="12" x="12" y="12" /></svg
            ><PhParagraph v-else weight="fill"
          /></span>
          <AlternateLine
            v-for="(alternateLine, index) in (element as NoteElement)
              .alternateLines"
            :key="index"
            :element="alternateLine"
            :page-setup="score.pageSetup"
            :editing="!printMode && interaction != null"
            :class="{
              selectedAlternateLine:
                interaction?.selectedAlternateLineElement === alternateLine,
            }"
            @update="emit('updateAlternateLine', alternateLine, $event)"
            @mousedown="
              emit('setSelectedAlternateLine', element, alternateLine)
            "
          />
          <Annotation
            v-for="(annotation, index) in (element as NoteElement).annotations"
            :key="index"
            :ref="
              setTemplateRef(`annotation-${getElementKey(element)}-${index}`)
            "
            :element="annotation"
            :page-setup="score.pageSetup"
            :fonts="fonts"
            :paragraph-styles="score.paragraphStyles"
            :editor-language="editorLanguage"
            :selected="interaction?.selectedAnnotationElement === annotation"
            @update="emit('updateAnnotation', annotation, $event)"
            @delete="
              emit('removeAnnotation', element as NoteElement, annotation, true)
            "
            @select-neume="
              emit('setSelectedAnnotation', element, annotation);
              emit('showPropertiesPaneForRichTextNeume');
            "
            @mousedown="emit('setSelectedAnnotation', element, annotation)"
          />
          <SyllableNeumeBox
            class="syllable-box"
            :note="element as NoteElement"
            :page-setup="score.pageSetup"
            :selected-bar="interaction?.selectedBar ?? null"
            :editing="!printMode && interaction != null"
            :bar-warning="getBarWarning(element)"
            :class="[
              {
                selected: isSelected(element),
                'audio-selected': isAudioSelected(element),
              },
            ]"
            @select-single="emit('pressNeume', element)"
            @select-bar="emit('selectBar', $event)"
            @fit-measure="
              (measure, change) => emit('fitMeasure', measure, change)
            "
            @select-range="emit('pressNeumeRange', element)"
            @dblclick="emit('openSyllablePositioningDialog')"
          />
          <span
            v-if="(element as NoteElement).showLeadingLyricHyphen"
            class="leading-lyric-hyphen"
            contenteditable="false"
            aria-hidden="true"
            :style="getLeadingLyricHyphenStyle(element as NoteElement)"
            >-</span
          >
          <div
            class="lyrics-container"
            dir="auto"
            :style="getLyricStyle(element as NoteElement)"
          >
            <ContentEditable
              :ref="setTemplateRef(`lyrics-${getElementKey(element)}`)"
              class="lyrics"
              :class="{
                selectedLyrics: element === selectedLyrics,
              }"
              :style="{
                minWidth: withZoom(element.width),
                // Hide the glyph's fill and stroke but keep its width, and
                // show it while editing.
                opacity:
                  (element as NoteElement).hidesOrphanedTatweel &&
                  element !== selectedLyrics
                    ? 0
                    : undefined,
              }"
              :content="(element as NoteElement).lyrics"
              :editable="!printMode && !isLyricsLocked(element)"
              white-space="nowrap"
              @click="emit('focusLyrics', element as NoteElement)"
              @focus="emit('selectLyrics', element as NoteElement)"
              @blur="emit('updateLyrics', element as NoteElement, $event)"
            />
            <template
              v-if="
                isMelisma(element as NoteElement) &&
                (element as NoteElement).isHyphen &&
                (element as NoteElement).melismaText === ''
              "
            >
              <div
                class="melisma"
                :class="{
                  full: (element as NoteElement).isFullMelisma,
                }"
                :style="getMelismaStyle(element as NoteElement)"
              >
                <span
                  v-for="(offset, index) in (element as NoteElement)
                    .hyphenOffsets"
                  :key="index"
                  class="melisma-hyphen"
                  :style="getMelismaHyphenStyle(element as NoteElement, index)"
                  >-</span
                >
              </div>
            </template>
            <template
              v-else-if="
                isMelisma(element as NoteElement) &&
                !(element as NoteElement).isHyphen &&
                !rtl &&
                (element as NoteElement).melismaText === ''
              "
            >
              <span class="melisma-underscore" aria-hidden="true">
                <span
                  class="melisma-inner"
                  :style="
                    getMelismaUnderscoreStyleInner(element as NoteElement)
                  "
                ></span>
              </span>
            </template>
            <template
              v-else-if="
                isMelisma(element as NoteElement) &&
                !(element as NoteElement).isHyphen &&
                rtl
              "
            >
              <div
                class="melisma"
                :class="{
                  fullRtl: (element as NoteElement).isFullMelisma,
                }"
                :style="getMelismaStyle(element as NoteElement)"
                v-text="(element as NoteElement).melismaText"
              ></div>
            </template>
            <template
              v-else-if="
                (element as NoteElement).isMelisma &&
                (element as NoteElement).melismaText !== '' &&
                !rtl
              "
            >
              <span
                class="melisma-text"
                :class="{
                  selectedMelisma: element === selectedLyrics,
                }"
                @click="emit('focusLyrics', element as NoteElement)"
                @focus="emit('selectLyrics', element as NoteElement)"
                v-text="(element as NoteElement).melismaText"
              ></span>
            </template>
          </div>
        </div>
      </template>
      <template v-else-if="isMartyriaElement(element)">
        <div class="neume-box">
          <span v-if="element.pageBreak" class="page-break"> <PhFile /></span>
          <span v-if="element.lineBreak" class="line-break"
            ><PhParagraph weight="fill"
          /></span>
          <MartyriaNeumeBox
            :ref="setTemplateRef(`element-${getElementKey(element)}`)"
            class="marytria-neume-box"
            :neume="element as MartyriaElement"
            :page-setup="score.pageSetup"
            :selected-bar="interaction?.selectedBar ?? null"
            :class="[
              {
                selected: isSelected(element),
              },
            ]"
            @select-single="emit('pressNeume', element)"
            @select-bar="emit('selectBar', $event)"
            @select-range="emit('pressNeumeRange', element)"
          />
          <div class="lyrics"></div>
        </div>
      </template>
      <template v-else-if="isTempoElement(element)">
        <div
          :ref="setTemplateRef(`element-${getElementKey(element)}`)"
          class="neume-box"
        >
          <span v-if="element.pageBreak" class="page-break"> <PhFile /></span>
          <span v-if="element.lineBreak" class="line-break"
            ><PhParagraph weight="fill"
          /></span>
          <TempoNeumeBox
            class="tempo-neume-box"
            :neume="element as TempoElement"
            :page-setup="score.pageSetup"
            :class="[{ selected: isSelected(element) }]"
            @select-single="emit('pressNeume', element)"
            @select-range="emit('pressNeumeRange', element)"
          />
          <div class="lyrics"></div>
        </div>
      </template>
      <template v-else-if="isTextBoxElement(element)">
        <span v-if="element.pageBreak" class="page-break-2"><PhFile /></span>
        <span v-if="element.lineBreak" class="line-break-2"
          ><PhParagraph weight="fill"
        /></span>
        <TextBox
          :ref="setTemplateRef(`element-${getElementKey(element)}`)"
          :element="element as TextBoxElement"
          :edit-mode="!printMode"
          :metadata="
            score.staff.elements.includes(element) ? metadata : undefined
          "
          :page-setup="score.pageSetup"
          :selected="isSelected(element)"
          @select-single="emit('selectElement', element)"
          @update="emit('updateTextBox', element as TextBoxElement, $event)"
          @blur="emit('blurTextBox')"
          @update:height="
            emit('updateTextBoxHeight', element as TextBoxElement, $event)
          "
        />
      </template>
      <template v-else-if="isRichTextBoxElement(element)">
        <span v-if="element.pageBreak" class="page-break-2"><PhFile /></span>
        <span v-if="element.lineBreak" class="line-break-2"
          ><PhParagraph weight="fill"
        /></span>
        <TextBoxRich
          :ref="setTemplateRef(`element-${getElementKey(element)}`)"
          :edit-mode="!printMode"
          :element="element as RichTextBoxElement"
          :footnote-body="line.footnoteId !== null"
          :layout-geometry="richTextGeometry(element as RichTextBoxElement)"
          :layout-y="element.y"
          :footnote-markers="(element as RichTextBoxElement).footnoteMarkers"
          :inline-page-center-offset="inlinePageCenter - element.x"
          :page-setup="score.pageSetup"
          :fonts="fonts"
          :paragraph-styles="score.paragraphStyles"
          :initial-martyria-styles="score.initialMartyriaStyles"
          :default-initial-martyria-style-id="
            score.defaultInitialMartyriaStyleId
          "
          :editor-language="editorLanguage"
          :selected="isSelected(element)"
          @select-single="emit('selectElement', element)"
          @select-neume="
            emit('selectElement', element);
            emit('showPropertiesPaneForRichTextNeume');
          "
          @update="
            emit('updateRichTextBox', element as RichTextBoxElement, $event)
          "
          @update:height="
            emit(
              'updateRichTextBoxHeight',
              element as RichTextBoxElement,
              $event,
            )
          "
          @edit-mode-key="
            (editor, modeKey) => {
              emit('selectElement', element);
              emit('editModeKey', editor, modeKey);
            }
          "
        />
      </template>
      <template v-else-if="isModeKeyElement(element)">
        <span v-if="element.pageBreak" class="page-break-2"><PhFile /></span>
        <span v-if="element.lineBreak" class="line-break-2"
          ><PhParagraph weight="fill"
        /></span>
        <ModeKey
          :ref="setTemplateRef(`element-${getElementKey(element)}`)"
          :element="element as ModeKeyElement"
          :page-setup="score.pageSetup"
          :paragraph-styles="score.paragraphStyles"
          :initial-martyria-styles="score.initialMartyriaStyles"
          :default-initial-martyria-style-id="
            score.defaultInitialMartyriaStyleId
          "
          :class="[
            {
              selectedTextbox: isSelected(element),
            },
          ]"
          @select-single="emit('selectElement', element)"
          @dblclick="emit('openModeKeyDialog')"
        />
      </template>
      <template v-else-if="isDropCapElement(element)">
        <span v-if="element.pageBreak" class="page-break"><PhFile /></span>
        <span v-if="element.lineBreak" class="line-break"
          ><PhParagraph weight="fill"
        /></span>
        <DropCap
          :ref="setTemplateRef(`element-${getElementKey(element)}`)"
          :element="element as DropCapElement"
          :page-setup="score.pageSetup"
          :editable="!printMode && !isLyricsLocked(element)"
          :class="[
            {
              selectedTextbox: isSelected(element),
            },
          ]"
          @select-single="emit('selectElement', element)"
          @update:content="
            emit('updateDropCapContent', element as DropCapElement, $event)
          "
        />
      </template>
      <template v-else-if="isImageBoxElement(element)">
        <span v-if="element.pageBreak" class="page-break-2"><PhFile /></span>
        <span v-if="element.lineBreak" class="line-break-2"
          ><PhParagraph weight="fill"
        /></span>
        <ImageBox
          :ref="setTemplateRef(`element-${getElementKey(element)}`)"
          :element="element as ImageBoxElement"
          :zoom="zoom"
          :print-mode="printMode"
          :class="[{ selectedImagebox: isSelected(element) }]"
          @select-single="emit('selectElement', element)"
          @update:size="emit('resizeImage', $event)"
        />
      </template>

      <div
        v-for="(box, boxIndex) in getDeveloperOverlayBoxes(element)"
        v-show="!printMode || overlays?.printOverlays"
        :key="`developer-overlay-${element.id}-${boxIndex}`"
        class="developer-overlay-box"
        :class="{
          collision: box.kind === 'collision',
          ink: box.kind === 'ink',
          lyric: box.kind === 'lyric',
          neume: box.kind === 'neume',
        }"
        :style="getDeveloperOverlayStyle(box)"
      ></div>
    </div>

    <span
      v-if="
        overlays?.showDeveloperPanels &&
        overlays?.overlaysEnabled &&
        overlays?.showAdjustmentRatios &&
        (!printMode || overlays?.printOverlays) &&
        line.adjustmentRatio != null &&
        line.elements.length > 0
      "
      class="adjustment-ratio"
      :style="getAdjustmentRatioStyle(line, page)"
      >{{ line.adjustmentRatio.toFixed(2) }}</span
    >
  </div>
  <template v-if="score.pageSetup.showFooter && shouldRender(footer)">
    <slot name="footer-badge" />
    <div
      v-if="showFooterRule"
      class="header-footer-hr"
      :style="getFooterHorizontalRuleStyle(page, footer.height)"
    ></div>
    <template v-if="isRichTextBoxElement(footer)">
      <TextBoxRich
        :key="`element-${workspaceId}-${footer.id}-${footer.keyHelper}`"
        :ref="setTemplateRef(`footer-${pageIndex}`)"
        class="element-box"
        :element="footer as RichTextBoxElement"
        :layout-geometry="richTextGeometry(footer as RichTextBoxElement)"
        :edit-mode="!printMode && footer == selectedHeaderFooterElement"
        :metadata="metadata"
        token-scope="footer"
        :page-setup="score.pageSetup"
        :fonts="fonts"
        :paragraph-styles="score.paragraphStyles"
        :initial-martyria-styles="score.initialMartyriaStyles"
        :default-initial-martyria-style-id="score.defaultInitialMartyriaStyleId"
        :editor-language="editorLanguage"
        :selected="footer == selectedHeaderFooterElement"
        :style="getFooterStyle(page)"
        @click="emit('selectFooterRichTextBox', pageIndex)"
        @select-neume="
          emit('selectFooterRichTextBox', pageIndex);
          emit('showPropertiesPaneForRichTextNeume');
        "
        @update="
          emit('updateRichTextBox', footer as RichTextBoxElement, $event)
        "
        @update:height="
          emit('updateRichTextBoxHeight', footer as RichTextBoxElement, $event)
        "
        @edit-mode-key="
          (editor, modeKey) => {
            emit('selectFooterRichTextBox', pageIndex);
            emit('editModeKey', editor, modeKey);
          }
        "
      />
    </template>
    <template v-else-if="isTextBoxElement(footer)">
      <TextBox
        :ref="setTemplateRef(`footer-${pageIndex}`)"
        :key="`element-${workspaceId}-${footer.id}-${footer.keyHelper}`"
        class="element-box"
        :element="footer as TextBoxElement"
        :edit-mode="!printMode && footer == selectedHeaderFooterElement"
        :metadata="metadata"
        token-scope="footer"
        :page-setup="score.pageSetup"
        :selected="footer == selectedHeaderFooterElement"
        :class="[
          {
            selectedTextbox: footer == selectedHeaderFooterElement,
          },
        ]"
        :style="getFooterStyle(page)"
        @click="emit('selectHeaderFooter', footer)"
        @update="emit('updateTextBox', footer! as TextBoxElement, $event)"
        @blur="emit('blurTextBox')"
    /></template>
  </template>
</template>
<script setup lang="ts">
import {
  PhFile,
  PhLinkSimpleHorizontal,
  PhParagraph,
  PhTextAlignCenter,
} from '@phosphor-icons/vue';
import i18next from 'i18next';
import type { CSSProperties } from 'vue';
import { computed, nextTick, type StyleValue, toRaw, toRef } from 'vue';

import AlternateLine from '@/components/AlternateLine.vue';
import ContentEditable from '@/components/ContentEditable.vue';
import DropCap from '@/components/DropCap.vue';
import ImageBox from '@/components/ImageBox.vue';
import ModeKey from '@/components/ModeKey.vue';
import MartyriaNeumeBox from '@/components/NeumeBoxMartyria.vue';
import SyllableNeumeBox from '@/components/NeumeBoxSyllable.vue';
import TempoNeumeBox from '@/components/NeumeBoxTempo.vue';
import Annotation from '@/components/TextAnnotation.vue';
import TextBox from '@/components/TextBox.vue';
import TextBoxRich from '@/components/TextBoxRich.vue';
import { useScoreRendering } from '@/composables/useScoreRendering';
import type { ScoreOverlaySettings } from '@/models/EditorPreferences';
import {
  type DropCapElement,
  ElementType,
  FootnoteAnchorElement,
  type ImageBoxElement,
  isKeepWithNextActive,
  LineBreakType,
  type MartyriaElement,
  type ModeKeyElement,
  type NoteElement,
  type RichTextBoxElement,
  type ScoreElement,
  type TempoElement,
  type TextBoxElement,
} from '@/models/Element';
import type { BoxOverlayDiagnostics } from '@/models/LayoutDiagnostics';
import type { Line, Page, PageFootnote } from '@/models/Page';
import {
  BUILT_IN_PARAGRAPH_STYLE_IDS,
  getTextBoxParagraphStyleFallbackId,
  resolveParagraphStyle,
} from '@/models/ParagraphStyle';
import type { Score } from '@/models/Score';
import { getBarAt } from '@/services/BarEditing';
import type { BeatBoundary } from '@/services/BeatCounting';
import {
  FOOTNOTE_OVERFLOW_NOTICE_HEIGHT,
  footnoteBodyMarkerText,
  footnoteMarkerStyle,
  footnoteMarkerText,
} from '@/services/FootnoteLayout';
import { LayoutService } from '@/services/LayoutService';
import { getLastBarAnalysis } from '@/services/LegacyBars';
import { getLyricsBaseline } from '@/services/LyricsLayout';
import { getMeasureEnd } from '@/services/MarkedMeasures';
import {
  findMeasureSpans,
  getBarTicks,
  getDerivedMeasureEnd,
  getMeasureBand,
  isTintedElement,
} from '@/services/MeasureFeedback';
import type {
  MeasuredTextBox,
  TextBoxHeightMeasurement,
} from '@/services/rendering/textBoxMeasurement';
import {
  isDropCapElement,
  isImageBoxElement,
  isMartyriaElement,
  isModeKeyElement,
  isRichTextBoxElement,
  isSyllableElement,
  isTempoElement,
  isTextBoxElement,
} from '@/utils/elementTypeGuards';
import { resolveFontStyle } from '@/utils/fontStyle';
import { getFontFamilyWithFallback } from '@/utils/getFontFamilyWithFallback';
import type { resolvePageMargins } from '@/utils/PageMargins';
import type { TokenMetadata } from '@/utils/replaceTokens';
import { richTextParagraphStyleIdFromClassName } from '@/utils/richTextParagraphStyleClasses';
import { withZoom, withZoomOffset } from '@/utils/withZoom';

import type {
  ScorePageEvents,
  ScorePageInteraction,
} from './ScorePageContent.types';

const props = withDefaults(
  defineProps<{
    score: Score;
    page: Page;
    pageIndex: number;
    workspaceId: string;
    metadata: TokenMetadata;
    isChapterOpening: boolean;
    fonts: string[];
    editorLanguage: string;
    zoom?: number;
    printMode?: boolean;
    settledTextBoxes?: boolean;
    measurementBoxes?: ReadonlySet<MeasuredTextBox>;
    interaction?: ScorePageInteraction;
    overlays?: ScoreOverlaySettings;
  }>(),
  {
    zoom: 1,
    printMode: false,
    measurementBoxes: undefined,
    interaction: undefined,
    overlays: undefined,
  },
);
const emit = defineEmits<ScorePageEvents>();
const score = toRef(props, 'score');
const rtl = computed(() => props.score.pageSetup.melkiteRtl);
const selectedLyrics = computed(
  () => props.interaction?.selectedLyrics ?? null,
);
const selectedHeaderFooterElement = computed(
  () => props.interaction?.selectedHeaderFooterElement ?? null,
);
function isLyricsLocked(element: ScoreElement) {
  return props.interaction?.isLyricsLocked(element) ?? true;
}
const header = computed(
  () =>
    props.score.getHeaderForPage(
      props.page.physicalPageNumber,
      props.isChapterOpening,
    ).elements[0] as TextBoxElement | RichTextBoxElement,
);
const footer = computed(
  () =>
    props.score.getFooterForPage(
      props.page.physicalPageNumber,
      props.isChapterOpening,
    ).elements[0] as TextBoxElement | RichTextBoxElement,
);
const showHeaderRule = computed(() =>
  props.score.shouldShowHeaderRuleForPageIndex(
    props.page.physicalPageNumber,
    props.isChapterOpening,
  ),
);
const showFooterRule = computed(() =>
  props.score.shouldShowFooterRuleOnPage(
    props.page.physicalPageNumber,
    props.isChapterOpening,
  ),
);
const {
  resolvedDefaultLyricsStyle,
  displayedLyricMetricsContext,
  getResolvedMarginsForPage,
  getHeaderStyle,
  getFooterStyle,
  getHeaderHorizontalRuleStyle,
  getFooterHorizontalRuleStyle,
  getLyricStyle,
  getLeadingLyricHyphenStyle,
  getElementStyle,
  getMelismaStyle,
  getMelismaUnderscoreStyleInner,
  getMelismaHyphenStyle,
} = useScoreRendering(score, toRef(props, 'zoom'));

const footnoteRuleStyle = computed(() => {
  const margins = getResolvedMarginsForPage(props.page);
  const width =
    (margins.contentWidth *
      props.score.pageSetup.footnoteHorizontalRuleLength) /
    100;
  return {
    left: withZoom(
      props.score.pageSetup.melkiteRtl
        ? margins.contentRight - width
        : margins.contentLeft,
    ),
    top: withZoom(props.page.footnoteRuleTop ?? 0),
    width: withZoom(width),
    borderTopWidth: withZoom(props.page.footnoteRuleThickness),
    borderColor: props.score.pageSetup.footnoteRuleColor,
  };
});
function footnoteBodyAreaStyle(footnote: PageFootnote) {
  const margins = getResolvedMarginsForPage(props.page);
  return {
    left: withZoom(margins.contentLeft),
    top: withZoom(footnote.top),
    width: withZoom(margins.contentWidth),
    height: withZoom(footnote.height),
  };
}
// The placeholder follows the label, outside the layout.
function footnotePlaceholderStyle(footnote: PageFootnote) {
  const style = footnoteBodyStyles.value.get(footnote.id)!;
  return {
    ...style,
    transform: undefined,
    left: rtl.value ? undefined : style.left,
    right: rtl.value
      ? withZoom(props.score.pageSetup.pageWidth - footnote.labelX)
      : undefined,
    paddingInline: withZoom(4),
  };
}
const caret = computed(() =>
  props.printMode ? null : (props.interaction?.insertionCaret ?? null),
);
const caretElement = computed(() =>
  caret.value?.kind === 'element' ? caret.value.element : null,
);
const emptyFootnoteCaret = computed(() =>
  caret.value?.kind === 'emptyFootnote' ? caret.value : null,
);
// The caret is drawn on the inline end side after the last element. With
// physical offsets, that is the right side, mirrored for RTL scores.
const caretClass = computed(() => {
  const after = caret.value?.kind === 'element' && caret.value.after;
  return after !== rtl.value
    ? 'insertion-caret insertion-caret-right'
    : 'insertion-caret';
});
const showPageStartCaret = computed(
  () =>
    caret.value?.kind === 'page' &&
    caret.value.pageNumber === props.page.physicalPageNumber,
);
const pageStartCaretStyle = computed(() => {
  const margins = getResolvedMarginsForPage(props.page);
  const pageSetup = props.score.pageSetup;
  return {
    left: rtl.value ? undefined : withZoom(margins.contentLeft),
    right: rtl.value
      ? withZoom(pageSetup.pageWidth - margins.contentRight)
      : undefined,
    top: withZoom(props.page.contentTop),
    // With the inherited line height, one line is as tall as a neume box.
    fontSize: withZoom(pageSetup.neumeDefaultFontSize),
  } as CSSProperties;
});
const bodyMarkerTypography = computed(() =>
  footnoteMarkerStyle(props.score.paragraphStyles, 'body'),
);
const referenceMarkerTypography = computed(() =>
  footnoteMarkerStyle(props.score.paragraphStyles),
);
function markerCss(style: ReturnType<typeof footnoteMarkerStyle>) {
  const font = resolveFontStyle(style.fontFamily, style.fontStyle);
  return {
    fontSize: withZoom(style.fontSize),
    fontFamily: getFontFamilyWithFallback(font.cssFontFamily),
    fontStyle: font.cssFontStyle,
    fontWeight: font.cssFontWeight,
    color: style.color,
    textDecoration: style.textDecoration ?? undefined,
    WebkitTextStrokeWidth: withZoom(style.strokeWidth),
    WebkitTextStrokeColor: style.strokeColor,
    fontVariantCaps: style.fontVariantCaps ?? undefined,
    fontVariantNumeric: style.fontVariantNumeric ?? undefined,
    fontVariantLigatures: style.fontVariantLigatures ?? undefined,
    fontVariantAlternates: style.fontVariantAlternates ?? undefined,
  } as CSSProperties;
}
const bodyMarkerCss = computed(() => markerCss(bodyMarkerTypography.value));
const footnoteBodyStyles = computed(() => {
  return new Map(
    props.page.footnotes.map((footnote) => {
      const first = footnote.lines[0]?.elements[0];
      let style = resolveParagraphStyle(
        props.score.paragraphStyles,
        BUILT_IN_PARAGRAPH_STYLE_IDS.FootnoteText,
      );
      if (first && isRichTextBoxElement(first)) {
        const template = document.createElement('template');
        template.innerHTML = first.multipanel
          ? first.contentLeft
          : first.content;
        const paragraph = template.content.querySelector('p');
        const styleId = Array.from(paragraph?.classList ?? [])
          .map(richTextParagraphStyleIdFromClassName)
          .find((id) => id !== null);
        style = resolveParagraphStyle(
          props.score.paragraphStyles,
          styleId ?? getTextBoxParagraphStyleFallbackId(first.inline),
        );
      }
      const contextCss: CSSProperties = {
        ...markerCss(style),
        lineHeight: style.lineHeight ?? 'normal',
      };
      if (
        first &&
        (isSyllableElement(first) ||
          isMartyriaElement(first) ||
          isTempoElement(first))
      ) {
        contextCss.lineHeight = 'inherit';
        contextCss.fontFamily = props.score.pageSetup.neumeDefaultFontFamily;
        contextCss.fontSize = withZoom(
          props.score.pageSetup.neumeDefaultFontSize,
        );
      }
      return [
        footnote.id,
        {
          ...contextCss,
          left: withZoom(footnote.labelX),
          transform: rtl.value ? undefined : 'translateX(-100%)',
          top: withZoom(first?.y ?? footnote.top),
        },
      ] as const;
    }),
  );
});
const referenceMarkerCss = computed(() =>
  markerCss(referenceMarkerTypography.value),
);
function footnoteReferenceStyle(element: FootnoteAnchorElement) {
  return {
    ...referenceMarkerCss.value,
    top: withZoom(element.footnoteMarkerTop),
    left: !rtl.value ? withZoom(element.footnoteMarkerOffset) : undefined,
    right: rtl.value ? withZoom(element.footnoteMarkerOffset) : undefined,
  };
}

const inlinePageCenter = computed(() => {
  const margins = getResolvedMarginsForPage(props.page);
  return (rtl.value ? margins.right : margins.left) + margins.contentWidth / 2;
});

function getDeveloperGlueOverlays(
  page: Page,
  line: Line,
  lineIndex: number,
  pageIndex: number,
) {
  const diagnostics = line.diagnostics;

  if (
    !props.overlays?.showDeveloperPanels ||
    !props.overlays?.overlaysEnabled ||
    !props.overlays?.showGlueWidths ||
    diagnostics == null ||
    line.elements.length === 0
  ) {
    return [];
  }

  const barHeight = Math.max(3, score.value.pageSetup.lineHeight * 0.06);
  const barGap = Math.max(2, score.value.pageSetup.lineHeight * 0.03);
  const stackHeight = barHeight * 2 + barGap;
  const stackTop =
    line.elements[0].y +
    score.value.pageSetup.lineHeight * 0.45 -
    stackHeight / 2;
  const preferredTop = stackTop + barHeight + barGap;
  const resolvedMargins = getResolvedMarginsForPage(page);

  return diagnostics.glueOverlays.map((overlay, overlayIndex) => {
    const delta = overlay.actualWidth - overlay.preferredWidth;
    const actualFrame = getDeveloperGlueOverlayFrame(
      resolvedMargins,
      line,
      overlay.left,
      stackTop,
      overlay.actualWidth,
      barHeight,
    );
    const preferredFrame = getDeveloperGlueOverlayFrame(
      resolvedMargins,
      line,
      overlay.left,
      preferredTop,
      overlay.preferredWidth,
      barHeight,
    );
    const wrapperLeft = Math.min(actualFrame.left, preferredFrame.left);
    const wrapperTop = Math.min(actualFrame.top, preferredFrame.top);
    const wrapperRight = Math.max(
      actualFrame.left + actualFrame.width,
      preferredFrame.left + preferredFrame.width,
    );
    const wrapperBottom = Math.max(
      actualFrame.top + actualFrame.height,
      preferredFrame.top + preferredFrame.height,
    );

    return {
      actualNegative: overlay.actualWidth < 0,
      actualStyle: getDeveloperGlueOverlayStyle(
        actualFrame,
        wrapperLeft,
        wrapperTop,
      ),
      delta,
      key: `${pageIndex}-${lineIndex}-${overlay.ownerElementId ?? 'anon'}-${overlayIndex}`,
      preferredNegative: overlay.preferredWidth < 0,
      preferredStyle: getDeveloperGlueOverlayStyle(
        preferredFrame,
        wrapperLeft,
        wrapperTop,
      ),
      wrapperStyle: getDeveloperGlueOverlayWrapperStyle({
        height: wrapperBottom - wrapperTop,
        left: wrapperLeft,
        top: wrapperTop,
        width: wrapperRight - wrapperLeft,
      }),
    };
  });
}

// Key a line by its first element, so a line that only moves keeps its
// element wrappers instead of remounting them under another line's key.
function getLineKey(line: Line, lineIndex: number) {
  const id = line.elements[0]?.id;
  return id == null
    ? `line-index-${lineIndex}`
    : `line-${line.footnoteId ?? ''}-${id}`;
}

function getDeveloperBoxOverlays(page: Page, line: Line, lineIndex: number) {
  const diagnostics = line.diagnostics;

  if (
    !props.overlays?.showDeveloperPanels ||
    !props.overlays?.overlaysEnabled ||
    (!props.overlays?.showAnonymousBoxes &&
      !props.overlays?.showElementBoxes) ||
    diagnostics == null ||
    line.elements.length === 0
  ) {
    return [];
  }

  const height = Math.max(4, score.value.pageSetup.lineHeight * 0.08);
  const top = line.elements[0].y + score.value.pageSetup.lineHeight * 0.2;
  const resolvedMargins = getResolvedMarginsForPage(page);

  const overlays: BoxOverlayDiagnostics[] = [];

  if (props.overlays?.showAnonymousBoxes) {
    overlays.push(...diagnostics.anonymousBoxOverlays);
  }

  if (props.overlays?.showElementBoxes) {
    overlays.push(...diagnostics.nonAnonymousBoxOverlays);
  }

  return overlays.map((overlay, overlayIndex) => ({
    key: `${lineIndex}-${overlay.anonymous ? 'anon' : 'owned'}-${overlay.ownerElementId ?? 'none'}-${overlay.label ?? 'box'}-${overlayIndex}`,
    kind: getDeveloperBoxOverlayKind(overlay),
    label: overlay.label,
    style: getDeveloperOverlayStyle(
      getDeveloperGlueOverlayFrame(
        resolvedMargins,
        line,
        overlay.left,
        top,
        overlay.width,
        height,
      ),
    ),
  }));
}

function getDeveloperLyricBaselines(page: Page) {
  const resolvedMargins = getResolvedMarginsForPage(page);
  const context = displayedLyricMetricsContext.value;
  // Every lyric on the page sits on the same baseline, measured from the top
  // of its line.
  const lyricsBaseline = getLyricsBaseline(
    overlayDiagnosticsContext.value.neumeFontHeight,
    score.value.pageSetup.lyricsVerticalOffset,
    context.defaultCanonicalAscent,
  );

  return page.allLines.flatMap((line, lineIndex) => {
    const note = line.elements.find(
      (element): element is NoteElement =>
        element.elementType === ElementType.Note,
    );

    if (note == null) {
      return [];
    }

    return [
      {
        key: lineIndex,
        style: {
          left: withZoom(resolvedMargins.left),
          top: withZoomOffset(
            note.y + lyricsBaseline,
            context.defaultAscentShift,
          ),
          width: withZoom(resolvedMargins.contentWidth),
        } as StyleValue,
      },
    ];
  });
}

const guideStyleTop = computed(() => {
  return {
    top: withZoom(score.value.pageSetup.topMargin),
    width: withZoom(score.value.pageSetup.pageWidth),
  } as StyleValue;
});

const guideStyleBottom = computed(() => {
  return {
    bottom: withZoom(score.value.pageSetup.bottomMargin),
    width: withZoom(score.value.pageSetup.pageWidth),
  } as StyleValue;
});

function getGuideStyleLeft(page: Page) {
  const margins = getResolvedMarginsForPage(page);

  return {
    left: withZoom(margins.left),
    height: withZoom(score.value.pageSetup.pageHeight),
  } as StyleValue;
}

function getGuideStyleRight(page: Page) {
  const margins = getResolvedMarginsForPage(page);

  return {
    right: withZoom(margins.right),
    height: withZoom(score.value.pageSetup.pageHeight),
  } as StyleValue;
}

function getDeveloperBoxOverlayKind(overlay: BoxOverlayDiagnostics) {
  switch (overlay.label) {
    case 'line-start-reservation':
      return 'line-start-reservation';
    case 'martyria-shift':
      return 'martyria-shift';
    case 'lyric-collision':
      return 'lyric-collision';
    default:
      return overlay.anonymous ? 'anonymous' : 'owned';
  }
}

function getDeveloperOverlayBoxes(element: ScoreElement) {
  if (
    !props.overlays?.showDeveloperPanels ||
    !props.overlays?.overlaysEnabled
  ) {
    return [];
  }

  if (
    !props.overlays?.showInkBoundingBoxes &&
    !props.overlays?.showLyricBoundingBoxes &&
    !props.overlays?.showNeumeBoundingBoxes &&
    !props.overlays?.showCollisionRegions
  ) {
    return [];
  }

  const diagnostics = LayoutService.getElementOverlayDiagnostics(
    element,
    getNextElementOnSameLine(element),
    score.value.pageSetup,
    overlayDiagnosticsContext.value,
  );
  const boxes: Array<{
    height: number;
    kind: string;
    left: number;
    top: number;
    width: number;
  }> = [];

  if (
    props.overlays?.showNeumeBoundingBoxes &&
    diagnostics.advanceBox != null
  ) {
    boxes.push({ ...diagnostics.advanceBox, kind: 'neume' });
  }

  if (props.overlays?.showInkBoundingBoxes && diagnostics.inkBox != null) {
    boxes.push({ ...diagnostics.inkBox, kind: 'ink' });
  }

  if (props.overlays?.showLyricBoundingBoxes && diagnostics.lyricBox != null) {
    boxes.push({ ...diagnostics.lyricBox, kind: 'lyric' });
  }

  if (props.overlays?.showCollisionRegions) {
    boxes.push(
      ...diagnostics.collisionBoxes.map((box) => ({
        ...box,
        kind: 'collision',
      })),
    );
  }

  return boxes;
}

function getDeveloperOverlayStyle(box: {
  left: number;
  top: number;
  width: number;
  height: number;
}) {
  return {
    left: withZoom(box.left),
    top: withZoom(box.top),
    width: withZoom(box.width),
    height: withZoom(box.height),
  } as StyleValue;
}

function getDeveloperGlueOverlayFrame(
  resolvedMargins: ReturnType<typeof resolvePageMargins>,
  line: Line,
  logicalLeft: number,
  top: number,
  width: number,
  height: number,
) {
  const logicalRight = logicalLeft + width;
  const normalizedLogicalLeft = Math.min(logicalLeft, logicalRight);
  const normalizedLogicalRight = Math.max(logicalLeft, logicalRight);
  const normalizedWidth = normalizedLogicalRight - normalizedLogicalLeft;
  const physicalLeft = rtl.value
    ? resolvedMargins.contentRight - line.indentation - normalizedLogicalRight
    : resolvedMargins.contentLeft + line.indentation + normalizedLogicalLeft;

  return {
    height,
    left: physicalLeft,
    top,
    width: normalizedWidth,
  };
}

function getDeveloperGlueOverlayWrapperStyle(frame: {
  height: number;
  left: number;
  top: number;
  width: number;
}) {
  return {
    left: withZoom(frame.left),
    top: withZoom(frame.top),
    width: withZoom(frame.width),
    height: withZoom(frame.height),
  } as StyleValue;
}

function getDeveloperGlueOverlayStyle(
  frame: { height: number; left: number; top: number; width: number },
  wrapperLeft: number,
  wrapperTop: number,
) {
  return {
    left: withZoom(frame.left - wrapperLeft),
    top: withZoom(frame.top - wrapperTop),
    width: withZoom(frame.width),
    height: withZoom(frame.height),
  } as StyleValue;
}

function getNextElementOnSameLine(element: ScoreElement) {
  const index = score.value.staff.elements.indexOf(element);

  if (index < 0 || index + 1 >= score.value.staff.elements.length) {
    return null;
  }

  return score.value.staff.elements[index + 1].line === element.line
    ? score.value.staff.elements[index + 1]
    : null;
}

function getAdjustmentRatioStyle(line: Line, page: Page) {
  const resolvedLyricsStyle = resolvedDefaultLyricsStyle.value;
  const fontSize = resolvedLyricsStyle.fontSize * 0.8;
  const gap = fontSize * 0.5;
  const margins = getResolvedMarginsForPage(page);

  return {
    position: 'absolute',
    left: withZoom(
      rtl.value
        ? margins.left - gap - fontSize * 3
        : score.value.pageSetup.pageWidth - margins.right + gap,
    ),
    width: withZoom(fontSize * 3),
    textAlign: 'right',
    top: withZoom(
      line.elements[0].y + score.value.pageSetup.lineHeight / 3 - fontSize / 2,
    ),
    fontSize: withZoom(fontSize),
    fontFamily: resolvedLyricsStyle.fontFamily,
    color: score.value.pageSetup.gorgonDefaultColor,
  } as StyleValue;
}

const overlayDiagnosticsContext = computed(() =>
  LayoutService.createOverlayDiagnosticsContext(score.value.pageSetup),
);

function richTextGeometry({ width, height, y }: RichTextBoxElement) {
  if (props.settledTextBoxes) {
    return { width, height, y };
  }
}

// A neume is centered in its box, which lyrics may widen.
function getNeumeExtent(element: ScoreElement) {
  const { neumeWidth } = element as NoteElement | MartyriaElement;
  return {
    x: element.x + (element.width - neumeWidth) / 2,
    width: neumeWidth,
  };
}

// Editor-only measure tint behind the neumes of each main-staff line.
function getMeasureBands(line: Line) {
  const feedback = props.interaction?.measureFeedback;
  if (
    props.printMode ||
    feedback == null ||
    (feedback.spans.spans.length === 0 &&
      feedback.currentSpans.spans.length === 0) ||
    line.footnoteId != null ||
    line.elements.length === 0
  ) {
    return [];
  }

  const neumes = line.elements.filter(isTintedElement);
  if (neumes.length === 0) {
    return [];
  }
  const bandElements = neumes.map((element) => ({
    index: element.index,
    ...getNeumeExtent(element),
  }));
  const top = Math.min(...neumes.map((element) => element.y));
  // One line of the neume font: the height of a neume box, which inherits
  // the same line height.
  const fontSize = withZoom(score.value.pageSetup.neumeDefaultFontSize);
  const first = neumes[0].index;
  const last = neumes[neumes.length - 1].index;

  return [feedback.spans, feedback.currentSpans].flatMap((index) =>
    findMeasureSpans(index, first, last).flatMap((spanIndex) => {
      const span = index.spans[spanIndex];
      const band = getMeasureBand(bandElements, span);
      if (band == null) {
        return [];
      }
      return [
        {
          key: `measure-${span.kind}-${spanIndex}-${first}`,
          classes: [
            `measure-tint-${span.kind}`,
            {
              'continues-before': band.continuesBefore,
              'continues-after': band.continuesAfter,
              open: span.open && !band.continuesAfter,
            },
          ],
          style: {
            [rtl.value ? 'right' : 'left']: withZoom(band.left),
            top: withZoom(top),
            width: withZoom(band.right - band.left),
            fontSize,
            height: '1lh',
          } as StyleValue,
        },
      ];
    }),
  );
}

// Editor-only marks for bars that the style does not print.
function getLineBarTicks(line: Line) {
  const { measureFeedback, selectedBar = null } = props.interaction ?? {};
  const show = measureFeedback?.barTicks;
  if (
    props.printMode ||
    show == null ||
    (show === 'selected' && selectedBar == null) ||
    line.elements.length === 0
  ) {
    return [];
  }

  const { elements } = line;
  const tickElements = elements.map((element) => {
    const { x, width } = isTintedElement(element)
      ? getNeumeExtent(element)
      : element;
    return { element, left: x, right: x + width };
  });
  // A line's first element can start a measure.
  const staff = props.score.getStaffForElement(elements[0]);
  const barBefore =
    staff === undefined
      ? null
      : getBarAt(staff, { index: elements[0].index - 1, position: 'after' });
  const neumes = elements.filter(isTintedElement);
  const top = Math.min(
    ...(neumes.length > 0 ? neumes : elements).map((element) => element.y),
  );
  const { neumeDefaultFontSize } = score.value.pageSetup;
  const fontSize = withZoom(neumeDefaultFontSize);

  // The measures of the last layout, if it covered this staff, else the bars.
  const derivation =
    staff === undefined
      ? undefined
      : getLastBarAnalysis(toRaw(staff.elements))?.derivation;
  const measureEnd =
    staff === undefined
      ? () => null
      : derivation === undefined
        ? (position: BeatBoundary) => getMeasureEnd(staff, position)
        : (position: BeatBoundary) =>
            getDerivedMeasureEnd(derivation, position);
  return getBarTicks(
    tickElements,
    barBefore,
    measureEnd,
    neumeDefaultFontSize / 2,
  ).flatMap(({ bar, kind, inside, x }, i) => {
    const selected = toRaw(bar) === toRaw(selectedBar);
    if (show === 'selected' && !selected) {
      return [];
    }
    return [
      {
        key: `bar-tick-${i}`,
        bar,
        classes: [kind, { inside, selected }],
        style: {
          [rtl.value ? 'right' : 'left']: withZoom(x),
          direction: rtl.value ? 'rtl' : undefined,
          top: withZoom(top),
          fontSize,
        } as StyleValue,
      },
    ];
  });
}

function getBarWarning(element: ScoreElement) {
  return props.printMode
    ? null
    : (props.interaction?.measureFeedback?.warnings.get(toRaw(element)) ??
        null);
}

function isSelected(element: ScoreElement) {
  return props.interaction?.isSelected(element) ?? false;
}
function isAudioSelected(element: ScoreElement) {
  return props.interaction?.isAudioSelected(element) ?? false;
}
const elementKeys = new WeakMap<ScoreElement, number>();
let nextElementKey = 0;
function getElementKey(element: ScoreElement) {
  const raw = toRaw(element);
  let key = elementKeys.get(raw);
  if (key === undefined) {
    key = nextElementKey++;
    elementKeys.set(raw, key);
  }
  return key;
}
function isMelisma(element: NoteElement) {
  return element.melismaWidth > 0;
}
function hasActiveKeepWithNext(element: ScoreElement) {
  return isKeepWithNextActive(
    element,
    props.score.getStaffForElement(element)?.elements[element.index + 1] ??
      null,
  );
}

const localRefs = new Map<string, unknown>();
// A child remounted under a new key (e.g. a lyric that moved to an earlier
// line) can be mounted before its old instance is unmounted, and both share
// its name. Each callback therefore clears only the instance it set, so
// callbacks must not be cached by name.
function setTemplateRef(name: string) {
  let current: unknown;
  return (instance: unknown) => {
    if (instance != null) {
      current = instance;
      localRefs.set(name, instance);
    } else if (localRefs.get(name) === current) {
      localRefs.delete(name);
    }
  };
}
// Ref keys stay private to the page. Callers identify a child by its model
// object, or by its header/footer region on this page.
function getElementRef<T = unknown>(element: ScoreElement): T | undefined {
  return localRefs.get(`element-${getElementKey(element)}`) as T | undefined;
}
function getLyricsRef(element: ScoreElement) {
  return localRefs.get(`lyrics-${getElementKey(element)}`) as
    InstanceType<typeof ContentEditable> | undefined;
}
function getAnnotationRef(parent: ScoreElement, annotationIndex: number) {
  return localRefs.get(
    `annotation-${getElementKey(parent)}-${annotationIndex}`,
  ) as InstanceType<typeof Annotation> | undefined;
}
function getHeaderFooterRef<T = unknown>(
  region: 'header' | 'footer',
): T | undefined {
  return localRefs.get(`${region}-${props.pageIndex}`) as T | undefined;
}
function getPageIndex() {
  return props.pageIndex;
}

async function whenReady() {
  await nextTick();
  await Promise.all(
    [...localRefs.values()].map((instance) => {
      if (
        instance != null &&
        typeof instance === 'object' &&
        'whenReady' in instance &&
        typeof instance.whenReady === 'function'
      ) {
        return instance.whenReady();
      }
    }),
  );
  await nextTick();
}
function shouldRender(element: ScoreElement) {
  return props.measurementBoxes?.has(element as MeasuredTextBox) ?? true;
}

function elementsToRender(elements: ScoreElement[]) {
  return props.measurementBoxes === undefined
    ? elements
    : elements.filter(shouldRender);
}

async function measureTextBoxes(
  resizable: ReadonlySet<MeasuredTextBox>,
): Promise<TextBoxHeightMeasurement[]> {
  const boxes = [
    ...(props.score.pageSetup.showHeader
      ? [{ element: header.value, name: `header-${props.pageIndex}` }]
      : []),
    ...props.page.allLines.flatMap((line) =>
      line.elements.map((element) => ({
        element,
        name: `element-${getElementKey(element)}`,
      })),
    ),
    ...(props.score.pageSetup.showFooter
      ? [{ element: footer.value, name: `footer-${props.pageIndex}` }]
      : []),
  ];
  return Promise.all(
    boxes
      .filter(
        ({ element }) =>
          resizable.has(element as MeasuredTextBox) && shouldRender(element),
      )
      .map(async ({ name }) => {
        const component = localRefs.get(name) as
          InstanceType<typeof TextBox | typeof TextBoxRich> | undefined;
        if (component == null) {
          throw new Error('TEXT_BOX_MEASUREMENT_FAILED');
        }
        return component.measureTextBox();
      }),
  );
}
defineExpose({
  getElementRef,
  getLyricsRef,
  getAnnotationRef,
  getHeaderFooterRef,
  getPageIndex,
  whenReady,
  measureTextBoxes,
});
</script>
<style scoped>
/* Editor-only measure tint, behind the neumes. Squared off where a measure
   continues on another line; a dashed end while its bar is not typed yet. */
.measure-tint {
  position: absolute;
  pointer-events: none;
  border-radius: calc(4px * var(--zoom, 1));
}

.measure-tint.continues-before {
  border-start-start-radius: 0;
  border-end-start-radius: 0;
}

.measure-tint.continues-after {
  border-start-end-radius: 0;
  border-end-end-radius: 0;
}

.measure-tint-even {
  background-color: var(--chrome-paper-measure-tint-alt);
}

.measure-tint-odd {
  background-color: var(--chrome-paper-measure-tint-alt-2);
}

.measure-tint-current {
  background-color: var(--chrome-paper-measure-tint);
}

.measure-tint-current.open {
  border-inline-end: 1px dashed var(--chrome-paper-measure-edge);
  border-start-end-radius: 0;
  border-end-end-radius: 0;
}

/* Editor-only mark for a bar that is not printed. It takes no room; the box
   around the line is only easier to click. */
.bar-tick {
  position: absolute;
  z-index: 1;
  width: calc(9px * var(--zoom, 1));
  height: 1lh;
  margin-inline-start: calc(-4.5px * var(--zoom, 1));
  cursor: pointer;
}

/* Above the neume, where a printed bar would be. */
.bar-tick.inside {
  height: 0.45lh;
}

/* A bracket at each end of a measure, opening toward it. The end of one is
   before the middle, and the start of the next after it. */
.bar-tick::before,
.bar-tick::after {
  content: '';
  position: absolute;
  inset-block: 0;
  box-sizing: border-box;
  width: calc(4px * var(--zoom, 1));
  border: 0 solid var(--chrome-paper-bar-tick);
}

.bar-tick.end::before,
.bar-tick.both::before {
  inset-inline-end: 50%;
  border-block-width: calc(1px * var(--zoom, 1));
  border-inline-end-width: calc(1px * var(--zoom, 1));
}

.bar-tick.start::after,
.bar-tick.both::after {
  inset-inline-start: 50%;
  border-block-width: calc(1px * var(--zoom, 1));
  border-inline-start-width: calc(1px * var(--zoom, 1));
}

/* A bar from another style, which marks nothing here. */
.bar-tick.other::after {
  inset-inline-start: 50%;
  border-inline-start-width: calc(1px * var(--zoom, 1));
  opacity: 0.5;
}

.bar-tick.selected {
  background-color: rgb(238, 232, 170, 0.7);
}

.footnote-rule {
  position: absolute;
  border-top-style: solid;
}
.footnote-label,
.footnote-reference {
  position: absolute;
  padding: 0;
  border: 0;
  background: transparent;
  color: black;
  font-family: serif;
  font-weight: normal;
  line-height: 1;
}
.footnote-reference {
  cursor: default;
  pointer-events: none;
  user-select: none;
  z-index: 1;
  white-space: nowrap;
}
.footnote-label {
  cursor: default;
  white-space: nowrap;
}
.footnote-body {
  position: absolute;
}
.footnote-body.active {
  outline: 1px dashed color-mix(in srgb, currentColor 35%, transparent);
  outline-offset: 2px;
  background: color-mix(in srgb, currentColor 3%, transparent);
}
.footnote-placeholder,
.page-start-caret {
  position: absolute;
  pointer-events: none;
  user-select: none;
  /* Keeps one line of height for the caret when there is no text. */
  min-height: 1lh;
}
.footnote-placeholder {
  white-space: nowrap;
}
.placeholder-text {
  font-style: italic;
  opacity: 0.45;
}
.footnote-body-marker {
  display: inline-block;
  line-height: 1;
}
.footnote-overflow-area {
  position: absolute;
  left: 0;
  background: white;
  outline: 1px dashed #b91c1c;
  pointer-events: none;
}
.footnote-overflow {
  position: absolute;
  box-sizing: border-box;
  overflow: auto;
  left: 0;
  padding: 0.25rem;
  background: white;
  color: #b91c1c;
  z-index: 30;
}

.guide-line-vl {
  border-left: 1px solid black;
  position: absolute;
}

.guide-line-vr {
  border-right: 1px solid black;
  position: absolute;
}

.guide-line-ht {
  border-top: 1px solid black;
  position: absolute;
}

.guide-line-hb {
  border-bottom: 1px solid black;
  position: absolute;
}

.developer-overlay-box {
  position: absolute;
  pointer-events: none;
  border: 1px dashed #2563eb;
}

.developer-lyric-baseline {
  position: absolute;
  z-index: 30;
  pointer-events: none;
  border-top: 1px solid #d946ef;
  transform: translateY(-100%);
}

.developer-glue-overlay {
  position: absolute;
  pointer-events: none;
  opacity: 0.75;
}

.developer-glue-preferred {
  --developer-glue-preferred-border: rgb(14 116 144 / 80%);
  position: absolute;
  box-sizing: border-box;
  border: 1px solid var(--developer-glue-preferred-border);
  background-size: 100% 100%;
}

.developer-glue-actual {
  --developer-glue-actual-fill: rgb(14 116 144 / 35%);
  position: absolute;
  border: 1px solid rgb(14 116 144 / 55%);
  background: var(--developer-glue-actual-fill);
}

.developer-glue-overlay.stretch .developer-glue-preferred {
  --developer-glue-preferred-border: rgb(3 105 161 / 85%);
}

.developer-glue-overlay.stretch .developer-glue-actual {
  --developer-glue-actual-fill: rgb(3 105 161 / 28%);
}

.developer-glue-overlay.shrink .developer-glue-preferred {
  --developer-glue-preferred-border: rgb(180 83 9 / 85%);
}

.developer-glue-overlay.shrink .developer-glue-actual {
  --developer-glue-actual-fill: rgb(217 119 6 / 24%);
}

.developer-glue-preferred.negative {
  background-image: repeating-linear-gradient(
    135deg,
    transparent 0 4px,
    var(--developer-glue-preferred-border) 4px 7px
  );
}

.developer-glue-actual.negative {
  background-image:
    repeating-linear-gradient(
      135deg,
      transparent 0 4px,
      rgb(255 255 255 / 45%) 4px 7px
    ),
    linear-gradient(
      var(--developer-glue-actual-fill),
      var(--developer-glue-actual-fill)
    );
}

.developer-box-overlay {
  position: absolute;
  pointer-events: none;
  border: 1px solid rgb(190 24 93 / 75%);
  background: rgb(244 114 182 / 16%);
}

.developer-box-overlay.owned {
  border-color: rgb(37 99 235 / 75%);
  background: rgb(96 165 250 / 16%);
}

.developer-box-overlay.line-start-reservation {
  border-color: rgb(147 51 234 / 75%);
  background: rgb(192 132 252 / 16%);
}

.developer-box-overlay.martyria-shift {
  border-color: rgb(217 119 6 / 80%);
  background: rgb(251 191 36 / 16%);
}

.developer-box-overlay.lyric-collision {
  border-color: rgb(22 163 74 / 80%);
  background: rgb(74 222 128 / 16%);
}

.developer-overlay-box.ink {
  border-color: #ef4444;
}

.developer-overlay-box.lyric {
  border-color: #16a34a;
}

.developer-overlay-box.collision {
  border-color: #f59e0b;
}

.adjustment-ratio {
  pointer-events: none;
  white-space: nowrap;
  font-variant-numeric: lining-nums tabular-nums;
}

.lyrics {
  min-height: 1.6rem;
  text-align: center;
  position: relative;
}

.header-footer-hr {
  position: absolute;
  border-top-style: solid;
}

.line {
  display: flex;
  flex-direction: row;
  flex-wrap: wrap;
  width: 100%;
}

.element-box {
  position: absolute;
}

/* Marks the insertion point at the start of the staff (before the first
   element), at the end (after the last element), or, in an empty staff, where
   its first element will go. The box's height sets the caret's height. */
.insertion-caret::before {
  content: '';
  position: absolute;
  top: 0;
  bottom: 0;
  left: var(--caret-offset, 0);
  width: max(1px, calc(2px * var(--zoom, 1)));
  background: currentColor;
  pointer-events: none;
  animation: insertion-caret-blink 1s steps(1) infinite;
}

.insertion-caret.insertion-caret-right::before {
  left: auto;
  right: var(--caret-offset, 0);
}

.element-box.insertion-caret {
  --caret-offset: calc(-4px * var(--zoom, 1));
}

@keyframes insertion-caret-blink {
  50% {
    opacity: 0;
  }
}

.neume-box {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;

  position: relative;
}

.lyrics-container {
  min-height: 1.6rem;
  min-width: 100%;
  text-align: center;
  position: absolute;
  white-space: nowrap;
}

.leading-lyric-hyphen {
  position: absolute;
  pointer-events: none;
}

.melisma {
  position: absolute;
  display: inline;
  overflow: hidden !important;
  white-space: pre;
}

.melisma-underscore {
  /* Anchor to the rendered baseline without changing lyric alignment. */
  display: inline-block;
  width: 0;
  height: 0;
}

.melisma.full {
  left: 0;
}

.melisma.fullRtl {
  right: 0;
}

.melisma-hyphen {
  position: absolute;
}

.melisma-inner {
  /* The static position follows the baseline anchor. Keep the containing
     block at lyrics-container so full melismas can start at its left edge. */
  position: absolute;
  height: 0;
  transform: translateY(-100%);
}

.melisma-text {
  opacity: 0.5;
}

.page.print .text-box-container,
.page.print .rich-text-box-container,
.page.print .drop-cap-container,
.page.print .mode-key-container,
.page.print .image-box-container,
.page.print .selectedAnnotation,
.page.print .selectedAlternateLine,
.page.print .element-box :deep(.text-box),
.page.print .element-box :deep(.rich-text-editor),
.page.print .element-box :deep(.inline-container),
.page.print .element-box :deep(.text-box.multipanel) {
  border: none;
  outline: none;
}

.page.print .page-break,
.page.print .line-break,
.page.print .page-break-2,
.page.print .line-break-2,
.page.print .keep-with-next,
.page.print .element-box :deep(.handle),
.page.print .element-box :deep(.ck-widget__type-around) {
  display: none !important;
}

.page.print .element-box :deep(.ck-widget) {
  outline: none !important;
}

.page.print .neume-box .selected,
.page.print .neume-box .audio-selected {
  background-color: initial;
}

.page.print .melisma-text {
  opacity: 1;
}

.page.print .element-box :deep(.rich-text-editor) {
  overflow: visible !important;
}

.lyrics:focus {
  outline: none;
}

.neume-box .selected {
  background-color: rgb(238, 232, 170, 0.7);
}

.neume-box .audio-selected {
  background-color: rgba(152, 251, 152, 0.5);
}

.selectedTextbox {
  outline: 1px solid goldenrod;
}

.selectedTextbox:deep(.handle) {
  display: inline;
}

.selectedImagebox {
  border: 1px solid goldenrod;
}

.selectedAlternateLine {
  outline: 1px solid goldenrod;
}

.selectedLyrics {
  border: 1px solid goldenrod;
}

.selectedMelisma {
  display: none;
}

.keep-with-next {
  position: absolute;
  top: calc(-10px * var(--zoom, 1));
}

.keep-with-next > svg {
  height: calc(16px * var(--zoom, 1));
  width: calc(16px * var(--zoom, 1));
}

.page-break {
  position: absolute;
  top: calc(-10px * var(--zoom, 1));
}

.page-break > svg {
  height: calc(16px * var(--zoom, 1));
  width: calc(16px * var(--zoom, 1));
}

.line-break {
  position: absolute;
  top: calc(-10px * var(--zoom, 1));
}

.line-break > svg {
  height: calc(16px * var(--zoom, 1));
  width: calc(16px * var(--zoom, 1));
}

.page-break-2 {
  position: absolute;
  top: calc(-16px * var(--zoom, 1));
}

.page-break-2 > svg {
  height: calc(16px * var(--zoom, 1));
  width: calc(16px * var(--zoom, 1));
}

.line-break-2 {
  position: absolute;
  top: calc(-18px * var(--zoom, 1));
}

.line-break-2 > svg {
  height: calc(16px * var(--zoom, 1));
  width: calc(16px * var(--zoom, 1));
}

@media print {
  .text-box-container {
    border: none;
    outline: none;
  }

  .drop-cap-container {
    border: none;
    outline: none;
  }

  .mode-key-container {
    border: none;
    outline: none;
  }

  .image-box-container {
    border: none;
    outline: none;
  }

  .selectedLyrics {
    border: none;
    outline: none;
  }

  .melisma-text {
    opacity: 1;
  }
}

@media print {
  .page-break,
  .line-break,
  .page-break-2,
  .line-break-2,
  .keep-with-next {
    display: none !important;
  }
}
</style>
