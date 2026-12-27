import { CELL, COLUMNS, FIRE, NUMERALS, ROWS, SIGNS, WATER, WAVE } from './matisse'

/**
 * What the graphics card draws of the earth: points and signs, nothing else (docs/fork/AG-VISUAL-IDENTITY.md, "The earth"). Every
 * part is a body in the space of the earth, seen from far away and so without a vanishing point: what lies behind the earth is hidden
 * by it. The inks are those of the page, on white paper as on black.
 */
export const WAVES = 12
export const STRIKES = 3
/** Points on a ring of the air, rings; points round a pole, heights; threads of wind, points on each; the wall round a strike. */
export const AIR = [720, 6] as const
export const AURORA = [420, 10] as const
export const WIND = [260, 16] as const
export const WALL = [420, 8] as const
export const TRAIL = 90
/**
 * Two voices on one grid (owner, 26 December 2026: the globe in EVA Matisse, as on the owner's wallpaper). A sign of our ASCII takes half a
 * square and is the grain: it stands where little is there and where something is not read yet. A sign of Matisse takes a whole square and
 * says what is there: the name of a country, fire, water, the shock.
 */
export const RAMP = ' .:-=+*#%@'
export const WILD = '01<>/\\|{}[]$&~^?!'
export const GRAIN = '·' + RAMP + WILD
/** The rows of the sheet: Matisse, then its three numerals, then the grain. */
export const SHEET_ROWS = ROWS + NUMERALS + Math.ceil(GRAIN.length / COLUMNS)
const FIRST = (ROWS + NUMERALS) * COLUMNS
const row = (name: string, places: number[]) => `const float ${name}[${places.length}] = float[${places.length}](${places.map((n) => n.toFixed(1)).join(', ')});\n`
const matisse = (text: string) => [...text].map((sign) => SIGNS.indexOf(sign))
const grain = (text: string) => [...text].map((sign) => FIRST + GRAIN.indexOf(sign))
const LETTERS = `
uniform sampler2D signs;
/** How much ink sign n has at a place of its square (0 to 1 from the left upper corner), drawn so many dots large. */
float letter(float n, vec2 at, float px) {
  return textureLod(signs, (vec2(mod(n, ${COLUMNS}.0), floor(n / ${COLUMNS}.0)) + clamp(at, 0.03, 0.97)) / vec2(${COLUMNS}.0, ${SHEET_ROWS}.0), max(0.0, log2(${CELL}.0 / px) - 0.5)).a;
}
float half_letter(float n, vec2 at, float px) { return letter(n, vec2(at.x * 0.5 + 0.25, at.y), px); }
${row('RAMP', grain(RAMP))}${row('WILD', grain(WILD))}${row('FIRE', matisse(FIRE))}${row('WATER', matisse(WATER))}${row('WAVE', matisse(WAVE))}`

const COMMON = `#version 300 es
precision highp float;
uniform vec2 turn, tilt, half_; // sine and cosine; half the canvas in radii of the earth
uniform float R, time, alive, white; // one radius in dots of the screen; how much of the new earth is there; 1 on white paper
uniform vec3 sun; // towards the real sun, as seen: right, up, towards us
uniform vec3 ink, paper, line, warm, hot, cool, lamp; // lamp: the cities by night, and dusk
const vec4 AWAY = vec4(2.0, 2.0, 2.0, 1.0);
const float PI = 3.14159265;
float dice(float n) { return fract(sin(n * 91.17) * 43758.5453); }
float noise(float a, float b) { return fract(sin(a * 127.1 + b * 311.7) * 43758.5453); }
float soft(float a, float b) { float i = floor(a), f = fract(a); f = f * f * (3.0 - 2.0 * f); return mix(noise(i, b), noise(i + 1.0, b), f); }
vec3 seen(vec3 p) { float deep = p.z * turn.y - p.x * turn.x; return vec3(p.x * turn.y + p.z * turn.x, p.y * tilt.y - deep * tilt.x, p.y * tilt.x + deep * tilt.y); }
bool behind(vec3 at) { float flat_ = dot(at.xy, at.xy); return flat_ < 1.0 && at.z < sqrt(1.0 - flat_) - 0.004; }
vec4 put(vec2 at) { return vec4(at / half_, 0.0, 1.0); }
vec3 east_(vec3 p) { return normalize(vec3(p.z, 0.0, -p.x) + vec3(1e-6)); }
`
/** On a slip of the AG clock each band of the picture stands a little to one side; the same bands as in networkGlobe.ts. */
const SLIP = `
uniform float bands[14], shake;
float slip(float y) { return bands[int(clamp(floor((0.5 - y * 0.4) * 11.0 + shake), 0.0, 13.0))]; }
`
/** Where the earth is read as signs: a band from pole to pole, small windows, round the pointer, and all of it in a glitch. */
const READS = `
uniform float phase, sweep;
uniform vec4 panes[4], lens, free; // free: the place that stays clear of signs, and the way to its name
bool reads(vec2 d) {
  if (free.w > 0.5 && (length(d - free.xy) < 0.14 || d.x > free.x && abs(d.y - free.y) < free.z)) return false;
  if (phase > 1.5 || abs(d.y + sweep) < 0.17) return true;
  if (lens.w > 0.02 && length(d - lens.xy) < lens.z * lens.w) return true;
  for (int i = 0; i < 4; i++) if (d.x >= panes[i].x && d.x < panes[i].x + panes[i].z && -d.y >= panes[i].y && -d.y < panes[i].y + panes[i].w) return true;
  return false;
}
`
const RINGS = `
uniform vec4 waves[${WAVES}], waveInk[${WAVES}]; // from where, and how far it has run in degrees; its ink and strength
`
/** The recorded sky: how high the clouds reach, and the wind at their height. One second here is one hour there. */
const SKY = `
uniform sampler2D tops, winds;
uniform vec4 holes[${STRIKES}]; // where something breaks the clouds open, and how wide in radians
uniform vec2 jolts[${STRIKES}]; // the shock that runs out from it: how far in radians, how strong
uniform vec3 eye; // of the typhoon in this sky
vec2 map(vec3 p) { return vec2(atan(p.x, p.z) / (2.0 * PI) + 0.5, 0.5 - asin(clamp(p.y, -1.0, 1.0)) / PI); }
float top(vec2 uv) { return texture(tops, uv).r * 16.0; } // km
vec2 blow(vec3 p) { return (texture(winds, map(p)).rg * 255.0 - 128.0) / 127.0 * 64.0; } // m/s to the east and to the north
vec3 along(vec3 p, float hours) { vec2 w = blow(p); vec3 e = east_(p); return normalize(p + (e * w.x + cross(p, e) * w.y) * hours * 3.6 / 6371.0); }
/** Round its eye a typhoon turns far faster than the coarse wind says: 62 m/s at 45 km, and slower outwards as measured storms do. */
vec3 whirl(vec3 p, float hours) {
  float km = acos(clamp(dot(p, eye), -1.0, 1.0)) * 6371.0;
  if (km > 1100.0) return p;
  float a = 62.0 * 3.6 * pow(45.0 / max(km, 45.0), 0.55) / max(km, 80.0) * hours * smoothstep(1100.0, 700.0, km);
  return p * cos(a) + cross(eye, p) * sin(a) + eye * dot(eye, p) * (1.0 - cos(a));
}
`
export const POINT_F = `#version 300 es
precision highp float;
in vec4 tone; in float wide;
out vec4 color;
void main() { float a = tone.a * clamp(wide + 0.5 - length(gl_PointCoord - 0.5) * (wide * 2.0 + 2.0), 0.0, 1.0); color = vec4(tone.rgb * a, a); }`
const POINT = `
out vec4 tone; out float wide;
void dot_(vec2 at, float reach, vec3 c, float a) { wide = reach; tone = vec4(c, a); gl_PointSize = reach * 2.0 + 2.0; gl_Position = put(at); }
`

