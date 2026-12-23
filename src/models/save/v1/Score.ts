import type { ScoreElement } from '@/models/save/v1/Element';

import type { Bar } from './Bar';
import { Footers } from './Footers';
import type { Footnote } from './Footnote';
import { Headers } from './Headers';
import type { InitialMartyriaStyle } from './InitialMartyriaStyle';
import { PageSetup } from './PageSetup';
import type { ParagraphStyle } from './Style';

const ScoreVersion: string = '1.1';

export { ScoreVersion };

export class DocumentProperties {
  public title: string | undefined = undefined;
  public author: string | undefined = undefined;
}

export class Score {
  public version: string = ScoreVersion;
  public appVersion: string = APP_VERSION;
  public documentProperties: DocumentProperties | undefined = undefined;
  public pageSetup: PageSetup = new PageSetup();
  public paragraphStyles: ParagraphStyle[] = [];
  public initialMartyriaStyles: InitialMartyriaStyle[] | undefined = undefined;
  public defaultInitialMartyriaStyleId: string | undefined = undefined;
  public headers: Headers = new Headers();
  public footers: Footers = new Footers();
  public staff: Staff = new Staff();
  public footnotes: Footnote[] | undefined = undefined;
}

export class Staff {
  public elements: ScoreElement[] = [];
  public startBar: Bar | undefined = undefined;
  public lyrics: LyricSetup = new LyricSetup();
}

export class LyricSetup {
  public locked: boolean | undefined = undefined;
  public text: string = '';
}
