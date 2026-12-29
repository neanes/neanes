<template>
  <span class="rich-text-music-sign" dir="ltr" :style="lineStyle">
    <span class="line" aria-hidden="true" />
    <span class="glyphs" :style="glyphStyle">
      <span class="ink-room" :style="inkRoomStyle" aria-hidden="true" />
      <NeumeGlyph v-if="sign.kind === 'tempo'" :neume="sign.neume" />
      <NeumeBoxMartyria v-else embedded :neume="martyria!" :page-setup />
    </span>
  </span>
</template>

<script setup lang="ts">
import type { CSSProperties } from 'vue';
import { computed } from 'vue';

import {
  DEFAULT_MUSIC_SIGN_LINE_HEIGHT,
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

const martyria = computed(() =>
  props.sign.kind === 'tempo'
    ? null
    : LayoutService.createDrawnMusicSignMartyria(
        props.sign,
        props.resolved,
        props.pageSetup,
      ),
);

const lineStyle = computed(() => {
  const { lineHeight = DEFAULT_MUSIC_SIGN_LINE_HEIGHT } = props.sign;
  return {
    '--line-height': lineHeight,
    // The part of the line height below the font's descent, where 1lh is the
    // font's own line height.
    '--half-leading':
      lineHeight === 'normal' ? '0px' : `max(0px, (${lineHeight}em - 1lh) / 2)`,
  };
});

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

// The variables are 0 or 1, and TextBoxRich sets them.
const inkRoomStyle = computed((): CSSProperties => {
  const { above, below } = getMusicSignRoom(
    props.pageSetup.neumeDefaultFontFamily,
    martyria.value,
  );
  return {
    height: `calc(var(--sign-ink-above, 0) * ${above}em + var(--sign-ink-below, 0) * ${below}em)`,
    verticalAlign: `calc(var(--sign-ink-below, 0) * ${-below}em)`,
  };
});
</script>

<style scoped>
/* In the font of the text around it, so that the line height is centered on that
   text. */
.rich-text-music-sign {
  display: inline-block;
  line-height: normal;
  margin-bottom: calc(var(--sign-trim-below, 0) * -1 * var(--half-leading));
  text-indent: 0;
  white-space: nowrap;
}

.line {
  line-height: var(--line-height);
}

/* The glyphs take no height themselves. The line height of their font is far
   taller than they are. */
.glyphs {
  display: inline-block;
  position: relative;
  font-style: normal;
  font-weight: normal;
  letter-spacing: normal;
  line-height: 0;
}

.ink-room {
  display: inline-block;
  width: 0;
}
</style>
