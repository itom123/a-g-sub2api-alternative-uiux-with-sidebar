type Point = [number, number, number]
const RAD = Math.PI / 180

/** A place on the earth as a direction from its middle. */
export const place = (lat: number, lon: number): Point => [Math.cos(lat * RAD) * Math.sin(lon * RAD), Math.sin(lat * RAD), Math.cos(lat * RAD) * Math.cos(lon * RAD)]

/** Where the sun stands overhead at a moment, to a quarter of a degree. It needs only the time, never where the reader is. */
export function sunAt(seconds: number): Point {
  const days = seconds / 86400 - 10957.5 // since noon on 1 January 2000
  const g = (357.529 + 0.98560028 * days) * RAD
  const l = (280.459 + 0.98564736 * days + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * RAD
  const e = 23.439 * RAD
  const right = Math.atan2(Math.cos(e) * Math.sin(l), Math.cos(l)) / RAD
  const lon = right - (280.46062 + 360.98564737 * days)
  return place(Math.asin(Math.sin(e) * Math.sin(l)) / RAD, (((lon % 360) + 540) % 360) - 180)
}