/** Land, sea and the net of parallels and meridians. Land jolts when a wave passes; the sea goes on in swells behind it. */
export const LAND_V = COMMON + SLIP + READS + RINGS + POINT + `
in vec4 p; // the place, and what it is: 1 land, 0.25 sea, 0 the net
uniform vec4 country; // a country instead of a city: its middle, and the cosine of its reach
uniform float ghost; uniform vec3 ghostInk; // a glitch draws the land three times
uniform vec4 holes[${STRIKES}];
void main() {
  gl_Position = AWAY; gl_PointSize = 1.0; tone = vec4(0.0); wide = 0.0;
  bool land = p.w > 0.75, sea = p.w > 0.1 && !land, shadow = ghost != 0.0;
  if (shadow && !land) return;
  vec3 first = seen(p.xyz);
  if (first.z < 0.02) return;
  float lift = 0.0, much = 0.0; vec3 glow = line;
  if (p.w > 0.1 && !shadow) for (int i = 0; i < ${WAVES}; i++) {
    float a = waveInk[i].a;
    if (a < 0.01) continue;
    float d = degrees(acos(clamp(dot(p.xyz, waves[i].xyz), -1.0, 1.0))) - waves[i].w, here;
    if (sea) {
      if (d > 2.5 || d < -26.0) continue;
      float train = smoothstep(2.5, -0.5, d) * exp(d / 8.0), crest = cos(d * 1.18);
      lift += 0.024 * crest * train * a; here = (0.22 + 0.78 * pow(0.5 + 0.5 * crest, 2.0)) * train * a;
    } else { here = exp(-d * d / 4.0) * a; lift += 0.030 * here; }
    if (here > much) { much = here; glow = waveInk[i].rgb; }
  }
  float gone = 0.0, foam = 0.0;
  if (sea) for (int i = 0; i < ${STRIKES}; i++) { // the sea thrown open, and its rim of foam
    float open = holes[i].w * 0.5;
    if (open < 0.004) continue;
    float d = acos(clamp(dot(p.xyz, holes[i].xyz), -1.0, 1.0));
    gone = max(gone, smoothstep(open, open * 0.8, d)); foam = max(foam, exp(-pow((d - open * 1.12) / (open * 0.22), 2.0)));
  }
  vec3 at = seen(p.xyz * (1.0 + lift));
  at.x += slip(at.y) + ghost;
  float grain = R / 256.0, bright = clamp(first.z * 0.62 + first.y * 0.34 - first.x * 0.3 + 0.12, 0.0, 1.0);
  float high = dot(first, sun), day = mix(1.0, smoothstep(-0.16, 0.22, high), alive);
  if (land) {
    if (reads(at.xy)) return;
    float group = min(4.0, floor(bright * 5.0));
    bool own = dot(p.xyz, country.xyz) > country.w;
    float reach = (0.55 + group * 0.24) * grain * (own ? 1.25 : 1.05) * mix(0.84, 1.0, day), a = (0.5 + group * 0.125) * mix(0.80, 1.0, day);
    vec3 c = own ? line : ink;
    if (shadow) { dot_(at.xy, reach, ghostInk, a); return; }
    c = mix(c, glow, min(1.0, much * 1.6));
    dot_(at.xy, reach * (1.0 + 0.55 * much), c, mix(a, 1.0, much));
  } else if (sea) {
    // The sun on the water: a glitter where it would be mirrored to us.
    float glint = pow(max(0.0, dot(first, normalize(sun + vec3(0.0, 0.0, 1.0)))), 90.0) * smoothstep(0.0, 0.25, sun.z + 0.35) * (0.35 + 0.65 * sin(time * 2.4 + 6.2832 * dice(float(gl_VertexID)))) * alive;
    float shown = max(max(much, glint * 0.8), foam) * (1.0 - gone);
    if (shown < 0.04 || reads(at.xy)) return;
    vec3 c = mix(mix(ink, glow, step(glint * 0.8, much)), ink, max(foam, 0.5 * smoothstep(0.55, 1.0, much)));
    dot_(at.xy, (0.45 + 0.8 * shown) * grain, c, min(1.0, shown * 1.6));
  } else dot_(at.xy, max(0.35, R / 720.0), ink, 0.28);
}`

