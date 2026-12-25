import type { Plugin } from 'postcss'

export function split(list: string): string[]
export function withoutHover(selector: string): string | null
export default function hoverless(): Plugin
