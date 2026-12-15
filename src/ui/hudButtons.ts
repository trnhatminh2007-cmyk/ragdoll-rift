import { Container, Graphics, NineSliceSprite, Text, TextStyle } from 'pixi.js';
import type { UiAssetId } from '../config/assetManifest';
import { PALETTE } from '../config/constants';
import { FONT_BODY } from './fonts';

export interface HitRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface HudButton {
  container: Container;
  bg: Graphics;
  nineSlice: NineSliceSprite | null;
  text: Text;
  rect: HitRect;
}

export type NineSliceFactory = (
  assetId: UiAssetId,
  slice: number,
) => NineSliceSprite | null;

export function createHudButton(label: string, primary: boolean): HudButton {
  const container = new Container();
  container.eventMode = 'static';
  container.cursor = 'pointer';
  const bg = new Graphics();
  const text = new Text({
    text: label,
    style: new TextStyle({
      fontFamily: FONT_BODY,
      fontSize: 17,
      fontWeight: '800',
      fill: primary ? 0x0b0f17 : PALETTE.PLAYER_OUTLINE,
    }),
  });
  text.anchor.set(0.5, 0.5);
  container.addChild(bg, text);
  return {
    container,
    bg,
    nineSlice: null,
    text,
    rect: { x: 0, y: 0, width: 0, height: 0 },
  };
}

export function layoutHudButton(
  button: HudButton,
  x: number,
  y: number,
  width: number,
  height: number,
  primary: boolean,
  makeNineSlice: NineSliceFactory,
): void {
  button.container.position.set(x, y);
  if (button.nineSlice === null) {
    button.nineSlice = makeNineSlice(primary ? 'btn_primary' : 'btn_secondary', 24);
    if (button.nineSlice !== null) {
      button.container.addChildAt(button.nineSlice, 0);
      button.bg.visible = false;
    }
  }
  if (button.nineSlice !== null) {
    button.nineSlice.width = width;
    button.nineSlice.height = height;
  } else {
    button.bg.clear();
    button.bg
      .roundRect(0, 0, width, height, 10)
      .fill(primary ? PALETTE.PLAYER_ACCENT : 0x141923)
      .stroke({
        color: primary ? 0xfff59d : 0x45526b,
        width: primary ? 2 : 1.5,
      });
  }
  button.text.position.set(width * 0.5, height * 0.5);
  button.rect.x = x;
  button.rect.y = y;
  button.rect.width = width;
  button.rect.height = height;
}

export function hitTestButton(
  container: Container,
  width: number,
  height: number,
  x: number,
  y: number,
): boolean {
  const bx = container.position.x;
  const by = container.position.y;
  return width > 0 && x >= bx && x <= bx + width && y >= by && y <= by + height;
}

export function hitTestRect(rect: HitRect, x: number, y: number): boolean {
  return (
    rect.width > 0 &&
    x >= rect.x &&
    x <= rect.x + rect.width &&
    y >= rect.y &&
    y <= rect.y + rect.height
  );
}

/** Dark translucent HUD backdrop so text/icons stay readable over bright arenas. */
export function drawHudBackdrop(
  g: Graphics,
  x: number,
  y: number,
  width: number,
  height: number,
  accentColor: number,
): void {
  g.clear();
  g.roundRect(x, y, width, height, 10)
    .fill({ color: 0x070b12, alpha: 0.58 })
    .stroke({ color: accentColor, width: 1.2, alpha: 0.36 });
}