/** The cities of the world on the night side, by the real sun. A shock lets them flare as it passes. */
export const LIGHTS_V = COMMON + SLIP + READS + RINGS + POINT + `
in vec4 p; // the place and the size of the city, 0 to 3
void main() {
  gl_Position = AWAY; gl_PointSize = 1.0; tone = vec4(0.0); wide = 0.0;
  vec3 at = seen(p.xyz);
  float night = smoothstep(0.08, -0.20, dot(at, sun)) * alive;
  if (at.z < 0.05 || night < 0.02) return;
  float id = float(gl_VertexID), flicker = 0.80 + 0.20 * sin(time * (1.0 + 2.0 * dice(id)) + id), flare = 0.0;
  for (int i = 0; i < ${WAVES}; i++) if (waveInk[i].a > 0.05) { float d = degrees(acos(clamp(dot(p.xyz, waves[i].xyz), -1.0, 1.0))) - waves[i].w; flare = max(flare, exp(-d * d / 6.0) * waveInk[i].a); }
  at.x += slip(at.y);
  if (reads(at.xy)) return;
  dot_(at.xy, R / 256.0 * (0.62 + 0.30 * p.w + 0.9 * flare), lamp, night * flicker * (0.55 + 0.15 * p.w) * smoothstep(0.05, 0.25, at.z));
}`

/** The clouds, each point lifted to its real height and carried by the wind that blows there; on white paper they cover the land and cast ink. */
export const CLOUD_V = COMMON + SLIP + READS + SKY + POINT + `
in vec4 p; // the place, and which half of the screen it belongs to
const float STAY = 6.0; // hours a point goes with its cloud before it begins anew: the two halves take turns, so the screen bends with the wind and never breaks
void main() {
  gl_Position = AWAY; gl_PointSize = 1.0; tone = vec4(0.0); wide = 0.0;
  if (seen(p.xyz).z < -0.2) return;
  vec2 uv = map(p.xyz);
  float km = top(uv), thick = smoothstep(1.3, 7.5, km);
  if (thick * alive < 0.02) return;
  float t = fract(time / STAY + 0.5 * p.w), hours = (t - 0.5) * STAY;
  vec3 gone = whirl(along(along(p.xyz, hours * 0.5), hours * 0.5), hours), moved = gone;
  float rim = 0.0, jolt = 0.0;
  for (int i = 0; i < ${STRIKES}; i++) { // the air gives way: what was in the hole stands in a wall round it
    float hole = holes[i].w, c = dot(moved, holes[i].xyz);
    if (hole < 0.005) continue;
    float d = acos(clamp(c, -1.0, 1.0)), off = (d - jolts[i].x) / (d > jolts[i].x ? 0.022 : 0.075);
    jolt = max(jolt, jolts[i].y * exp(-off * off));
    if (d > hole * 4.5) continue;
    float to = d + (sqrt(d * d + hole * hole) - d) * exp(-pow(d / (2.6 * hole), 2.0));
    vec3 out_ = moved - holes[i].xyz * c;
    if (length(out_) > 1e-5) moved = holes[i].xyz * cos(to) + normalize(out_) * sin(to);
    rim = max(rim, exp(-pow((to - hole * 1.08) / (hole * 0.30), 2.0)));
  }
  km += (5.0 * rim + 7.0 * jolt) * thick;
  vec3 at = seen(moved) * (1.004 + km * 0.0026);
  if (behind(at)) return;
  vec2 d = vec2(1.0 / 720.0, 1.0 / 360.0) * 1.6; // the slope of the cloud tops: their sunny and their shady side
  float slope_e = top(uv + vec2(d.x, 0.0)) - top(uv - vec2(d.x, 0.0)), slope_n = top(uv - vec2(0.0, d.y)) - top(uv + vec2(0.0, d.y));
  vec3 up = seen(gone), e = seen(east_(gone)), n = normalize(up - e * slope_e * 0.15 - cross(up, e) * slope_n * 0.15);
  float high = dot(up, sun), day = smoothstep(-0.14, 0.25, high), dusk = exp(-pow((high - 0.02) * 6.0, 2.0));
  float relief = clamp(0.55 + dot(n - up, vec3(-0.5, 0.75, 0.4)) * 1.15, 0.0, 1.0), lit = mix(relief * 0.86, clamp(dot(n, sun) * 0.8 + 0.34, 0.0, 1.0), day);
  vec3 dark = mix(paper, ink, white), pale = mix(ink, paper, white); // black and white, whichever is which
  float lum = mix(0.30 + 0.80 * lit, 0.10 + 0.72 * lit, white);
  vec3 c = mix(mix(dark, pale, clamp(lum, 0.0, 1.0)), lamp, dusk * lit * 0.45);
  c = mix(c, line, min(1.0, jolt * 1.3 + rim * 0.5));
  at.x += slip(at.y);
  if (reads(at.xy)) return;
  float edge = mix(0.5, 1.0, smoothstep(0.02, 0.28, at.z)), stay = sin(PI * t); stay *= stay;
  dot_(at.xy, R / 256.0 * (0.45 + 1.15 * thick) * (0.55 + 0.45 * stay), c, (0.50 + 0.70 * thick) * smoothstep(1.3, 3.2, km) * mix(0.88, 1.0, day) * edge * min(1.0, stay * 1.6) * alive);
}`

