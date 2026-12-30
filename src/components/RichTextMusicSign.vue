<template>
  <span class="rich-text-music-sign" dir="ltr">
    <span class="glyphs" :style="glyphStyle">
      <span class="room" :style="roomStyle" aria-hidden="true" />
      <NeumeGlyph v-if="sign.kind === 'tempo'" :neume="sign.neume" />
      <NeumeBoxMartyria v-else embedded :neume="martyria!" :page-setup />
    </span>
  </span>
</template>

<script setup lang="ts">
import type { CSSProperties } from 'vue';
import { computed } from 'vue';

import type { MusicSignData } from '@/ckeditor-plugins/musicsign/musicsigndata';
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

const martyria = computed(() =>
  props.sign.kind === 'tempo'
    ? null
    : LayoutService.createDrawnMusicSignMartyria(
        props.sign,
        props.resolved,
        props.pageSetup,
      ),
);

const glyphStyle = computed((): CSSProperties => {
  const { pageSetup } = props;
  const fontFamily = pageSetup.neumeDefaultFontFamily;
  const { size = pageSetup.neumeDefaultFontSize } = props.sign;
  const { capitalHeight } = fontService.getMetrics(fontFamily);
  return {
    color:
      props.sign.kind === 'tempo'
        ? pageSetup.tempoDefaultColor
        : pageSetup.martyriaDefaultColor,
    fontFamily,
    fontSize:
      size === 'text'
        ? // The size whose capitals are as tall as those of the text around it.
          `${1 / capitalHeight}cap`
        : `${size}px`,
    marginInline: `${LayoutService.getMusicSignMargin(pageSetup)}em`,
    top: `${getMusicSignBaselineOffset(fontFamily)}em`,
    WebkitTextStrokeWidth: `${
      (props.sign.kind === 'tempo'
        ? pageSetup.tempoDefaultStrokeWidth
        : pageSetup.martyriaDefaultStrokeWidth) / pageSetup.neumeDefaultFontSize
    }em`,
  };
});

// A sign takes the room that any plain one needs, so that signs of one size are
// equally tall. What is attached to it can reach further. The variables are 0
// or 1, and TextBoxRich sets them.
const roomStyle = computed((): CSSProperties => {
  const fontFamily = props.pageSetup.neumeDefaultFontFamily;
  const plain = getMusicSignRoom(fontFamily, null);
  const full = getMusicSignRoom(fontFamily, martyria.value);
  const above = `${plain.above}em + var(--sign-ink-above, 0) * ${full.above - plain.above}em`;
  const below = `(1 - var(--sign-trim-below, 0)) * ${plain.below}em + var(--sign-ink-below, 0) * ${full.below - plain.below}em`;
  return {
    height: `calc(${above} + ${below})`,
    verticalAlign: `calc(-1 * (${below}))`,
  };
});
</script>

<style scoped>
/* Only .room gives a sign its height. The line height of the neume font is far
   taller than its glyphs. */
.rich-text-music-sign {
  display: inline-block;
  line-height: 0;
  text-indent: 0;
  white-space: nowrap;
}

.glyphs {
  display: inline-block;
  position: relative;
  font-style: normal;
  font-weight: normal;
  letter-spacing: normal;
}

.room {
  display: inline-block;
  width: 0;
}
</style>
