<template>
  <span class="rich-text-music-sign" dir="ltr" :style="style">
    <span class="room" :style="roomStyle" aria-hidden="true" />
    <NeumeGlyph v-if="sign.kind === 'tempo'" :neume="sign.neume" />
    <NeumeBoxMartyria v-else embedded :neume="martyria!" :page-setup />
  </span>
</template>

<script setup lang="ts">
import type { CSSProperties } from 'vue';
import { computed } from 'vue';

import {
  createMartyriaElementFromSign,
  type MusicSignData,
} from '@/ckeditor-plugins/musicsign/musicsigndata';
import NeumeBoxMartyria from '@/components/NeumeBoxMartyria.vue';
import NeumeGlyph from '@/components/NeumeGlyph.vue';
import type { ResolvedMartyriaSign } from '@/models/Element';
import type { PageSetup } from '@/models/PageSetup';
import { fontService } from '@/services/FontService';
import { LayoutService } from '@/services/LayoutService';
import {
  getMusicSignBaselineOffset,
  getMusicSignRoom,
} from '@/services/MusicSignMetrics';

const props = defineProps<{
  sign: MusicSignData;
  resolved: ResolvedMartyriaSign | null;
  pageSetup: PageSetup;
}>();

const martyria = computed(() => {
  if (props.sign.kind === 'tempo') {
    return null;
  }
  const element = createMartyriaElementFromSign(props.sign, props.resolved);
  // Outside the music, such as in a header, there is no note to show.
  element.error ||= props.resolved === null;
  LayoutService.getMartyriaWidth(element, props.pageSetup);
  return element;
});

const style = computed((): CSSProperties => {
  const { pageSetup } = props;
  const fontFamily = pageSetup.neumeDefaultFontFamily;
  const { capitalHeight } = fontService.getMetrics(fontFamily);
  return {
    color:
      props.sign.kind === 'tempo'
        ? pageSetup.tempoDefaultColor
        : pageSetup.martyriaDefaultColor,
    fontFamily,
    // The size whose capitals are as tall as those of the text around it.
    fontSize: `${1 / capitalHeight}cap`,
    top: `${getMusicSignBaselineOffset(fontFamily)}em`,
    WebkitTextStrokeWidth: `${
      (props.sign.kind === 'tempo'
        ? pageSetup.tempoDefaultStrokeWidth
        : pageSetup.martyriaDefaultStrokeWidth) / pageSetup.neumeDefaultFontSize
    }em`,
  };
});

const roomStyle = computed((): CSSProperties => {
  const { above, below } = getMusicSignRoom(
    props.pageSetup.neumeDefaultFontFamily,
    martyria.value,
  );
  return {
    height: `${above + below}em`,
    verticalAlign: `${-below}em`,
  };
});
</script>

<style scoped>
/* Only the room gives the sign its height, so the font's own line height, which
   is far taller than its signs, does not spread the lines of text. */
.rich-text-music-sign {
  display: inline-block;
  position: relative;
  font-style: normal;
  font-weight: normal;
  letter-spacing: normal;
  line-height: 0;
  text-indent: 0;
  white-space: nowrap;
}

.room {
  display: inline-block;
  width: 0;
}
</style>