/** Threads of wind: each runs along the way the air really takes, faster and clearer where it blows harder. */
export const WIND_V = COMMON + SLIP + READS + SKY + POINT + `
void main() {
  gl_Position = AWAY; gl_PointSize = 1.0; tone = vec4(0.0); wide = 0.0;
  int one = gl_VertexID / ${WIND[1]}, k = gl_VertexID % ${WIND[1]};
  float id = float(one), c = time / (3.2 + 2.4 * dice(id)) + dice(id * 3.1), round_ = floor(c), head = fract(c) * ${(WIND[1] * 1.5).toFixed(1)}, tail = (head - float(k)) / 9.0;
  if (tail < 0.0 || tail > 1.0) return;
  float y = mix(-0.93, 0.93, dice(id + round_ * 17.3)), way = 2.0 * PI * dice(id * 1.7 + round_ * 5.9 + 3.0);
  vec3 p = vec3(sqrt(1.0 - y * y) * sin(way), y, sqrt(1.0 - y * y) * cos(way));
  if (seen(p).z < -0.25) return;
  for (int i = 0; i < k; i++) p = whirl(along(p, 0.8), 0.25);
  vec3 at = seen(p) * 1.012;
  if (behind(at)) return;
  float strong = smoothstep(9.0, 32.0, length(blow(p)));
  at.x += slip(at.y);
  if (strong < 0.03 || reads(at.xy)) return;
  dot_(at.xy, R / 256.0 * (0.36 + 0.46 * strong * (1.0 - tail)), line, (1.0 - tail) * strong * 0.9 * alive * smoothstep(0.02, 0.2, at.z));
}`

/** The air: rings of points over the edge of the earth, dense where the sun stands, in the ink of dusk where it sets. */
export const AIR_V = COMMON + SLIP + POINT + `
void main() {
  float k = float(gl_VertexID / ${AIR[0]}), a = (float(gl_VertexID % ${AIR[0]}) + 0.5 * k) / ${AIR[0]}.0 * 2.0 * PI;
  vec2 d = vec2(cos(a), sin(a));
  float lit = dot(d, sun.xy), day = smoothstep(-0.45, 0.55, lit), dusk = exp(-pow(lit * 3.4, 2.0)) * smoothstep(0.35, 0.8, length(sun.xy));
  float gust = (soft(a * 7.0, 1.0 + k) + soft(a * 19.0 + time * 0.5, 3.0)) * 0.5, r = 1.036 + 0.0125 * k + 0.006 * gust * k * 0.4;
  vec2 at = d * r;
  at.x += slip(at.y);
  float thin = 1.0 - k / ${AIR[1]}.0;
  dot_(at, R / 256.0 * (0.30 + 0.75 * thin * day), mix(ink, lamp, dusk * 0.85), alive * thin * (0.16 + 0.84 * day) * (0.45 + 0.55 * gust));
}`

/** The aurora: curtains on the ring round the magnetic poles, on the dark side, in the inks from teal to violet to red. */
export const AURORA_V = COMMON + SLIP + POINT + `
uniform vec3 pole;
void main() {
  gl_Position = AWAY; gl_PointSize = 1.0; tone = vec4(0.0); wide = 0.0;
  const int EACH = ${AURORA[0] * AURORA[1]};
  float side = gl_VertexID < EACH ? 1.0 : -1.0;
  int id = gl_VertexID % EACH;
  float u = float(id / ${AURORA[0]}) / ${(AURORA[1] - 1).toFixed(1)}, way = float(id % ${AURORA[0]}) / ${AURORA[0]}.0 * 2.0 * PI;
  float w = way / (2.0 * PI), fold = 2.3 * sin(way * 2.0 + time * 0.07 + side) + 1.5 * sin(way * 5.0 - time * 0.16) + 0.8 * sin(way * 11.0 + time * 0.45);
  float off = radians(25.0 + fold);
  vec3 axis = pole * side, e = normalize(cross(vec3(0.31, 0.2, 0.93), axis)), f = cross(axis, e), v = seen(axis * cos(off) + (e * cos(way) + f * sin(way)) * sin(off)), at = v * (1.018 + 0.135 * u);
  if (behind(at)) return;
  float across = length(seen(f * cos(way) - e * sin(way)).xy);
  float dark = mix(0.22, 1.0, smoothstep(0.18, -0.16, dot(v, sun))), rays = pow(soft(w * 130.0 + time * 0.9, 5.0 + side), 1.5) * (0.35 + 0.65 * soft(w * 11.0 - time * 0.15, 9.0 + side));
  vec3 c = mix(mix(line, cool, smoothstep(0.25, 0.65, u)), hot, smoothstep(0.6, 1.0, u));
  at.x += slip(at.y);
  dot_(at.xy, R / 256.0 * (0.85 - 0.35 * u), c, dark * rays * (1.0 - 0.75 * u) * 1.5 * mix(0.12, 1.0, across * across) * alive); // seen along its length a curtain would pile up
}`

/**
 * The earth as signs, wherever it is read. Where the band passes, the land turns into ASCII at its front, and behind the front that is
 * understood and stands there as the name of the country or the ocean. A shock runs over it as the word 衝撃波.
 */
