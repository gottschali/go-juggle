import { describe, expect, it } from 'vitest'
import { JmlError, jmlTimeline, jmlToChoreo, parseJml, siteswapSlots } from './jml'

// A 3-ball cascade written the way Juggling Lab writes a JML pattern: the
// right hand's events only, the left hand's made by the switchdelay
// symmetry. A beat is 0.25 s; the right hand throws prop 1 inside at beat 0
// and catches prop 3 outside at beat 1.4, a dwell of 0.6 beats. The left
// hand does the same a beat later, so prop 1 goes to 2 (switchdelay), and a
// loop later the right hand throws prop 3 (delay).
const cascade = `
<line display="Cascade" notation="jml">
<pattern>
<title>Cascade &amp; more</title>
<basepattern notation="siteswap">pattern=3;dwell=0.6;title=Cascade</basepattern>
<setup jugglers="1" paths="3" props="1,1,1"/>
<symmetry type="delay" pperm="(1,3,2)" delay="0.5"/>
<symmetry type="switchdelay" jperm="(1,1*)" pperm="(1,2,3)"/>
<event x="10" y="0" z="0" t="0" hand="1:right">
<throw path="1" type="toss"/>
</event>
<event x="22" y="0" z="8" t="0.1" hand="1:right"/>
<event x="30" y="0" z="0" t="0.35" hand="1:right">
<catch path="3"/>
</event>
</pattern>
</line>`

// A synchronous 4-ball fountain, (4,4): each hand juggles its own two
// props, the left hand written out at x < 0. A sync pair is two beats.
const fountain = `
<pattern>
<basepattern notation="siteswap">pattern=(4,4)</basepattern>
<setup jugglers="1" paths="4" props="1,1,1,1"/>
<symmetry type="delay" pperm="(1,3)(2,4)" delay="0.5"/>
<event x="-10" y="0" z="0" t="0" hand="1:left"><throw path="1" type="toss"/></event>
<event x="12" y="0" z="0" t="0" hand="1:right"><throw path="2" type="toss"/></event>
<event x="-30" y="0" z="0" t="0.3" hand="1:left"><catch path="3"/></event>
<event x="32" y="0" z="0" t="0.3" hand="1:right"><catch path="4"/></event>
</pattern>`

describe('parseJml', () => {
  it('reads the title, base siteswap, setup, symmetries and events', () => {
    const p = parseJml(cascade)
    expect(p.title).toBe('Cascade & more')
    expect(p.base).toEqual({ pattern: '3', dwell: '0.6', title: 'Cascade' })
    expect(p.paths).toBe(3)
    expect(p.symmetries).toEqual([
      { type: 'delay', pperm: '(1,3,2)', delay: 0.5 },
      { type: 'switchdelay', jperm: '(1,1*)', pperm: '(1,2,3)' },
    ])
    expect(p.events).toEqual([
      {
        x: 10,
        y: 0,
        z: 0,
        t: 0,
        juggler: 1,
        hand: 'right',
        transitions: [{ type: 'throw', path: 1 }],
      },
      { x: 22, y: 0, z: 8, t: 0.1, juggler: 1, hand: 'right', transitions: [] },
      {
        x: 30,
        y: 0,
        z: 0,
        t: 0.35,
        juggler: 1,
        hand: 'right',
        transitions: [{ type: 'catch', path: 3 }],
      },
    ])
  })

  it('refuses text without a pattern', () => {
    expect(() => parseJml('<line/>')).toThrow(JmlError)
  })
})

describe('jmlTimeline', () => {
  it('gives the other hand a mirrored copy half a loop later, its paths permuted', () => {
    const { loop, events } = jmlTimeline(parseJml(cascade))
    expect(loop).toBe(0.5)
    const left = events.filter((e) => e.hand === 'left' && e.t >= 0 && e.t < loop)
    // the catch at 0.6 is the next loop's; this loop's comes from the one before,
    // and catches prop 2, which the hand then throws
    expect(left.map((e) => [e.x, Math.round(e.t * 100) / 100, e.transitions])).toEqual([
      [-30, 0.1, [{ type: 'catch', path: 2 }]],
      [-10, 0.25, [{ type: 'throw', path: 2 }]],
      [-22, 0.35, []],
    ])
    // the next loop's right hand throws prop 3
    const next = events.find((e) => e.hand === 'right' && e.t === 0.5)
    expect(next?.transitions).toEqual([{ type: 'throw', path: 3 }])
  })
})

