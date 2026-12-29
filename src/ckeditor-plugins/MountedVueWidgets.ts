import type { ModelElement } from 'ckeditor5';
import { render as renderVue, type VNode } from 'vue';

interface MountedWidget {
  host: HTMLElement;
  modelElement: ModelElement;
}

/**
 * The Vue content of a plugin's widgets. Each widget's editing view holds a
 * raw element, and this renders a component into it. Drawing again changes
 * neither the editor's model nor its view.
 */
export class MountedVueWidgets {
  private readonly widgets = new Set<MountedWidget>();
  private pruneTimer: number | null = null;

  constructor(
    private readonly draw: (modelElement: ModelElement) => VNode | null,
  ) {}

  mount(host: HTMLElement, modelElement: ModelElement) {
    const widget = { host, modelElement };
    this.widgets.add(widget);
    this.render(widget);
  }

  refresh() {
    for (const widget of this.widgets) {
      if (widget.host.isConnected) {
        this.render(widget);
      }
    }
  }

  /** Releases removed widgets once the editor has finished its update. */
  schedulePrune() {
    this.cancelPrune();
    this.pruneTimer = window.setTimeout(() => {
      this.pruneTimer = null;

      for (const widget of this.widgets) {
        if (!widget.host.isConnected) {
          renderVue(null, widget.host);
          this.widgets.delete(widget);
        }
      }
    });
  }

  destroy() {
    this.cancelPrune();
    for (const { host } of this.widgets) {
      renderVue(null, host);
    }
    this.widgets.clear();
  }

  private render({ host, modelElement }: MountedWidget) {
    renderVue(this.draw(modelElement), host);
  }

  private cancelPrune() {
    if (this.pruneTimer != null) {
      window.clearTimeout(this.pruneTimer);
      this.pruneTimer = null;
    }
  }
}
