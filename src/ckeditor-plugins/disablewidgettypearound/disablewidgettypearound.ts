import { Plugin, WidgetTypeAround } from 'ckeditor5';

// Widget is required by images, tables, and neumes, but CKEditor's type-around
// UI adds block-widget insertion handles and keyboard behavior we do not want.
export default class DisableWidgetTypeAround extends Plugin {
  public static get pluginName() {
    return 'DisableWidgetTypeAround' as const;
  }

  public static get requires() {
    return [WidgetTypeAround] as const;
  }

  public init() {
    this.editor.plugins
      .get(WidgetTypeAround)
      .forceDisabled('NeanesHeadlessRichText');
  }
}