describe('siteswapSlots', () => {
  it('doubles an odd asynchronous period, the right hand on even beats', () => {
    expect(siteswapSlots('423')).toEqual({
      sync: false,
      beats: 6,
      props: 3,
      slots: [
        [
          { kind: 'throw', height: 4, count: 1, crosses: 0 },
          { kind: 'throw', height: 3, count: 1, crosses: 1 },
          { kind: 'hold', height: 2, count: 1, crosses: 0 },
        ],
        [
          { kind: 'hold', height: 2, count: 1, crosses: 0 },
          { kind: 'throw', height: 4, count: 1, crosses: 0 },
          { kind: 'throw', height: 3, count: 1, crosses: 1 },
        ],
      ],
    })
  })

  it('reads multiplexes, zeros and tossed 2s', () => {
    const { slots } = siteswapSlots('[62]502T')
    expect(slots[0].map((s) => s.kind)).toEqual(['throw', 'empty'])
    expect(slots[1].map((s) => s.kind)).toEqual(['throw', 'throw'])
    expect(slots[0][0].height).toBe(6)
    // the 2 beside the 6 is held, not thrown
    expect(slots[0][0].count).toBe(1)
  })

  it('gives a sync pair two beats, its first throw to hand 0, and mirrors a *', () => {
    expect(siteswapSlots('(4,2x)*')).toEqual({
      sync: true,
      beats: 4,
      props: 3,
      slots: [
        [
          { kind: 'throw', height: 4, count: 1, crosses: 0 },
          { kind: 'throw', height: 2, count: 1, crosses: 1 },
        ],
        [
          { kind: 'throw', height: 2, count: 1, crosses: 1 },
          { kind: 'throw', height: 4, count: 1, crosses: 0 },
        ],
      ],
    })
  })

  it('refuses notation it does not read', () => {
    expect(() => siteswapSlots('3p<2|3>')).toThrow(JmlError)
  })
})

describe('jmlToChoreo', () => {
  it('puts the events on the beats of the base siteswap', () => {
    const c = jmlToChoreo(parseJml(cascade))
    expect(c.hand0).toBe('right')
    expect(c.tempo).toBe(4)
    expect(c.dwell).toBe(0.6)
    expect(c.misfit).toBeCloseTo(0, 6)
    // passing its point 0.1 s into the 0.35 s from the throw to the catch
    const slot = (thr: number[], cat: number[], via: number[]) => ({
      thr,
      cat,
      carryVia: [],
      emptyVia: [via],
      emptyT: [0.286],
    })
    expect(c.doc).toEqual({
      period: 2,
      events: [
        [slot([10, 0, 100], [30, 0, 100], [22, 0, 108])],
        [slot([-10, 0, 100], [-30, 0, 100], [-22, 0, 108])],
      ],
    })
  })

  it('mirrors a sync pattern so its left hand, which throws first, is hand 0', () => {
    const c = jmlToChoreo(parseJml(fountain))
    expect(c.hand0).toBe('left')
    expect(c.doc.period).toBe(2)
    expect(c.doc.events[0][0].thr).toEqual([10, 0, 100])
    expect(c.doc.events[0][0].cat).toEqual([30, 0, 100])
    expect(c.doc.events[1][0].thr).toEqual([-12, 0, 100])
  })

  it("keeps a catch's own dwell where it is off the average", () => {
    const late = fountain.replace('t="0.3" hand="1:right"', 't="0.4" hand="1:right"')
    const c = jmlToChoreo(parseJml(late))
    expect(c.dwell).toBe(0.6)
    expect(c.doc.events.map(([e]) => e.dwell)).toEqual([0.8, 0.4])
    expect(jmlToChoreo(parseJml(fountain)).doc.events[0][0].dwell).toBeUndefined()
  })

  it('needs a siteswap', () => {
    const p = parseJml(cascade)
    delete p.base
    expect(() => jmlToChoreo(p)).toThrow(/no base siteswap/)
    expect(jmlToChoreo(p, '3').doc.period).toBe(2)
  })
})
