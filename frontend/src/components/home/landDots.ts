/**
 * The land of the earth as dots: 180 parallels, one degree apart from 89.5° north, each with a dot every degree of arc.
 * A row is a list of runs in base 36 (sea, land, sea, land ...) from 180° west. Made from Natural Earth 1:50m land
 * (public domain, naturalearthdata.com): a dot is land when most of a quarter degree around it is.
 */
const ROWS = [
  ',,,,,,g.1,d.2.3.3,d.c,e.4.1.8.a.1.1.1,f.4.2.8.6.3.c.1,f.h.6.2.g.1,i.1.1.2.2.b.7.1.i.1,d.2.1.1.1.1.1.4.2.b.k.1.7.3,g.3.1.5.5.a.j.2.6.6.6.2,f.1.8.1.8.a.',
  'k.1.7.6,g.2.4.3.1.3.6.a.l.1.7.b.1.1.4.1,g.5.2.3.1.4.6.a.n.1.4.i.3.2,0.1.h.1.1.4.5.5.5.b.n.2.3.k.1.6,6.4.b.5.2.1.1.7.5.b.e.3.c.2.1.s,6.8.2.5.1.5.1.1.1.',
  '1.2.1.1.5.4.b.e.6.9.2.1.1.1.x.1.3,0.1.4.k.1.2.2.4.1.1.2.4.4.a.f.9.2.1.2.9.1.11,0.2.4.t.1.2.1.1.1.3.4.8.j.a.2.1f,0.4.3.w.3.5.4.7.7.1.b.b.2.1i,2.1.2.z.4',
  '.3.6.5.7.4.a.5.1.4.2.1m,6.1.1.y.2.1.1.3.6.5.8.3.b.5.1.1u,4.1.3.w.2.1.2.1.2.4.6.4.m.5.1.1z,7.x.4.1.2.1.3.1.8.4.m.5.2.1t.1.5.1.1,7.y.8.3.b.3.m.6.2.1t.1.',
  '1.1.5,7.z.8.4.c.1.o.6.2.3.1.1q.3.3.1.1,9.4.1.1.6.m.9.4.2.1.z.7.3.1r.1.2.3.2,c.2.8.n.8.8.u.1.5.2.1.3.2.1r.9.2,c.1.1.1.9.n.8.8.t.3.8.2.1.1.1.1.1.1p.a.3,',
  'b.1.d.q.4.1.1.9.u.2.6.1.1.3.2.1t.a.4,a.1.f.s.4.a.v.2.6.3.4.1t.b.4,t.s.1.d.s.2.1.2.6.1.3.1y.b.3,s.1.1.s.2.e.r.2.2.2.3.2a.8.2,t.1.1.t.2.e.r.3.1.4.1.2d.8',
  '.1,w.19.w.4.1.2f.8.1,x.18.1.1.w.1.3.2h.1.1.7.1,z.12.3.1.2.3.z.2j.1.2,11.14.3.4.w.2p,12.14.6.2.y.2n.2.1,12.17.1.1.14.m.1.3.1.8.3.1m,13.15.1.2.16.m.2.a.',
  '4.1n,14.14.1.2.19.9.2.a.7.6.3.1p.4.1,14.13.19.b.3.2.2.9.8.6.3.1o.5.3,15.14.19.9.4.1.1.2.3.7.a.5.3.1m.6.1.1.1,16.14.1a.9.7.3.3.6.3.3.4.6.4.1k.8.1,16.13',
  '.1d.7.6.1.4.3.1.3.2.i.2.1g.1.5.8.2,17.13.1e.7.2.1.3.1.5.1.2.3.2.i.3.1f.2.1.2.2.9.2,18.12.1g.7.c.1.3.3.1.i.4.1e.6.3.8.2,1a.11.1h.6.b.2.5.1.3.i.4.1i.4.2',
  '.7.2,1b.11.1j.1.5.8.f.1.1.2.1.1x.4.2.6.3,1c.11.1o.b.a.1.9.1w.5.3.2.7,1d.10.1m.e.l.1x.a.4,1g.w.1n.g.k.20.4.1.2.4,1h.v.1o.l.4.3.9.21.8.1,1i.u.1p.m.4.6.2',
  '.2.2.22,1j.1.2.r.1q.o.1.2f,1k.2.1.f.3.2.5.2.1q.1e.3.1q,1m.1.1.d.c.2.1k.1.4.1h.2.1q,1m.2.1.c.d.3.1n.15.2.c.3.1o,1o.1.2.b.e.1.1n.18.1.d.6.1k,1p.1.2.b.e.',
  '1.1n.19.2.d.7.1i,1q.1.3.9.23.1a.2.d.3.2.9.1b.2.1,1s.1.2.8.23.1c.2.j.9.18.3.1,1x.7.c.2.1.3.1l.1d.3.j.9.15,1y.7.8.2.7.2.1k.1e.2.j.9.h.4.f.1.2,1y.8.6.3.9',
  '.3.1i.1e.3.h.e.d.5.d.3.1,n.1.1b.8.5.3.e.3.1e.1f.3.g.e.c.8.b.3.2,20.9.1.5.9.2.2.5.2.1.1b.1g.3.e.g.a.a.b.3.1.a.1,23.c.1x.1h.3.c.h.a.b.b.d.2,26.a.1x.1h.3',
  '.a.k.8.c.2.1.a.c.2,2c.9.1s.1j.3.9.l.6.h.a.b.2,2d.9.1s.1k.2.6.p.5.h.b.b.2,2g.6.1t.1l.1.4.r.5.i.a.b.1,2j.3.1t.1n.v.5.h.2.2.7.b.1.3.1,2k.2.b.1.1.2.1g.1m.',
  '6.2.o.4.i.1.3.6.d.1.1.2,2l.2.8.9.2.3.1a.1s.p.3.j.1.4.4.e.3,2m.3.2.1.3.e.1b.1s.p.2.1.1.i.1.5.1.g.1.2.1,2o.3.1.j.1a.1r.q.1.2.1.h.2.o.2,2q.1.2.j.1a.1q.u.',
  '2.h.1.l.5,2u.k.1a.1o.v.1.i.2.f.1.6.2,2u.o.17.a.5.17.1g.3.c.3,2u.q.1l.2.1.13.1c.2.3.3.a.5,2u.r.1o.11.1e.3.1.3.9.5,2t.s.1p.10.1g.2.2.2.7.7,2t.t.1n.z.1j.',
  '3.1.1.5.9.9.1,2s.u.1n.y.1k.4.6.9.3.3.3.1,2g.1.a.x.1l.x.1m.4.5.9.9.1.2.1.1.1,2r.10.1i.x.1m.4.1.1.4.7.2.4.9.2.3.1,2r.12.1h.v.1o.6.3.7.2.3.b.1.2.5,2r.16.',
  '1d.t.1q.4.8.3.2.4.3.1.1.1.1.1.2.b,2q.18.1d.s.1r.3.e.1.1.1.d.a.6.1,2q.1a.1b.r.1t.1.e.1.h.9.1.4,2r.19.1b.r.1u.3.2.1.m.1.4.9.7.1,2s.18.1b.r.1v.6.o.a,2s.1',
  '7.1c.q.22.8.3.2.d.3.3.2,2s.16.1c.r.26.1.3.2.m.3.9.1,2s.15.1d.r.2z.1,2t.13.1e.q.2g.1.1.1.9.1,2t.11.1e.r.8.1.27.6.5.1,7.1.2l.10.1e.r.8.2.25.6.6.2,2t.10.',
  '1d.s.7.2.21.3.1.6.6.3,2t.z.1d.s.5.4.1z.c.5.4,2v.w.1d.q.5.5.1z.e.3.4.l.1.a.1,2v.v.1d.o.6.6.1x.n.u.1,2w.t.1d.n.7.5.1x.n,2v.t.1e.l.8.5.1v.q,2v.s.1e.k.9.4',
  '.1t.t.e.1,2u.r.1f.k.8.4.1r.w.e.1,2t.r.1g.j.8.4.1p.y,2s.o.1i.k.7.4.1o.z,2s.l.1k.j.8.3.1o.10,2r.k.1l.g.b.1.1p.10,2q.k.1l.g.20.z,2p.k.1k.g.20.z,2n.k.1l.e',
  '.21.y,2m.j.1m.d.20.y,2l.j.1m.b.21.x,2k.h.1o.a.21.w,2k.g.1n.9.22.8.7.g,2i.g.1n.8.21.7.9.2.1.b,2h.f.1o.1.27.2.e.1.1.b,2f.d.4e.b.j.1,2e.d.4e.8.j.1,2c.e.4',
  'c.8.k.1.1.1,2b.c.4e.3.m.3,2a.9.52.3,29.9.4f.1.k.1,28.6.4e.2.i.2,27.7.49.3.g.2,25.6.49.1.g.3,23.7.4m.3,22.5.4k.3,20.6.4i.1,1z.6,1x.6,1w.5.2h.1,1u.5,1t.',
  '4.5.2,1s.4,1r.4,1r.3.h.1,,,,,,,,,1i.2,1f.1,1c.1,2k.3.d.1.1.1.1.3.1.2.4.1.1.4,17.1.18.6.7.n,15.2.12.b.3.q.1.1,12.3.10.a.3.t,10.3.m.2.1.2.4.d.1.u,x.2.1.',
  '2.f.p.2.v,o.1.7.1.1.2.e.1j,f.1.6.5.1.6.c.1g,f.4.2.b.b.1d,a.j.b.1a,7.j.9.19,5.1.1.g.9.16,5.e.3.1.3.1.2.14,3.1.1.e.5.1.2.z,5.c.2.1.1.1.2.w,4.d.3.u,3.c.1',
  '.t,1.13,0.1.1.x,0.s,0.m,0.g,0.9,0.3',
].join('').split(',')

