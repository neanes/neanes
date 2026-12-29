import 'ckeditor5';

import type { MusicSignConfig } from '../musicsign';

declare module 'ckeditor5' {
  interface EditorConfig {
    musicSign?: MusicSignConfig;
  }
}
