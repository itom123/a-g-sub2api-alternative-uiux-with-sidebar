/**
 * AG change (not upstream): where the orthographic camera stands and where its far plane lies. The scene used fixed
 * planes (the camera 6,000 units back, the far plane at 14,000), which held a town but not a whole city seen from far
 * out: the near plane cut the front of a great city and the ground before it in a straight edge across the bottom of
 * the view, and the far plane sliced the land past the detail into a band of marks along the top. An orthographic
 * view looks the same from any distance, so the camera stands back as far as the view shows the ground. The pixel
 * pass's least outlined depth step stays the scene's own in raw depth (0.00012 of the range): at a town's zoom the
 * planes and outlines are as before, and from far out the step grows with the range, as the pixels do. Scaling it to
 * keep world units instead fell below what a WebGL depth buffer resolves and striped the ground in rules.
 */
export const DISTANCE = 6000, NEAR = 0.1, FAR = 14000
/** Room past the ground the view shows, for the tallest towers and the land beyond the view's edge. */
const MARGIN = 3000
/** The pixel pass's least outlined depth step, in raw depth (a share of the planes' range). */
export const OUTLINE = 0.00012

/** The least zoom at which the land's close detail (trees, furrows, reeds) is drawn: a tree's crown is then about three pixels. */
export const CLOSE_ZOOM = 0.12

/** The camera's distance back from its target, its far plane and the outline step, for a view `height` pixels high. */
export function depthFor(height: number, zoom: number, elevation: number): { distance: number; far: number; threshold: number } {
  const reach = height / 2 / Math.max(1e-6, zoom) / Math.tan(elevation) + MARGIN
  const distance = Math.max(DISTANCE, reach)
  const far = Math.max(FAR, distance + reach)
  return { distance, far, threshold: OUTLINE }
}