export interface LandRow { sin: number; cos: number; /** Sine and cosine of each dot's longitude, in turn. */ turns: Float32Array }

/** The dots, row by row, ready to be turned. */
export function landRows(): LandRow[] {
  return ROWS.map((row, index) => {
    const lat = ((89.5 - index) * Math.PI) / 180
    const count = Math.max(1, Math.round(360 * Math.cos(lat)))
    const turns: number[] = []
    let at = 0
    row.split('.').forEach((run, part) => {
      const length = parseInt(run, 36)
      if (part % 2) for (let i = at; i < at + length; i++) {
        const lon = -Math.PI + ((i + 0.5) * 2 * Math.PI) / count
        turns.push(Math.sin(lon), Math.cos(lon))
      }
      at += length
    })
    return { sin: Math.sin(lat), cos: Math.cos(lat), turns: Float32Array.from(turns) }
  }).filter((row) => row.turns.length)
}

/** The same land as a map of 360 by 180 cells, to ask what lies at a place. */
export function landMask(): Uint8Array {
  const mask = new Uint8Array(360 * 180)
  ROWS.forEach((row, index) => {
    const count = Math.max(1, Math.round(360 * Math.cos(((89.5 - index) * Math.PI) / 180)))
    let at = 0
    row.split('.').forEach((run, part) => {
      const length = parseInt(run, 36)
      if (part % 2) mask.fill(1, index * 360 + Math.floor((at * 360) / count), index * 360 + Math.ceil(((at + length) * 360) / count))
      at += length
    })
  })
  return mask
}
