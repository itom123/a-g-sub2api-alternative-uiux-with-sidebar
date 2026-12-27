/**
 * The cities of the earth by night: every place of the world with 120,000 people and more, up to the largest 1,800, on a net of half
 * a degree. From Natural Earth 1:10m populated places (public domain, naturalearthdata.com). It is the census of the world and
 * nothing of ours: no city stands for a customer, a server or a request.
 * A row is "steps to the south : steps to the east times four plus its size", in base 36.
 */
const ROWS = [
  '16:1bc,9:1d0.b8,5:1bo.l4,1:19c.60.51,1:6o.1ec,1:158,1:16d.39.1a,1:181.1g.1c,1:1cg.g,1:1b0.41,1:1co.g.3d.w,1:16p.69,1:19d.2p.15.2p.1p.15,1:1do.5.w.89,1',
  ':135.9.2w.67.8.g.1l.d.9t.1w,1:16t.4.5g.38.5.2w.4l,1:13p.5o.1c.g.5d.19.1o.11.25,1:12p.15.2g.1x.h.15.2g.p.21,1:13c.9.6.8.2g.3u.o.1l.1o.98.5,1:et.nt.t.a.',
  '5.2m.11.24.2d.3d.1g.p.5h,1:13k.9.1o.l.20.14.1c.1k.21.15.30,1:13m.4.5.18.5.o.d.s.6.t.35.1x.g.7w.1s.48.5,1:13w.15.5.k.8.g.8.1t.e.k.71.bo.1c,1:134.9.5.c.',
  'b.5.14.e.5.g.p.28.20.11.g.9.1l,1:ep.p0.5.9.t.a.l.1c.9.p.s.38.58.2w,1:134.h.15.c.9.d.4.2h.6.1g.8.y.1c.4k.58.ag.24,1:ih.ni.1d.t.h.g.h.10.1p.89.24,1:cq.r',
  'c.9.1d.e.l.38.c.14.k,1:14n.t.k.6.1o.1s.w.14.2k.gk,1:ck.s0.s.h.o.s.1k.10.1g.l.o.d.15.k5,1:cx.rk.18.4.t.16.5.w.2t.d.p.fd,1:cu.14.q8.1l.9.2e.k.48.im.15.d',
  ',1:ct.bh.fh.20.8.1k.1g.c.w.d.p.19.c.5.io.1l,1:15g.5d.g.3h.h6.g.11,1:14o.h.9.o.18.d.14.mg.12.11,1:cu.ah.i.hc.12.g.c.c.1c.18.k.co.8g.1t,1:co.6m.5.kl.1c.',
  'i.24.t.18.1s.15.o.58.d9,1:jc.6k.g5.l.2s.i.1o.10.ap.9p,1:co.9t.k2.1p.28.bt.1e.8i.a.3k,1:e8.7x.b.fs.k.4.s.t.k.d.h.20.18.3w.w.g.71.a5,1:k4.d.l.g.k.9.9.d.',
  'd.g9.4.8.1o.4w.3o.p.5c.p.39.11.6x.5.11.l.26,1:k8.10.8.6.21.g.5.6.iw.1l.l.80.29.b1.14,1:kc.b.3d.9.e0.4q.21.s.lc.5.i.5.k.t.2c,1:j8.o.l.5.8.p.i.1x.ed.s.x',
  '.q.41.3p.1x.5i.31.p.7p.l.5.10,1:f5.3g.5.2g.t.8.1l.5.ed.52.4.l.2r.9.4.21.8.6x.9.4.1p.6y.c.h.p.d.e.i.s.34,1:go.5m.p.d.f.fr.45.1t.58.o.6.4d.8.4.9.8.8a.15',
  '.1p.48,1:f8.5p.h.9.1g.f.4.n1.d.m.4.1t.p.4g.8.8.c.6k.3m.l.7.p.15.p,1:dc.3e.6e.gx.o.5o.20.6p.21.6w.19.t.5.e.w.8.p.34.8,1:gp.2d.g.g.1e.1q.j4.c4.k.9.7g.3d',
  '.f.8.u.x.6.c,1:cs.a.72.i2.1w.66.4.1t.p.4.10.15.4c.9.1x.6h.1c.11.58.6,1:cu.9.7x.c.ho.x.39.g.1u.18.t.1c.d.8.19.2p.2c.7h.2a.9.a.2g.8.8.2l,1:ct.6.8.59.4h.',
  'fx.4p.4w.1t.11.e1.p.8.16.5.12.7.8.2s,1:j8.3t.5.g4.1i.g.g.9.i.4l.x.5.5.h.d.x.2k.5p.7p.u.k.4k,1:dd.p8.h.1p.t.6k.1l.18.d.k.4.1i.1p.g.7d.2u.c.a.i.1x.21.4.',
  '9.8.9.4,1:ei.49.21.p.s.4.8.5.g5.1p.w.14.w.52.1l.1l.1g.c.24.1c.6m.1p.d.8.5.m.l.a.1c.5.e.9.1g.g.c,1:dl.4t.ll.1g.6p.w.11.9.c.13.bh.1o.l.9.9.d.p.29.1p.n,1',
  ':gd.3p.10.o.d.g.g8.10.2p.54.p.2p.5e.74.10.12.9.9.i.a.1s.5.d.6.1i.5.a.d,1:ds.5o.1c.ht.11.8h.5.2d.x.2h.1m.d.7x.9.d.6.u.q.e.d.5.1w.16.d.a.7.9.9,1:dv.6.8.',
  '7w.gi.d.5.3c.5q.30.5.g.4h.4.9.h.8p.l.m.2p.h.d.5,1:du.1e.28.3d.m.k.gm.9u.1k.4.7.w.54.e.91.5.4.m.h.9.1h.y.o,1:dx.4m.3t.kq.4x.5c.2l.9e.15.2o.5.5.9,1:e2.d',
  '.41.5.o.w.14.gw.5c.4p.1t.5.c.k.q.50.5.5.4.6t.p.h.1d.l.5,1:e4.19.11.mo.5h.w.2i.4.5.1x.4.g.1p.41.e.8h.i.m.a.e.5.5.9.2c,1:gd.lx.8w.5.h.4.31.3t.1k.6.8.7.5',
  '.5.6h.35.i.29,1:1aq.5.5.5.24.19.3c.2o.8.e.6q.m.t.1d.9.9.5.b,1:id.1h.o.8.k.p.g1.94.9.3c.5.4.1x.3k.s.5.9.5u.d.1d.5.a.6.b.l.q,1:k1.qz.d.7p.s.a.1d.5o.2p.1',
  '5.5.a,1:i5.q.5.s0.3u.11.1x.2d.18.4.30.2t.d.f.18.4.5.p.9,1:fd.9.6c.4.ox.9x.8.4.5.d.5p.a.1d.1o.5.c,1:gh.5h.eg.bt.24.5g.1j.5.4.d.7d.u.h.t,1:lq.g.eg.a9.9l',
  '.11.g.50.2e.d.5.c.y,1:fk.2d.g.3d.g.os.2c.5w.9.1d.c.8.1o.5.41.t.1l,1:hg.th.44.1l.4e.c.6.4.4.i.l.6h.l,1:m4.5.ot.2s.1e.55.d.1e.1t.2x.t.9.6.15.1g.c,1:fs.2',
  'd.4.5.3g.j.p0.41.40.25.1o.s.4.l.4o.i.12.1t,1:h1.l.6.n5.6h.3t.h.x.2x.4.18.x.t.9.i.1k.2p.1h.1w,1:g5.6o.tl.2n.21.1g.l.g.s.c.g.15.k.a.l.1x.s.d.m.7,1:1bc.1',
  'h.1m.1t.49.3d.34.1a.d.1h.e.6,1:gt.uk.14.24.1t.58.1p.7m.8,1:i0.wh.2g.5.3o.m.1t.d.8.n.4.c.2g.1t.d.c.i.x,1:gc.w.4i.xs.r.t.x.1d.l.4.6.4a.x.5.7.6.4.1a,1:i9',
  '.40.xl.i.q.2v.u.41.p.5.7.1i,1:h9.d.12h.29.p.28.9.2s.l.9.d,1:4x.bs.60.q2.9.5.6g.38.4s.5.p,1:hh.2p.l.2c.xa.h.p.a.l.5i.6.y,1:h2.g.4.5.o.129.l.21.4g,1:h8.',
  's.4.51.8.o.wh.d.x.3p.3a,1:hc.9.e.7.9.9.5y.nx.82.w.1s,1:h0.11.a.8.9.11n.c.p.4s,1:ic.5m.m.4.u.v6.k.c.8.5x.w,1:j0.d.3l.28.bd.d0.7s.h.55,1:1ds.75.9.f.c.q.',
  '30.1g,1:ht.t.121.8.1g.2s.e,1:jd.115.1j.3t.18.11.2x,1:10c.k9.o.5.k.65,1:kh.qu.x.l.16.6x.c.9w,1:jg.9.gk.cg.x.7l.5k.o.w.2k,1:jx.6k.9q.bc.3g.61.x.97,1:k4.',
  'l.fs.5k.7s.71.5n.1x.2p.4,1:k9.k9.14.44.45.7c.k.4o.4.4x,1:155.l.50.k.2t.6p.n.r.9o,1:129.1h.hd.4.4s.24.9,1:kt.ft.4w.i.11.h.28.c8.6c,1:og.ec.3w.6x.7d.h.6',
  '1.4g,1:ne.9.fg.2p.fi.5.9.4.67.5.8.3g,1:n9.g.i.12.o.k.fd.k.8.k.8.6s.dg.c.3g.5.9,1:ld.39.e.5.p.gd.ey.h.60.9,1:n8.1g.1d.b1.2s.1o.1l.6c.h.7g.k.5o.4,1:md.s',
  '.im.6y.8g.d.60,1:o8.4.1t.b1.o.39.7t.8d.5.50.5h,1:nx.5.1w.f1.5.g8.ad,1:12x.22.5.5.9.k.14,1:nt.3c.bg.29.c.4.gk.4k.4t.g.d,1:na.ed.26.x.b.h.h,1:rs.ch.10.d',
  '.p.k4.d.35.g.1l,1:136.y.1d.8.4.o.ix.16.k,1:n9.fc.14.1x.5.5.5.kg.38,1:n8.5.b.jg.15.id.2w.w,1:mw.s.ic.6.i.kg,1:n2.12y.4,1:n8.3c.25.i8.f4.l,1:n0.13o,1:1e',
  '5.cl,1:1q0.4.x.7.1h.39,1:ms.ot.fo.10,1:165.3h.10.p.4.k.ep.4s,1:mm.65.fg.2g.18.gl,1:1c0.1g.cx.3p,1:m4.149.4d,1:mk.6q.j2.et.31,1:ma.oh,1:rw.29.gd.4.t,1:',
  'mg.4a.j4.hi,1:m8.9a.f4.1k.9.h5.10.20,1:np.p5.e1,1:17j,1:m4.8d.c9.1l.4g.hx,1:tg.y1,1:w9.as.21.9.2s.p.f7,1:18o.j1.g,1:m9.4d.4o.t.9.g4.i.f0.6.c.4.9.i,1:q',
  '0.120.9.h.h,1:mh.9u.wd.c.5.8.c,1:ng.8k.xl.9.24,1:mk.38.h7.4k,1:v0.15.14k,1:ow.4c.128,1:19p,1:vt.e9,1:1a5,1:mz.h,1:vd.c9,1:vi.et.4,1:o0,1:n8.28.m5,1:1d',
  '0,1:uw.c.4.hg,1:og.35.it,1:te.ih,1:o5.u.46.4.14,2:p8.5,1:oc.s.y.ky,2:pg.3t.1g.gk.8.36,1:ul,1:og.4w.z.g5.1h.2o.2d,1:rx.1k.1m.ls,1:t0.d,1:us,1:sw.1h,1:t',
  '4.d.t.8.dc,1:tm.9.5.h.7.8.g4,1:oc.44.9.t.b,1:pg.4a.gw,2:ph.2o.s,1:ra.p.16.5.h5.o,1:r4.j6.6.x,1:t5.h5.4,1:pl.3k.4,1:qw.o.1p.18u,1:po.k9.s9,2:so.h5,1:s0',
  '.p.hg.p,1:sq.ia,3:ot.11.t,1:sc.11i,2:o5.l.1x.jo.rl,1:of.x,1:oc.ju.1l.ry,1:r3.1ak,1:r5.i.179,1:214,2:ns,1:nt.1j5,2:r9.192.5,1:nw.28,1:ow,5:26w,4:26c',
].join('').split(',')

/** Latitude, longitude and size (0 to 3) of each, in turn. */
export function lights(): Float32Array {
  const out: number[] = []
  let row = 0
  for (const line of ROWS) {
    const [down, cells] = line.split(':') as [string, string]
    row += parseInt(down, 36)
    let at = 0
    for (const cell of cells.split('.')) {
      const value = parseInt(cell, 36)
      at += value >> 2
      out.push(90 - row / 2, at / 2 - 180, value & 3)
    }
  }
  return Float32Array.from(out)
}