export const SHEET_V = `#version 300 es
in vec2 q;
void main() { gl_Position = vec4(q, 0.0, 1.0); }`
export const SIGNS_F = COMMON + SLIP + READS + RINGS + SKY + LETTERS + `
uniform sampler2D mask, words; // red: land; green: its country; blue: the ocean. A name in each row, its length at the end
uniform vec2 size;
uniform float cell; // the canvas, and one square, in dots of the screen
uniform vec4 country;
out vec4 color;
float word(int id, int i) { return floor(texelFetch(words, ivec2(i, id), 0).r * 255.0 + 0.5); }
void main() {
  vec2 d = gl_FragCoord.xy - size * 0.5;
  float row = floor(-d.y / cell + 0.5), y = -row * cell;
  d.x -= slip(y / R) * R;
  float column = floor(d.x / cell + 0.5), x = column * cell;
  vec2 s = vec2(x, y) / R, at = vec2((d.x - x) / cell + 0.5, 0.5 - (d.y - y) / cell);
  float flat_ = dot(s, s);
  if (flat_ > 0.98) discard;
  float z = sqrt(1.0 - flat_), height = s.y * tilt.y + z * tilt.x, deep = z * tilt.y - s.y * tilt.x, seed = column * 53.0 + row, beat = floor(time * 7.0);
  vec3 p = vec3(s.x * turn.y - deep * turn.x, height, s.x * turn.x + deep * turn.y);
  for (int i = 0; i < ${STRIKES}; i++) {
    float power = jolts[i].y;
    if (power < 0.04 || jolts[i].x < 0.05) continue;
    float off = degrees(acos(clamp(dot(p, holes[i].xyz), -1.0, 1.0)) - jolts[i].x);
    if (off > 0.5 || off < -11.0 || noise(seed, 5.0) > smoothstep(-11.0, -2.0, off) * min(1.0, power * 1.7)) continue;
    float mark = letter(WAVE[int(mod(column + row * 2.0, 3.0))], at, cell);
    color = vec4(mix(paper, mix(line, ink, smoothstep(-4.0, 0.0, off) * 0.5), mark), 1.0) * max(mark, 0.86);
    return;
  }
  if (!reads(s)) discard;
  vec2 uv = map(p);
  vec3 place = floor(texture(mask, uv).rgb * 255.0 + 0.5);
  bool land = place.r > 0.5;
  float bright = clamp(z * 0.62 + s.y * 0.34 - s.x * 0.3 + 0.12, 0.0, 1.0), a = land ? 0.62 + bright * 0.38 : 0.42;
  float way = s.y + sweep, far_ = length(s - lens.xy) / max(0.01, lens.z * lens.w); // its front is at -0.17, its end at 0.17
  bool band = phase < 1.5 && abs(way) < 0.17, front = band && way < -0.17 + cell / R * 1.02;
  float unread = phase > 1.5 ? 0.45 : band ? smoothstep(0.02, -0.14, way) : lens.w > 0.02 && far_ < 1.0 ? smoothstep(0.55, 1.0, far_) : 0.14, shape;
  int id = int(land ? place.g : place.b), long_ = id > 0 ? int(word(id, 23)) : 0;
  if (long_ == 0) unread = 1.0;
  vec3 c = ink;
  if (noise(seed, 3.0 + floor(phase)) < unread) {
    float side = floor(at.x * 2.0), own = seed + side * 0.37, cloud = smoothstep(3.0, 9.0, top(uv)) * alive;
    vec2 half_at = vec2(fract(at.x * 2.0), at.y);
    if (!land && cloud > 0.25 && noise(own, 7.0) < cloud) shape = half_letter(${(FIRST + GRAIN.indexOf('~')).toFixed(1)}, half_at, cell);
    else if (!land) { if (noise(own, 0.0) <= 0.84) discard; shape = half_letter(${FIRST.toFixed(1)}, half_at, cell); }
    else shape = half_letter(noise(own, beat) > (phase > 1.5 ? 0.45 : 0.78) ? WILD[int(noise(own, beat + 1.0) * float(WILD.length()))] : RAMP[int(max(2.0, floor(bright * 9.0 + 0.5)))], half_at, cell);
  } else {
    // The name again and again, and each row begins elsewhere; on the sea it stands alone, with water round it.
    int period = long_ + (land ? 1 : 4), i = int(mod(column + row * (land ? 3.0 : 4.0), float(period)));
    if (!land && mod(row, 2.0) > 0.5) discard;
    if (i >= long_) { if (!land) discard; a *= 0.6; shape = letter(${SIGNS.indexOf('・').toFixed(1)}, at, cell); } else shape = letter(word(id, i), at, cell);
  }
  if (land && dot(p, country.xyz) > country.w) c = line;
  for (int i = 0; i < ${WAVES}; i++) if (waveInk[i].a > 0.05) { float off = degrees(acos(clamp(dot(p, waves[i].xyz), -1.0, 1.0))) - waves[i].w, much = exp(-off * off / 9.0) * waveInk[i].a; c = mix(c, waveInk[i].rgb, min(1.0, much * 1.5)); a = mix(a, 1.0, much); }
  if (front) c = line;
  if (phase > 2.5 && land) shape = 1.0 - shape;
  a *= shape;
  color = vec4(c * a, a);
}`

