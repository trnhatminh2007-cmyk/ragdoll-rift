import { AVAILABLE_UI_ASSETS, type UiAssetId } from '../config/assetManifest';

const UI_SET: ReadonlySet<UiAssetId> = new Set(AVAILABLE_UI_ASSETS);

export function hasUiAsset(id: UiAssetId): boolean {
  return UI_SET.has(id);
}

/**
 * Applies CSS 9-slice border-image styling to DOM modal panels/buttons when
 * the corresponding 9-slice PNG exists in `public/assets/ui/`, keeping the
 * solid border fallback when absent.
 */
export function applyNineSliceDomStyle(
  el: HTMLElement,
  assetId: UiAssetId,
  borderPx = 14,
): void {
  if (!UI_SET.has(assetId)) {
    return;
  }
  const slice =
    assetId === 'panel_frame'
      ? 48
      : assetId === 'card_frame'
        ? 40
        : 24;
  el.style.borderStyle = 'solid';
  el.style.borderWidth = `${borderPx}px`;
  el.style.borderImageSource = `url('./assets/ui/${assetId}.png')`;
  el.style.borderImageSlice = `${slice} fill`;
  el.style.borderImageRepeat = 'stretch';
  el.style.background = 'transparent';
  if (assetId === 'btn_primary') {
    el.style.color = '#0f141e';
    el.style.textShadow = '0 1px 0 rgba(255, 255, 255, 0.35)';
  }
}
