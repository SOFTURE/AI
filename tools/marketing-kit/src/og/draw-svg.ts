import { renderAsync, type ResvgRenderOptions } from "@resvg/resvg-js";

/** A drawn SVG: its RGBA pixels (premultiplied as resvg answers them), `width` × `height`. */
export interface DrawnSvg {
  pixels: Buffer;
  width: number;
  height: number;
}

/**
 * Draws `svg` with resvg on a libuv thread (`renderAsync`), without system fonts, and reads its pixels once. The
 * parsed tree, the images it holds (a photo's bytes and its decoded pixels) and the native work all stay inside the
 * native task, which frees them when it answers: only the drawn frame waits for the next collection, where a `Resvg`
 * instance would keep its tree and photo until then (resvg-js 2.6.2 has no `free()`). Rejects when resvg fails.
 */
export async function drawSvg(svg: string, fitTo: ResvgRenderOptions["fitTo"] = { mode: "original" }): Promise<DrawnSvg> {
  const image = await renderAsync(svg, { fitTo, font: { loadSystemFonts: false } });
  // `pixels` copies the whole frame on every read: read it once.
  return { pixels: image.pixels, width: image.width, height: image.height };
}