// ---- a strike in the open sea (journey/strikes.ts): what falls, what it throws up, and the wall of air that runs out from it
const STRIKE = `
uniform vec3 city, north; // the place and the north there, as seen
uniform float tall, age, life, stage, seed; // the height of the plume in radii; seconds
/** Cooling: from white heat over orange and red to smoke. White heat is the ink on black paper, and orange on white paper. */
vec3 fire(float heat, vec3 cold) { return mix(mix(mix(cold, hot, smoothstep(0.05, 0.35, heat)), warm, smoothstep(0.35, 0.75, heat)), mix(ink, warm, white), smoothstep(0.8, 1.15, heat)); }
`
/** What falls: a head and a trail that burns out behind it. */
export const FALL_V = COMMON + STRIKE + POINT + `
void main() {
  gl_Position = AWAY; gl_PointSize = 1.0; tone = vec4(0.0); wide = 0.0;
  float k = float(gl_VertexID) / ${TRAIL}.0, t = (age + 1.1) / 1.1 - k * 0.42;
  if (age > 0.12 || t < 0.0 || t > 1.0) return;
  vec3 from = normalize(city + north * 0.55 + vec3(sign(city.x) * 0.75, 0.35, 0.25)) * 2.6, at = mix(from, city, pow(t, 1.35));
  at += vec3(dice(k * 77.0) - 0.5, dice(k * 31.0) - 0.5, 0.0) * 0.05 * k;
  if (behind(at)) return;
  float head = 1.0 - k;
  dot_(at.xy, R / 256.0 * (0.5 + 2.3 * head * head * head), fire(0.15 + 0.9 * head * head, ink), pow(head, 1.4) * smoothstep(0.0, 0.1, t + 0.05));
}`
/** What is thrown up flies on true arcs and falls back. */
export const DEBRIS_V = COMMON + STRIKE + POINT + `
void main() {
  gl_Position = AWAY; gl_PointSize = 1.0; tone = vec4(0.0); wide = 0.0;
  float id = float(gl_VertexID), a = dice(id + seed), b = dice(id * 1.7 + 5.0), c = dice(id * 2.3 + 11.0), ray = floor(a * 29.0), long_ = pow(dice(ray + seed * 3.0), 1.7);
  float way = mix(a, (ray + dice(ray * 3.1) + (b - 0.5) * 0.3) / 29.0, 0.78) * 2.0 * PI, far_ = tall * (0.8 + 2.6 * long_) * (0.12 + 0.88 * b), flight = life * 0.5 * sqrt(far_ / (tall * 3.4)), t = (age - c * 0.3) / flight;
  if (t < 0.0 || t > 1.0) return;
  vec3 east = cross(north, city), up = city * cos(far_ * t) + (east * cos(way) + north * sin(way)) * sin(far_ * t), at = up * (1.002 + far_ * mix(1.1, 1.9, c) * t * (1.0 - t));
  if (behind(at)) return;
  float heat = 1.15 * exp(-t * 3.0) + 0.08;
  dot_(at.xy, R / 256.0 * mix(1.25, 0.5, t), fire(heat, mix(ink, line, 0.6)), (0.4 + 0.6 * long_) * smoothstep(1.0, 0.75, t));
}`
/** The wall of air and spray that runs over the earth, torn at its top. */
export const WALL_V = COMMON + STRIKE + POINT + `
uniform float front; // degrees
void main() {
  gl_Position = AWAY; gl_PointSize = 1.0; tone = vec4(0.0); wide = 0.0;
  float u = float(gl_VertexID / ${WALL[0]}) / ${(WALL[1] - 1).toFixed(1)}, w = (float(gl_VertexID % ${WALL[0]}) + 0.5 * mod(u * ${(WALL[1] - 1).toFixed(1)}, 2.0)) / ${WALL[0]}.0, way = w * 2.0 * PI;
  float left = 1.0 - clamp(age / (life * 0.62), 0.0, 1.0), torn = 0.35 + 0.65 * soft(w * 60.0, 3.0 + seed) * (0.6 + 0.4 * soft(w * 210.0, 9.0));
  if (age < 0.05 || left <= 0.0 || u > torn) return;
  float d = radians(front + u * u * 1.8);
  vec3 east = cross(north, city), up = city * cos(d) + (east * cos(way) + north * sin(way)) * sin(d), at = up * (1.003 + u * tall * 0.55 * left);
  if (behind(at)) return;
  dot_(at.xy, R / 256.0 * mix(1.1, 0.55, u), mix(line, ink, smoothstep(torn * 0.5, torn, u)), left * (0.9 - 0.45 * u) * min(1.0, stage * 0.5 + 0.2));
}`
/**
 * The plume: a body of hot cloud and water in the space of the earth. It bursts, rises, rolls out into an umbrella, cools and tears apart.
 * Each sign is one bundle of rays through it, reckoned into a little sheet: red how light, green how hot, blue how much water, alpha how
 * dense.
 */
