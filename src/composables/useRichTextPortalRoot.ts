import {
  computed,
  inject,
  type InjectionKey,
  provide,
  type Ref,
  shallowRef,
} from 'vue';

const RICH_TEXT_PORTAL_ROOT_ID = 'neanes-rich-text-portal-root';
const richTextPortalRoot = shallowRef<HTMLElement>();

type PortalRoot = Readonly<Ref<HTMLElement | null | undefined>>;
const providedPortalRoot: InjectionKey<PortalRoot> = Symbol(
  'rich-text-portal-root',
);

/**
 * Opens the popups of the calling component's children in `root` instead. The
 * shared root is older than any dialog, so its popups would open behind one.
 */
export function provideRichTextPortalRoot(root: PortalRoot) {
  provide(providedPortalRoot, root);
}

export function useRichTextPortalRoot(): Readonly<
  Ref<HTMLElement | undefined>
> {
  const provided = inject(providedPortalRoot, null);
  if (provided != null) {
    return computed(() => provided.value ?? undefined);
  }
  getOrCreateRichTextPortalRoot();
  return richTextPortalRoot;
}

function getOrCreateRichTextPortalRoot() {
  const connectedRoot = richTextPortalRoot.value;

  if (connectedRoot?.isConnected === true) {
    return connectedRoot;
  }

  if (typeof document === 'undefined' || document.body == null) {
    return null;
  }

  const existingRoot = document.getElementById(RICH_TEXT_PORTAL_ROOT_ID);
  const root =
    existingRoot instanceof HTMLElement
      ? existingRoot
      : document.createElement('div');

  root.id = RICH_TEXT_PORTAL_ROOT_ID;
  root.dataset.richTextPortalRoot = '';

  if (!root.isConnected) {
    document.body.appendChild(root);
  }

  richTextPortalRoot.value = root;
  return root;
}
