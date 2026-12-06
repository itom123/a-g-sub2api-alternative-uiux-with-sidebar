/**
 * Pixi's no-eval lookup tables, read by file: the package exports only the module that installs
 * them. The bundler resolves these to the same modules the polyfill itself uses.
 */
// @ts-ignore Pixi publishes no types for these files under this path.
import * as uniforms from "../node_modules/pixi.js/lib/unsafe-eval/uniforms/uniformSyncFunctions.mjs"
// @ts-ignore Pixi publishes no types for these files under this path.
import * as ubo from "../node_modules/pixi.js/lib/unsafe-eval/ubo/uboSyncFunctions.mjs"

export const uniformParserFunctions: ReadonlyArray<unknown> = (uniforms as { uniformParserFunctions: ReadonlyArray<unknown> }).uniformParserFunctions
export const uboParserFunctions: ReadonlyArray<unknown> = (ubo as { uboParserFunctions: ReadonlyArray<unknown> }).uboParserFunctions