export const BODY_V = `#version 300 es
in vec2 q;
uniform vec4 box; // left, bottom, width and height in radii
out vec2 s;
void main() { s = box.xy + (q * 0.5 + 0.5) * box.zw; gl_Position = vec4(q, 0.0, 1.0); }`
export const BODY_F = COMMON + STRIKE + `
uniform float steps;
in vec2 s;
out vec4 color;
float hash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float mist(vec3 x) {
  vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash(i), hash(i + vec3(1, 0, 0)), f.x), mix(hash(i + vec3(0, 1, 0)), hash(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(hash(i + vec3(0, 0, 1)), hash(i + vec3(1, 0, 1)), f.x), mix(hash(i + vec3(0, 1, 1)), hash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
float puffs(vec3 p) { return 0.62 * abs(2.0 * mist(p) - 1.0) + 0.28 * abs(2.0 * mist(p * 2.13 + 7.3) - 1.0); } // round heads with sharp folds
float old, top_, broad, thick, fold;
/** Here, in heights of the plume (sideways, sideways, up): how dense, how hot, how deep under the skin, how much water. */
vec4 dense(vec3 q) {
  float l = length(q.xy), first = exp(-age / 0.9);
  vec2 way = q.xy / max(l, 1e-4);
  float crest = top_ + 0.022 * sin(l * 15.0 - age * 3.0) * smoothstep(0.1, 0.4, l) * (1.0 - old) - 0.16 * l * l / (broad * broad), v = (q.z - crest) / thick;
  float cap = max(1.0 - length(vec2((l - broad * 0.60) / (broad * 0.42), v)), 1.0 - length(vec2(l / (broad * 0.80), v * 1.15)));
  float w = 0.12 + 0.24 * exp(-q.z * 6.0) + 0.12 * smoothstep(top_ - 0.40, top_, q.z), stem = q.z < top_ ? 1.0 - l / w - 1.4 * smoothstep(0.40, 0.85, old) : -1.0;
  // the crown of water: a cone that opens and falls
  float far_ = 0.16 + 0.56 * (1.0 - exp(-age / 1.4)), high = 0.66 * sin(PI * clamp(age / (life * 0.42), 0.0, 1.0)), lean = far_ + q.z * 0.62;
  float jag = high * (0.55 + 0.75 * mist(vec3(way * 5.0, seed)) + 0.35 * mist(vec3(way * 17.0, seed + 3.0)));
  float crown = high > 0.02 ? min(1.0 - abs(l - lean) / 0.10, (jag - q.z) / 0.12) - 0.6 * smoothstep(0.25, 0.42, old) : -1.0;
  float run = 1.45 * (1.0 - pow(1.0 - min(1.0, old), 2.4)), surge = 1.0 - length(vec2((l - run) / 0.26, q.z / (0.17 * (1.0 - 0.7 * old)))) - 1.3 * smoothstep(0.45, 1.0, old);
  float most = max(max(cap, stem), max(crown, surge));
  if (most < -0.55) return vec4(0.0, 0.0, most, 0.0);
  bool wet = most == crown || most == surge;
  vec3 p = most == stem ? vec3(q.xy * 7.0, q.z * 5.0 - age * 1.5) : most == cap ? vec3(q.xy / broad * 3.6 - way * age * 0.16, v * 0.6 + age * 0.20) : vec3(q.xy * 6.0 - way * age, q.z * 7.0);
  float puff = puffs(p + seed), deep = most + (puff - 0.42) * (most == crown ? 0.7 : 1.35) - 1.9 * smoothstep(0.30, 1.0, old); // it does not fade, it tears
  fold = smoothstep(0.46, 0.12, puff);
  float heat = most == cap ? 1.7 * first * smoothstep(broad, 0.0, l) + (0.85 - 0.4 * v) * exp(-age / (life * 0.30)) * (0.10 + 1.30 * fold) * smoothstep(broad * 1.25, 0.0, l)
    : most == stem ? (1.25 * exp(-q.z * 1.4) + 0.25) * exp(-age / (life * 0.42)) * (0.40 + fold) : 0.30 * exp(-age / 0.8);
  return vec4(smoothstep(0.0, 0.22, deep), heat, deep, wet ? 1.0 : 0.0);
}
void main() {
  old = age / life; top_ = 0.20 + 0.80 * (1.0 - exp(-age / 1.3)); broad = 0.20 + 0.72 * (1.0 - exp(-age / (0.26 * life))); thick = mix(0.30, 0.17, 1.0 - exp(-age / 4.0));
  float flat_ = dot(s, s), outer = pow(1.0 + 1.45 * tall, 2.0), wide_ = 3.1 * tall;
  vec3 middle = city * (1.0 + 0.4 * tall), east = cross(north, city);
  float side = dot(s - middle.xy, s - middle.xy);
  if (flat_ > outer || side > wide_ * wide_ || age < 0.0 || age > life) discard;
  float deep_ = sqrt(wide_ * wide_ - side), from = min(sqrt(outer - flat_), middle.z + deep_), to = max(flat_ < 1.0 ? sqrt(1.0 - flat_) : -sqrt(outer - flat_), middle.z - deep_);
  if (from <= to) discard;
  float step_ = (from - to) / steps, z = from - step_ * hash(vec3(floor(gl_FragCoord.xy), 3.0)), through = 1.0;
  float day = smoothstep(-0.10, 0.30, dot(city, sun));
  vec3 key = normalize(mix(vec3(-0.55, 0.75, 0.36), sun, day * 0.8)), towards = vec3(dot(key, east), dot(key, north), dot(key, city)) * 0.13, sum = vec3(0.0);
  for (int i = 0; i < 48; i++) {
    if (float(i) >= steps) break;
    vec3 P = vec3(s, z); float r = length(P); vec3 n = P / r; vec2 g = vec2(dot(n, east), dot(n, north)); float l = length(g);
    vec3 q = vec3(g / max(l, 1e-5) * atan(l, dot(n, city)), r - 1.0) / tall;
    z -= step_;
    vec4 here = dense(q);
    if (here.x < 0.01) continue;
    float crease = 1.0 - 0.90 * fold, shade = pow(clamp(0.20 + 1.30 * (here.z - dense(q + towards).z), 0.0, 1.0), 1.25) * crease; // which way its skin faces; a fold is dark
    float glow = 0.42 * exp(-length(q - vec3(0.0, 0.0, 0.25)) * 1.6) * exp(-age / (life * 0.38)), a = 1.0 - exp(-here.x * step_ / tall * 30.0);
    sum += vec3(shade * mix(0.8, 1.0, day) * mix(1.0, 0.72, here.w), here.y + glow, here.w) * a * through; through *= 1.0 - a;
    if (through < 0.03) break;
  }
  color = vec4(clamp(sum, 0.0, 1.0), 1.0 - through);
}`
/** The little sheet as signs: heavy where the light is on black paper, and where the shadow is on white. */
export const PLUME_V = COMMON + `
in vec2 q;
uniform vec4 box;
out vec2 at;
void main() { at = q * 0.5 + 0.5; gl_Position = put(box.xy + at * box.zw); }`
export const PLUME_F = COMMON + STRIKE + LETTERS + `
in vec2 at;
uniform sampler2D field;
uniform vec2 cells;
uniform float px; // the smallest square in dots of the screen
out vec4 color;
vec4 see(vec2 g) { return texture(field, g / cells); }
/** How heavy the sign is: with the light on black paper, with the shadow on white, and full where it burns. */
float weight(vec4 v) {
  vec3 mean = v.rgb / max(v.a, 0.02);
  float light = clamp(mean.r, 0.0, 1.0);
  return mix(mix(0.10 + 1.02 * pow(light, 1.7), 0.98 - 1.02 * pow(light, 0.85), white), 1.0, smoothstep(0.25, 0.8, mean.g)) * smoothstep(0.0, 0.7, v.a);
}
void main() {
  vec2 g = at * cells, big = floor(g / 4.0) * 4.0, mid = floor(g / 2.0) * 2.0, i = floor(g);
  // Three sizes: four, two or one, by what the whole of its place holds.
  vec4 a = see(big + 1.0), b = see(big + vec2(3.0, 1.0)), c_ = see(big + vec2(1.0, 3.0)), d = see(big + 3.0), v = (a + b + c_ + d) * 0.25, w = see(mid + 1.0);
  float size = 1.0, turnover = floor(time * 1.1 + noise(big.x, big.y) * 9.0);
  if (min(min(a.a, b.a), min(c_.a, d.a)) > 0.70 && weight(v) > 0.32 && noise(big.x + turnover, big.y) < 0.72) { size = 4.0; i = big; }
  else if (w.a > 0.42 && weight(w) > 0.13 && noise(mid.x + floor(time * 1.7 + noise(mid.x, mid.y) * 9.0), mid.y) < 0.86) { size = 2.0; i = mid; v = w; }
  else v = see(i + 0.5);
  if (v.a < 0.05) discard;
  vec3 mean = v.rgb / v.a;
  vec2 f = (g - i) / size; f.y = 1.0 - f.y;
  float heavy = weight(v), one = noise(i.x * 1.7 + turnover, i.y), mark;
  #define PICK(list) list[int(clamp(floor(pow(heavy, 0.9) * float(list.length()) + (one - 0.5) * 2.2), 0.0, float(list.length()) - 1.0))]
  if (size > 1.5) mark = letter(mean.g > 0.24 ? PICK(FIRE) : PICK(WATER), f, px * size);
  else {
    float roll = noise(i.x * 13.0 + i.y, floor(time * 6.0 + noise(i.x, i.y) * 6.0));
    mark = half_letter(roll > 0.955 && heavy > 0.2 ? WILD[int(noise(i.x + roll, i.y) * float(WILD.length()))] : RAMP[1 + int(min(0.999, heavy) * float(RAMP.length() - 1))], f, px);
  }
  vec3 c = fire(mean.g, mix(ink, line, mean.b * 0.6)) ;
  c = mix(paper, c, mix(0.45, 1.0, smoothstep(0.0, 0.55, heavy)));
  float body = smoothstep(0.05, 0.5, v.a) * 0.92; // the signs stand on paper, so they can be read over the land
  color = vec4(mix(paper, c, mark), 1.0) * max(body, mark);
}`
/** Its number, 壱 弐 参, burnt flat into the water: it flashes with the hit, lies there under the cloud, cools and crumbles. */
export const BRAND_V = COMMON + STRIKE + `
in vec2 q;
out vec2 s;
void main() { s = city.xy + q * tall * 1.3; gl_Position = put(s); }`
export const BRAND_F = COMMON + STRIKE + LETTERS + `
in vec2 s;
uniform float stay; // seconds it is there after the cloud has gone
out vec4 color;
void main() {
  float flat_ = dot(s, s);
  if (flat_ > 0.99) discard;
  vec3 n = vec3(s, sqrt(1.0 - flat_)), east = cross(north, city); vec2 g = vec2(dot(n, east), dot(n, north));
  g = g / max(length(g), 1e-5) * atan(length(g), dot(n, city)) / (tall * 0.62); // flat on the ground, north up
  if (max(abs(g.x), abs(g.y)) > 1.0) discard;
  vec2 at = (vec2((stage - 1.0) * 3.0, ${ROWS}.0) + clamp(vec2(g.x, -g.y) * 0.5 + 0.5, 0.01, 0.99) * 3.0) / vec2(${COLUMNS}.0, ${SHEET_ROWS}.0);
  float px = tall * 0.62 * 2.0 * R / 3.0, body = textureLod(signs, at, max(0.0, log2(${CELL}.0 / px) - 0.5)).a;
  float left = 1.0 - smoothstep(life * 0.66, life + stay, age), dust = 0.6 * soft(g.x * 7.0 + 30.0, floor(g.y * 7.0)) + 0.4 * dice(floor(g.x * 26.0) + floor(g.y * 26.0) * 57.0);
  float a = body * smoothstep(-0.08, 0.08, left * 1.15 - dust) * smoothstep(0.0, 0.18, n.z) * smoothstep(0.0, 0.12, age);
  a *= max(exp(-age / 0.7), smoothstep(life * 0.45, life * 0.8, age)); // under the cloud it is not seen
  color = vec4(fire(1.3 * exp(-age / 0.8) + 0.55 * exp(-age / (life * 0.5)), line), 1.0) * a;
}`
