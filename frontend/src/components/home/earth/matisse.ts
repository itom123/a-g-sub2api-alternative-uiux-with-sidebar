/**
 * Which sign stands where in matisse.webp: pictures of the few signs the earth writes with, set in EVA Matisse EB (owner's licence, 26
 * December 2026). Written by tools/earth-signs.py, not by hand. The font itself is not here and must not be put here.
 */
export const SIGNS = '火灯炎灼焼焦熱燃爆氷水汐泡波海浪潮濤衝撃・ァアィイウェエォオカガキギクグケコゴサザシジスズセゼソタダチッツテデトドナニヌネノハバパヒビピフブプヘベペホボポマミムメモャュョヨラリルレロワンー上中北南国地大太央島平日朝本東極洋西諸赤連道邦長阪韓首鮮'
export const [CELL, COLUMNS, ROWS] = [48, 24, 6]
/** Of each sign: where its ink begins and how wide it is, in hundredths of its square. */
export const ROOM = [4, 92, 4, 92, 4, 92, 4, 94, 4, 94, 4, 92, 4, 92, 4, 92, 2, 94, 4, 92, 4, 92, 4, 92, 4, 94, 4, 92, 4, 92, 4, 92, 4, 92, 4, 92, 2, 96, 4, 92, 38, 25, 17, 73, 8, 92, 12, 69, 2, 88, 8, 85, 12, 75, 2, 96, 15, 73, 4, 92, 4, 90, 2, 98, 6, 90, 6, 92, 4, 90, 4, 96, 4, 92, 10, 77, 10, 88, 2, 98, 2, 98, 8, 90, 8, 90, 4, 90, 4, 94, 4, 92, 4, 94, 8, 85, 4, 88, 2, 98, 2, 96, 17, 69, 8, 85, 6, 90, 4, 96, 23, 65, 23, 65, 2, 96, 2, 96, 2, 85, 2, 94, 10, 77, 0, 98, 0, 98, 0, 98, 12, 77, 10, 90, 10, 88, 8, 85, 8, 92, 8, 92, 0, 100, 0, 100, 0, 100, 4, 90, 4, 90, 4, 90, 4, 94, 17, 67, 4, 90, 2, 88, 4, 92, 12, 75, 12, 75, 19, 62, 12, 75, 8, 83, 17, 65, 2, 98, 10, 85, 6, 88, 8, 83, 10, 88, 6, 88, 4, 92, 8, 88, 4, 92, 4, 92, 6, 90, 4, 94, 4, 92, 4, 92, 4, 92, 6, 90, 4, 92, 15, 75, 4, 92, 4, 92, 4, 92, 2, 94, 4, 92, 4, 92, 4, 92, 4, 92, 4, 92, 4, 92, 4, 92, 4, 92, 6, 90, 4, 92, 4, 92, 2, 94]
/** By the ink each sign has, from little to much; the last is a word and stands in its order. */
export const FIRE = '火灯炎灼焦焼燃熱爆'
export const WATER = '水氷汐浪濤泡波海潮'
export const WAVE = '衝撃波'
/** 壱 弐 参, three squares high each, under the others. */
export const NUMERALS = 3
