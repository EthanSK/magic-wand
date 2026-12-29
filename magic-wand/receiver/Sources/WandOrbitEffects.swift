import Foundation
import CoreGraphics

/// The trail itself is the moving centre of gravity. The drawing lane owns this
/// short-lived cast. Positions stay in desktop points, so particles launched
/// before a turn don't follow the new pointer or stop at a display boundary.
/// All the light is batched into the six existing translucent scene layers.
struct WandOrbitEffects {
    struct Badge: Equatable {
        let name: String
        let author: String
    }

    private struct Flight {
        var x, y, vx, vy: CGFloat
        let lifetime, depth, width, chirality, spin: CGFloat
        let mark: Int
        var age: CGFloat = 0
    }

    private var flights: [Flight] = []
    private var key: Int?
    private var last: CGFloat = 0, tail: CGFloat = 0, budget: CGFloat = 0
    private var launch = 0
    private var prior = CGPoint.zero

    mutating func reset() { self = Self() }

    private static func unit(_ x: CGFloat) -> CGFloat { min(1,max(0,x)) }
    private static func smooth(_ x: CGFloat) -> CGFloat {
        let t = unit(x)
        return t*t*(3-2*t)
    }

    // Stable within a cast. No sampling of the clock, the cursor or any input.
    private static func unitNoise(_ n: Int, _ seed: Int) -> CGFloat {
        var x = UInt32(truncatingIfNeeded: n) &* 0x9e3779b9 &+ UInt32(truncatingIfNeeded: seed)
        x ^= x >> 16
        x &*= 0x7feb352d
        x ^= x >> 15
        x &*= 0x846ca68b
        return CGFloat((x ^ (x >> 16)) >> 8) / 16777216
    }

    // These curves only add to the current frame. No individual layers,
    // callbacks, CAAnimations, images, open paths or background disk.
    fileprivate struct Brush {
        let ink: WandSpellCanvas
        let mode: WandTrailElement
        let center: CGPoint
        let time, phase, size, power, intensity, spin, weight: CGFloat
        let seed: Int
        var simple: Bool { ink.simple }
        func random(_ i: Int) -> CGFloat { unitNoise(i,seed) }
        func point(_ x: CGFloat, _ y: CGFloat) -> CGPoint {
            CGPoint(x:center.x+x,y:center.y+y)
        }

        private func paint(_ band: Int) -> CGMutablePath {
            switch band {
            case 0: return ink.night
            case 1: return ink.pearl
            case 2: return ink.heat
            case 3: return ink.light
            case 4: return ink.dark
            default: return ink.glint
            }
        }
        func dot(_ p: CGPoint, _ radius: CGFloat, _ band: Int) {
            var r = radius * weight
            guard r > 0.12 else { return }
            let x = p.x-ink.pointer.x, y = p.y-ink.pointer.y
            if abs(x) < 24+r && abs(y) < 24+r {
                r *= smooth((hypot(x,y)-r-8)/16)
            }
            guard r > 0.12 else { return }
            if band == 2 && radius > 1.05 { dot(p,radius*2.65,0) }
            paint(band).addEllipse(in:CGRect(x:p.x-r,y:p.y-r,width:2*r,height:2*r))
        }
        func blade(_ a: CGPoint, _ b: CGPoint, _ halfWidth: CGFloat, _ band: Int, _ bend: CGFloat = 0) {
            var r = weight * halfWidth
            guard r > 0.085 else { return }
            let dx = b.x-a.x, dy = b.y-a.y, sq = dx*dx+dy*dy
            guard sq > 0.025 else { return }
            let x = ink.pointer.x-a.x, y = ink.pointer.y-a.y
            // Never cover the hotspot, including between the ends of a beam.
            let u = unit((dx*x+dy*y)/sq)
            let reach = 24+r+abs(bend)
            if abs(x-dx*u) < reach && abs(y-dy*u) < reach {
                r *= smooth((hypot(x-dx*u,y-dy*u)-r-abs(bend)-8)/16)
            }
            guard r > 0.085 else { return }
            if band == 2 && halfWidth > 0.6 { blade(a,b,halfWidth*2.8,0,bend) }
            let midX = (a.x+b.x)*0.5, midY = (a.y+b.y)*0.5
            let s = 2 / sqrt(sq)
            let lo = s*(bend-r), hi = s*(bend+r)
            let path = paint(band)
            // Match the nonzero winding of addEllipse so crossings stay luminous.
            path.move(to:a)
            path.addQuadCurve(to:b,control:CGPoint(x:midX-dy*lo,y:midY+dx*lo))
            path.addQuadCurve(to:a,control:CGPoint(x:midX-dy*hi,y:midY+dx*hi))
            path.closeSubpath()
        }
    }

    private enum Scene: Int {
        case braid, prism, garden, lens, thunder, tide

        var badge: Badge {
            switch self {
            case .braid: return Badge(name:"Helix jet",author:"GPT Astra")
            case .garden: return Badge(name:"Star garden",author:"GPT Astra")
            case .thunder: return Badge(name:"Ion crown",author:"GPT Astra")
            case .tide: return Badge(name:"Glass tide",author:"GPT Astra")
            case .prism: return Badge(name:"Braided Warp Loom",author:"Gemini Neon")
            case .lens: return Badge(name:"Tidal Prism Wake",author:"Gemini Neon")
            }
        }
    }

    // Let two scenes share the same physical field during a transition. The
    // law acting on an existing particle may change, but its position never
    // resets. Successive passes through a motif also change its source, twist,
    // speed and orientation. There's no fixed-duration movie or reset frame.
    @discardableResult
    mutating func draw(_ ink: WandSpellCanvas, mode: WandTrailElement, desktop: CGRect) -> Badge {
        let c = CGPoint(x:ink.fit.tx,y:ink.fit.ty)
        guard ink.time.isFinite, ink.time >= 0, c.x.isFinite, c.y.isFinite,
              ink.pointer.x.isFinite, ink.pointer.y.isFinite, ink.minor.isFinite,
              ink.ending.isFinite, ink.intensity.isFinite else { reset(); return Scene.braid.badge }
        let t = ink.time, out = Self.unit(ink.ending)
        if key != ink.seed || t < last {
            reset()
            key = ink.seed
            prior = c
            last = t
            budget = 4
        }
        let dt = max(t-last, max(0,out-tail)*0.9)
        last = t
        tail = out
        if dt > 0.32 { flights.removeAll(keepingCapacity:true); budget = 1; prior = c }
        let step = min(0.08,dt)
        let long = 1 - exp(-t/10)
        let intensity = Self.unit(ink.intensity)
        let force = (0.12 + 0.48*long + 0.4*intensity)
        let size = min(184,max(63,52+ink.minor*0.43+34*long))
        let spin: CGFloat = ink.direction < 0 ? -1:1
        let clock = min(t,1e9)
        let page = Int(clock/8)
        let local = clock-8*CGFloat(page)
        let next = Self.smooth((local-6.8)/1.2)
        let offset = Int(Self.unitNoise(37,ink.seed)*6)
        func scene(_ index: Int) -> Scene {
            // Opposite parity at the group boundary prevents a repeated scene.
            // A new orientation and a paired shift vary each six-scene pass.
            let cycle = index/6
            let stride = Self.unitNoise(cycle &+ 38,ink.seed)<0.5 ? 1:5
            return Scene(rawValue:(offset+2*cycle+index*stride) % 6) ?? .braid
        }
        func brush(_ index: Int, _ at: CGFloat, _ weight: CGFloat) -> Brush {
            Brush(ink:ink,mode:mode,center:c,time:at,phase:Self.unit(at/9.2),size:size,
                  power:force,intensity:intensity,spin:spin,weight:weight,
                  seed:ink.seed &+ (index &* 104729))
        }
        let a = scene(page), b = scene(page+1)
        let age = local + (page == 0 ? 0:1.2)
        let easeOut = 1-Self.smooth(out)
        if next < 1 { Self.core(a,brush(page,age+out*0.25,(1-next)*easeOut)) }
        if next > 0 { Self.core(b,brush(page+1,local-6.8+out*0.25,next*easeOut)) }
        let field = brush(0,t,1)
        if out < 1 { Self.stream(field,ending:out) }
        advance(field, desktop:desktop, dt:step, elapsed:long, ending:out, chapter:page)
        prior = c
        return (next < 0.5 ? a:b).badge
    }

    private static func core(_ scene: Scene, _ b: Brush) {
        guard b.weight > 0.018 else { return }
        switch scene {
        case .braid: braid(b)
        case .prism: neonA(b)
        case .garden: garden(b)
        case .lens: neonB(b)
        case .thunder: thunder(b)
        case .tide: tide(b)
        }
    }
}

// Particle physics and trail launch by GPT Astra. A different force bends the
// stream every chapter. Velocities persist across hand-offs and display edges.
private extension WandOrbitEffects {
    mutating func advance(_ b: Brush, desktop: CGRect, dt: CGFloat, elapsed: CGFloat,
                          ending: CGFloat, chapter: Int) {
        let c = b.center
        let span = desktop.isEmpty || desktop.isInfinite ? b.ink.display : desktop
        let dx = max(abs(span.minX-c.x),abs(span.maxX-c.x))
        let dy = max(abs(span.minY-c.y),abs(span.maxY-c.y))
        let reach = min(16000,max(1200,hypot(dx,dy)))
        let horizon = span.insetBy(dx:-80,dy:-80)
        let cap = b.simple ? 86 : 156
        let phase = 0.61*b.time
        let bearing = atan2(b.ink.pointer.y-c.y,b.ink.pointer.x-c.x)
        let azimuth = phase*b.spin + bearing*0.4
        let law = (chapter + Int(Self.unitNoise(7,b.ink.seed)*7)) % 7
        let windX = cos(phase), windY = sin(phase)
        // Integrate emission time instead of emitting per frame. Do not
        // backfill a stall or draw a line across an origin jump.
        if ending == 0 {
            budget += dt * (b.simple ? 14+16*b.power:21+31*b.power)
            let n = min(6,Int(budget))
            budget -= CGFloat(n)
            let steady = hypot(prior.x-c.x,prior.y-c.y) < 190
            for j in 0..<n where flights.count < cap {
                launch &+= 1
                let key = launch &* 11
                let arm: CGFloat = b.random(key+1) > 0.5 ? 1 : -1
                let z = b.random(key+2)
                let spread = 0.35+1.9*elapsed
                let twist = sin(phase*2+3*z)*0.43
                var angle = azimuth + twist + spread*(b.random(key+3)-0.5)
                if launch % 3 == 0 { angle = CGFloat(launch)*2.399963 + phase }
                if arm < 0 { angle += .pi }
                let offset = b.size * (0.08 + 0.35*b.random(key+5))
                let f = steady ? CGFloat(j+1)/CGFloat(n):1
                let x = prior.x+(c.x-prior.x)*f+offset*cos(angle)
                let y = prior.y+(c.y-prior.y)*f+offset*sin(angle)
                let life = 1.05 + z*0.68 + elapsed*1.46
                let slope = 0.12 + 1.36*elapsed*elapsed
                let speed = 120 + (reach*slope/life)*(0.34+1.23*z)
                let tilt = angle + b.spin*(0.25+0.8*(1-z))
                let r = (0.45+1.5*z*z)*(0.85+0.38*b.power)
                flights.append(Flight(x:x,y:y,vx:cos(tilt)*speed,vy:sin(tilt)*speed,
                                      lifetime:life,depth:z,width:r,chirality:arm,
                                      spin:b.random(key+4)*6.28,mark:launch))
            }
        }
        var live = 0
        for i in flights.indices {
            var f = flights[i]
            f.age += dt
            guard f.age < f.lifetime else { continue }
            let rx = f.x-c.x, ry = f.y-c.y
            let distance = sqrt(rx*rx+ry*ry+b.size*b.size*0.16)
            let inverse = b.size/distance
            // Softened attraction near the moving core. At escape distance,
            // switching laws bends the object instead of teleporting it.
            let gravity = -255*inverse/distance
            let spin = b.spin * f.chirality
            let phi = f.spin+phase
            var ax = rx*gravity, ay = ry*gravity
            switch law {
            case 0: // Spiral in a rotating magnetic current.
                let rate = 0.72*spin*min(1,3*inverse)
                ax -= f.vy*rate; ay += f.vx*rate
            case 1: // Tidal compression perpendicular to a turning axis.
                let pull = 300*(rx*windY-ry*windX)/distance
                ax -= pull*windY; ay += pull*windX
            case 2: // Twin outflows, opposite charges peel apart.
                ax += spin*265*windX; ay += spin*265*windY
            case 3: // Travelling pressure fronts.
                let ripple = 490*sin(distance*0.014-phase*5)/distance
                ax += rx*ripple; ay += ry*ripple
            case 4: // A rotating saddle.
                let k = 290/distance
                ax += (rx*windX+ry*windY)*k; ay += (rx*windY-ry*windX)*k
            case 5: // Resonant scattering as fast and slow streams cross.
                let flutter = 370*sin(phi+f.age*6)*spin
                ax += windY*flutter; ay -= windX*flutter
            default: // Lift and drag depend on depth.
                ax += 290*cos(phi)*f.depth
                ay -= 430*(1-f.depth)+80*sin(phi)
            }
            f.vx += dt*ax; f.vy += dt*ay
            f.x += f.vx*dt*(1+ending*2)
            f.y += f.vy*dt*(1+ending*2)
            let p = CGPoint(x:f.x,y:f.y)
            guard horizon.contains(p) else { continue }
            flights[live] = f
            live += 1
            let age = f.age/f.lifetime
            let enter = Self.smooth(0.25+age*19)
            let leave = Self.smooth(4.5*(1-age))*(1-ending*ending)
            let r = f.width*enter*leave
            guard r>0.17 else { continue }
            let trail = 0.007+f.depth*0.021
            let q = CGPoint(x:f.x-f.vx*trail,y:f.y-f.vy*trail)
            let bend = r*sin(phi*2+age*8)
            if b.mode == .nature && f.depth > 0.46 {
                // A winged seed, curling away from the vein of the leaf.
                b.blade(q,p,r*1.8,2,bend*2)
                b.blade(q,p,r*0.42,3,bend)
                b.dot(p,r*0.60,5)
            } else {
                b.blade(q,p,r*1.22,2,bend)
                b.blade(q,p,r*0.45,b.mode == .fire ? 3:1,bend)
                b.dot(p,r*0.95,f.depth>0.6 ? 5:3)
                if f.mark % 4 == 0 {
                    let t = (0.39+0.25*sin(phi+age*5))*trail
                    let spall = CGPoint(x:q.x+f.vy*t,y:q.y-f.vx*t)
                    b.blade(spall,p,r*0.38,3,-bend)
                    b.dot(spall,0.64*r,1)
                }
                if f.depth > 0.86 {
                    let w = r*(2.4+sin(phi*3+age*14))
                    b.blade(CGPoint(x:p.x-w,y:p.y),CGPoint(x:p.x+w,y:p.y),0.34*r,3)
                    b.blade(CGPoint(x:p.x,y:p.y-w*1.4),CGPoint(x:p.x,y:p.y+w*1.4),0.34*r,3)
                }
            }
        }
        if live < flights.count { flights.removeLast(flights.count-live) }
    }
}

// Moving constellations by GPT Astra. Each structure lives in the same world
// as its escaping sparks. Vary the force, the projection and the geometry.
private extension WandOrbitEffects {
    // Gossamer ribbons run from the moving hand into the field. A faint
    // nucleus remains visible against both bright and dark desktop content.
    static func stream(_ b: Brush, ending: CGFloat) {
        let c = b.center
        let px = b.ink.pointer.x-c.x, py = b.ink.pointer.y-c.y
        let length = hypot(px,py)
        let t = b.time
        let level = (0.72+0.45*b.power)*(1-ending*ending)
        if length > 28 && length < 360 {
            let dx = px/length, dy = py/length
            for k in 0..<3 {
                let phase = t*2.3 + CGFloat(k)*2.094395
                let slide = 0.14*length*cos(phase)
                let span = length-22
                let q = b.point(dx*span-dy*slide*0.15,dy*span+dx*slide*0.15)
                let bend = slide*(0.3 + 0.7*sin(phase)*sin(phase))
                b.blade(c,q,level*1.4,0,bend)
                b.blade(c,q,level*0.65,k==0 ? 5:2,bend)
            }
        }
        let n = b.simple ? 22:52
        let spin = b.spin*t*0.81
        for i in 0..<n {
            let f = CGFloat(i)
            let rate = b.random(i+59)
            let beat = t*(0.32+0.18*rate)+b.random(i+118)
            let u = beat-floor(beat)
            let d = (0.15+1.1*u*u+0.36*ending)*b.size
            let theta = 2.399963*f + spin + (1-u)*2.1*b.spin
            let angle = spin*0.46+0.5
            let x = d*cos(theta)
            let y = d*sin(theta)*(0.24+0.37*rate)
            let p = b.point(x*cos(angle)-y*sin(angle),x*sin(angle)+y*cos(angle))
            let r = (0.41+1.12*rate)*sin(.pi*u)*level
            b.dot(p,1.73*r,0)
            b.dot(p,r,i%4==0 ? 5:3)
            if i%5==0 {
                let q = CGPoint(x:p.x-sin(theta+angle)*8*r,y:p.y+cos(theta+angle)*8*r)
                b.blade(q,p,0.68*r,2,r)
            }
        }
        let a = (2.2+0.43*cos(t*5.2))*level
        b.dot(c,8.1*a,0)
        b.dot(c,3.6*a,2)
        b.dot(c,2.2*a,3)
        b.dot(c,1.4*a,5)
        b.blade(b.point(-13*a,0),b.point(13*a,0),0.81*a,5)
        b.blade(b.point(0,-7*a),b.point(0,7*a),0.53*a,5)
    }

    // Two strands twist around a moving axis. Their depth makes the near
    // windings separate, passing in front of the cooler, narrower far side.
    static func braid(_ b: Brush) {
        let bearing = b.random(3)*6.28 + b.spin*b.time*0.27
        let cx = cos(bearing), cy = sin(bearing)
        let rate = b.spin*(1.75+0.9*b.random(17))
        let turns = 7+4*b.random(6)
        let n = b.simple ? 28:46
        let wave = sin(b.time*0.91)
        for arm in 0..<2 {
            let offset = CGFloat(arm)*CGFloat.pi
            func site(_ u: CGFloat) -> (p:CGPoint, z:CGFloat, r:CGFloat) {
                let theta = u*turns + offset + rate*b.time
                let lobe = sqrt(max(0,1-u*u))
                let radius = lobe*(0.19+0.14*wave+0.08*cos(4*u+b.time))
                let z = sin(theta)
                let bend = 0.2*sin(3*u+b.time*1.7)
                let y = cos(theta)*radius + bend
                let x = u*1.37 + 0.11*sin(theta)*lobe
                let scale = b.size*(1+0.28*z*lobe)
                return (b.point((cx*x-cy*y)*scale,(cx*y+cy*x)*scale),z,lobe*(1.65+z))
            }
            var a = site(-1)
            for i in 1...n {
                let u = 2*CGFloat(i)/CGFloat(n)-1
                let p = site(u)
                let w = (0.31+p.r)*(0.52+0.58*b.power)
                b.blade(a.p,p.p,w*1.42,2)
                b.blade(a.p,p.p,0.44*w,p.z>0 ? 5:3)
                b.dot(p.p,w*(p.z>0 ? 0.91:0.46),p.z>0 ? 3:1)
                if i%4 == 0 && p.z>0 {
                    let split = sin(turns*u+rate*b.time)
                    let d = (8+14*split)*p.r
                    let outer = CGPoint(x:p.p.x+cy*d,y:p.p.y-cx*d)
                    b.blade(p.p,outer,0.54*w,1,2*split*w)
                    b.dot(outer,0.6*w,5)
                }
                a = p
            }
        }
    }

    // Seeds unfold along phyllotactic veins. A wave travels out each stem,
    // opening the two wings at different times as the flower turns in depth.
    static func garden(_ b: Brush) {
        let t = b.time
        let arms = b.simple ? 5:8
        let veins = b.simple ? 5:8
        let bearing = b.spin*t*0.33+b.random(1)*6.28
        for arm in 0..<arms {
            let seed = b.random(arm+3)
            let angle = bearing+2.399963*CGFloat(arm)
            let growth = 0.81 + 0.18*sin(t*1.9+CGFloat(arm)*0.82)
            let scale = b.size*(0.62+0.77*seed)*growth
            let curl = (0.95+0.44*cos(1.2*t+angle))*b.spin
            var p = b.center
            for j in 1...veins {
                let u = CGFloat(j)/CGFloat(veins)
                let a = angle+curl*u*u+0.16*sin(1.8*t+u*3)
                let dx = cos(a), dy = sin(a)
                let depth = 0.67+0.27*sin(angle+t*0.68+u)
                let q = b.point(dx*u*scale,dy*u*scale*depth)
                let thick = 0.5+2*depth*(1-u)
                b.blade(p,q,thick,2)
                b.dot(p,thick*0.73,3)
                let opening = 1+0.48*sin(u*6.2-t*3.5+angle)
                let rib = sin(u*3.08)*scale*0.16*opening
                let side: CGFloat = j%2==0 ? 1:-1
                let tip = CGPoint(x:q.x+rib*(0.4*dx-dy*side),y:q.y+rib*(0.4*dy+dx*side))
                let width = min(4.4,rib*0.17)
                b.blade(p,tip,width,depth>0.6 ? 2:1,width*side)
                b.blade(q,tip,width*0.32,3,width*0.48*side)
                if j%3==0 { b.dot(tip,0.58+0.65*opening,5) }
                p = q
            }
            b.dot(p,2.6*growth,2)
            b.dot(p,1.3*growth,5)
        }
    }

    // Jagged leaders fork at moving streamers. A travelling ridge brightens
    // in sequence instead of flashing the entire field on a frame boundary.
    static func thunder(_ b: Brush) {
        let t = b.time
        let fans = b.simple ? 5:8
        let steps = b.simple ? 8:12
        let phase = b.random(11)*6.28 + b.spin*t*0.52
        for k in 0..<fans {
            let salt = 100*k
            let angle = phase + CGFloat(k)*2.399963
            let depth = 0.68+0.34*cos(angle-0.7*t)
            let heading = angle+0.16*sin(t*2.3+angle)
            let dx = cos(heading), dy = sin(heading)
            let scale = b.size*(0.69 + 1.04*b.random(salt+2))
            let speed = 2.7+0.8*b.random(salt)
            var p = b.center
            for i in 1...steps {
                let u = CGFloat(i)/CGFloat(steps)
                let a = b.random(i+salt+5)*6.28
                let pulse = pow(0.5+0.5*cos(6*u-t*speed+angle),4)
                let along = (u+0.027*sin(a+t*2))*depth
                let across = (0.06+0.09*u)*sin(a+1.6*sin(t*4.5+a))
                let arc = across + 0.22*u*u*sin(t*1.4+angle)
                let q = b.point((dx*along-dy*arc)*scale,(dy*along+dx*arc)*scale)
                let w = (1.45-1.09*u)*(1+pulse)*depth
                b.blade(p,q,w*1.57,2)
                b.blade(p,q,w*0.57,5)
                b.dot(q,w*0.91,3)
                if i%3==2 {
                    let turn = heading+sin(a+t)*1.2
                    let radius = scale*(0.09+0.23*pulse)
                    let end = CGPoint(x:q.x+radius*cos(turn),y:q.y+radius*sin(turn))
                    b.blade(q,end,0.45+0.6*pulse,1,3*sin(a+3*t))
                    b.dot(end,0.6+pulse,5)
                }
                p = q
            }
        }
    }

    // A broken radial wave refracts through an undulating sheet. The bright
    // caustic travels along its fold, then spills sideways out of the sheet.
    static func tide(_ b: Brush) {
        let t = b.time
        let angle = b.random(8)*6.28 + 0.21*sin(t*1.5)
        let radius = b.size*(1.23+0.33*b.power)
        let dx = cos(angle), dy = sin(angle)
        let rate = 0.71 + 0.55*b.random(7)
        let n = b.simple ? 40:78
        for i in 0..<n {
            let u = CGFloat(i)/CGFloat(n)-0.5
            let a = u*4.4+0.73*sin(t*0.92)
            let compression = cos(a*2.2+rate*t)
            let z = sin(a*2.2+rate*t)
            let x = 0.47*a + 0.15*z
            let y = 0.28*sin(4*a+b.spin*t*1.6)
            let k = radius * (0.99+0.19*z)
            let p = b.point((dx*x-dy*y)*k,(dy*x+dx*y)*k)
            let density = pow(0.5-0.5*compression,2)
            let height = k*(0.11+0.49*density)*(1-3.9*u*u)
            let lean = a*0.14+0.12*cos(t*1.7)
            let w = 0.4+0.89*density
            let bend = 5*z
            let q = CGPoint(x:p.x+height*(dx*lean-dy),y:p.y+height*(dy*lean+dx))
            let r = CGPoint(x:p.x-height*(dx*lean-dy)*0.42,y:p.y-height*(dy*lean+dx)*0.42)
            b.blade(p,q,w,2,bend)
            b.blade(p,r,w*0.67,1,-bend)
            b.dot(p,w+0.54,3)
            if (i%3==1) {
                b.dot(q,1.34*w,5)
                b.dot(r,w,2)
            }
        }
    }
}

// 4D light fibres and the 3D prism field by Gemini Neon.

private extension WandOrbitEffects {
    private struct Vec3 {
        var x: CGFloat
        var y: CGFloat
        var z: CGFloat
    }

    private struct Rot3 {
        let cx: CGFloat
        let sx: CGFloat
        let cy: CGFloat
        let sy: CGFloat
        let cz: CGFloat
        let sz: CGFloat

        init(rx: CGFloat, ry: CGFloat, rz: CGFloat) {
            cx = cos(rx); sx = sin(rx)
            cy = cos(ry); sy = sin(ry)
            cz = cos(rz); sz = sin(rz)
        }

        func apply(_ v: Vec3) -> Vec3 {
            let y1: CGFloat = v.y * cx - v.z * sx
            let z1: CGFloat = v.y * sx + v.z * cx
            let x2: CGFloat = v.x * cy + z1 * sy
            let z2: CGFloat = -v.x * sy + z1 * cy
            let x3: CGFloat = x2 * cz - y1 * sz
            let y3: CGFloat = x2 * sz + y1 * cz
            return Vec3(x: x3, y: y3, z: z2)
        }
    }

    private struct Proj {
        let pt: CGPoint
        let z: CGFloat
        let persp: CGFloat
    }

    private struct HopfSample {
        let proj: Proj
        let v3: Vec3
        let w4: CGFloat
    }

    private struct PrismShard {
        let c3: Vec3
        let proj: Proj
        let tipA: CGPoint
        let tipB: CGPoint
        let spec: CGFloat
        let glint: CGFloat
        let seed: CGFloat
    }

    private static func clamp(_ v: CGFloat, _ lo: CGFloat, _ hi: CGFloat) -> CGFloat {
        min(hi, max(lo, v))
    }

    private static func markSize(_ v: CGFloat) -> CGFloat {
        min(4.0, max(0.35, v))
    }

    private static func fract(_ v: CGFloat) -> CGFloat {
        v - floor(v)
    }

    private static func dot3(_ a: Vec3, _ b: Vec3) -> CGFloat {
        a.x * b.x + a.y * b.y + a.z * b.z
    }

    private static func cross3(_ a: Vec3, _ b: Vec3) -> Vec3 {
        Vec3(
            x: a.y * b.z - a.z * b.y,
            y: a.z * b.x - a.x * b.z,
            z: a.x * b.y - a.y * b.x
        )
    }

    private static func norm3(_ v: Vec3) -> Vec3 {
        let m: CGFloat = sqrt(v.x * v.x + v.y * v.y + v.z * v.z)
        if m < 0.0001 { return Vec3(x: 0.0, y: 0.0, z: 1.0) }
        return Vec3(x: v.x / m, y: v.y / m, z: v.z / m)
    }

    private static func modeTempo(_ mode: WandTrailElement) -> CGFloat {
        if case .electricity = mode { return 1.14 }
        if case .fire = mode { return 1.07 }
        if case .nature = mode { return 0.88 }
        return 1.0
    }

    private static func project3(_ v: Vec3, _ scale: CGFloat, _ camDist: CGFloat, _ b: Brush) -> Proj {
        let denom: CGFloat = max(0.9, camDist - v.z)
        let p: CGFloat = camDist / denom
        return Proj(pt: b.point(v.x * scale * p, v.y * scale * p), z: v.z, persp: p)
    }

    private static func safeBlade(
        _ b: Brush,
        _ a: CGPoint,
        _ c: CGPoint,
        _ halfWidth: CGFloat,
        _ band: Int,
        _ bend: CGFloat = 0.0
    ) {
        let dx: CGFloat = c.x - a.x
        let dy: CGFloat = c.y - a.y
        if dx * dx + dy * dy < 0.36 { return }
        b.blade(a, c, markSize(halfWidth), band, bend)
    }

    // Braided Warp Loom: 4D stereographic Hopf fibers turning inside-out from the trail core.
    static func neonA(_ b: Brush) {
        let t: CGFloat = b.time
        let stage: CGFloat = t / 8.0
        let sgn: CGFloat = b.spin < 0.0 ? -1.0 : 1.0
        let pwr: CGFloat = clamp(b.power, 0.0, 1.0)
        let act: CGFloat = clamp(b.intensity, 0.0, 1.0)
        let tempo: CGFloat = modeTempo(b.mode)

        // Gentle spatial tilt from screen position shifts 4D gravity without flicker.
        let driftX: CGFloat = sin(b.center.x * 0.0031 + b.center.y * 0.0019)
        let driftY: CGFloat = cos(b.center.y * 0.0027 - b.center.x * 0.0017)

        let a4: CGFloat = sgn * t * 0.61 * tempo + driftX * 0.42
        let b4: CGFloat = -sgn * t * 0.377 * tempo + stage * 0.43 + driftY * 0.38
        let c4: CGFloat = sin(t * 0.29 + stage * 0.71) * (0.46 + 0.28 * pwr)
        let ca: CGFloat = cos(a4); let sa: CGFloat = sin(a4)
        let cb: CGFloat = cos(b4); let sb: CGFloat = sin(b4)
        let cc: CGFloat = cos(c4); let sc: CGFloat = sin(c4)

        let rot = Rot3(
            rx: 0.44 + cos(t * 0.31 + stage * 0.52) * 0.36 + driftY * 0.24,
            ry: sgn * t * 0.24 * tempo + sin(stage * 0.83) * 0.52 + driftX * 0.32,
            rz: -sgn * t * 0.13 + cos(t * 0.23) * 0.26
        )

        let lPhi: CGFloat = sgn * t * 0.49 + stage * 0.65
        let lElev: CGFloat = sin(t * 0.27) * 0.62
        let light = norm3(Vec3(x: cos(lPhi) * cos(lElev), y: sin(lElev), z: sin(lPhi) * cos(lElev)))

        let bloom: CGFloat = 0.62 + 0.34 * pwr + 0.12 * act + 0.07 * sin(stage * 1.13)
        let scale: CGFloat = b.size * 0.46 * bloom
        let polePull: CGFloat = 0.52 + 0.24 * pwr
        let arcSpan: CGFloat = 1.75 + 0.92 * pwr + 0.52 * clamp(b.phase * 1.4, 0.0, 1.0)
        let origin: CGPoint = b.point(0.0, 0.0)

        let fiberCount: Int = b.simple ? 5 : 6
        let segs: Int = b.simple ? 5 : 6
        let rayLimit: Int = b.simple ? 4 : 6

        for i in 0..<fiberCount {
            let fi: CGFloat = CGFloat(i)
            let r1: CGFloat = b.random(101 + i * 17)
            let r2: CGFloat = b.random(211 + i * 29)
            let r3: CGFloat = b.random(307 + i * 37)

            let innerBand: Bool = (i & 1) == 0
            let etaBase: CGFloat = innerBand ? (0.44 + 0.24 * r1) : (0.82 + 0.38 * r1)
            let xi2: CGFloat = fi * 2.39996 + r2 * 0.55 + stage * 0.34 * (r3 - 0.5)
            let xiStart: CGFloat = sgn * t * (0.92 + 0.54 * r3) * tempo + r1 * 6.28318
            let arcLen: CGFloat = arcSpan * (0.74 + 0.42 * r2)

            var samples: [HopfSample] = []
            samples.reserveCapacity(segs + 1)
            var peakIdx: Int = 0
            var peakW: CGFloat = -2.0

            for k in 0...segs {
                let u: CGFloat = CGFloat(k) / CGFloat(segs)
                let eta: CGFloat = etaBase + 0.14 * sin(u * CGFloat.pi + t * 0.48 + r2 * 6.28318)
                let xi1: CGFloat = xiStart + u * arcLen
                let ce: CGFloat = cos(eta); let se: CGFloat = sin(eta)

                let x1: CGFloat = ce * cos(xi1)
                let y1: CGFloat = ce * sin(xi1)
                let x2: CGFloat = se * cos(xi1 + xi2)
                let y2: CGFloat = se * sin(xi1 + xi2)

                // Double 4D rotation plus cross-plane shear breaks flat torus symmetry.
                let rx1: CGFloat = x1 * ca - x2 * sa
                let rx2: CGFloat = x1 * sa + x2 * ca
                let ry1: CGFloat = y1 * cb - y2 * sb
                let ry2: CGFloat = y1 * sb + y2 * cb
                let ux2: CGFloat = rx2 * cc - ry2 * sc
                let uy2: CGFloat = rx2 * sc + ry2 * cc

                let d4: CGFloat = max(0.46, 1.32 - polePull * uy2)
                let p3 = Vec3(x: rx1 / d4, y: ry1 / d4, z: ux2 / d4)
                let v3 = rot.apply(p3)
                let proj = project3(v3, scale, 3.1, b)
                samples.append(HopfSample(proj: proj, v3: v3, w4: uy2))

                if uy2 > peakW {
                    peakW = uy2
                    peakIdx = k
                }
            }

            for k in 0..<segs {
                let sA = samples[k]
                let sB = samples[k + 1]
                let mid3 = Vec3(
                    x: (sA.v3.x + sB.v3.x) * 0.5,
                    y: (sA.v3.y + sB.v3.y) * 0.5,
                    z: (sA.v3.z + sB.v3.z) * 0.5
                )
                let zMid: CGFloat = mid3.z
                let wMid: CGFloat = (sA.w4 + sB.w4) * 0.5
                let persp: CGFloat = (sA.proj.persp + sB.proj.persp) * 0.5
                let lit: CGFloat = clamp(0.5 + 0.5 * dot3(norm3(mid3), light) + 0.22 * wMid, 0.0, 1.0)
                let env: CGFloat = sin(CGFloat(k + 1) / CGFloat(segs + 1) * CGFloat.pi)
                let wBase: CGFloat = (0.85 + 1.45 * env) * (0.68 + 0.42 * persp) * (0.84 + 0.24 * pwr)

                if zMid > 0.10 {
                    // Concentric glow, dark occlusion core, and white crest stay sharp on any surface.
                    let wGlow: CGFloat = max(1.35, wBase * 1.32)
                    let wOcc: CGFloat = max(0.75, wBase * 0.70)
                    safeBlade(b, sA.proj.pt, sB.proj.pt, wGlow, lit > 0.46 ? 3 : 2)
                    safeBlade(b, sA.proj.pt, sB.proj.pt, wOcc, 4)
                    if zMid > 0.16 && lit > 0.50 {
                        let wSpec: CGFloat = max(0.35, wBase * 0.38)
                        safeBlade(b, sA.proj.pt, sB.proj.pt, wSpec, 5)
                    }
                } else {
                    if (k & 1) == 0 {
                        safeBlade(b, sA.proj.pt, sB.proj.pt, wBase * 1.15, 0)
                    }
                    safeBlade(b, sA.proj.pt, sB.proj.pt, wBase * 0.78, lit > 0.54 ? 1 : 2)
                }
            }

            let tip = samples[segs]
            let tipR: CGFloat = 0.75 + 0.85 * pwr + 0.22 * tip.proj.persp
            if tip.proj.z > 0.12 {
                b.dot(tip.proj.pt, markSize(tipR * 1.35), 4)
            }
            b.dot(tip.proj.pt, markSize(tipR), tip.proj.z > 0.12 ? 5 : 3)

            if i < rayLimit {
                let pk: CGPoint = samples[peakIdx].proj.pt
                let prevPt: CGPoint = samples[max(0, peakIdx - 1)].proj.pt
                let nextPt: CGPoint = samples[min(segs, peakIdx + 1)].proj.pt
                let rx: CGFloat = pk.x - origin.x
                let ry: CGFloat = pk.y - origin.y
                let rLen: CGFloat = max(0.001, sqrt(rx * rx + ry * ry))
                let tx: CGFloat = nextPt.x - prevPt.x
                let ty: CGFloat = nextPt.y - prevPt.y
                let tLen: CGFloat = max(0.001, sqrt(tx * tx + ty * ty))
                let bx: CGFloat = rx / rLen * 0.72 + tx / tLen * 0.28
                let by: CGFloat = ry / rLen * 0.72 + ty / tLen * 0.28
                let bLen: CGFloat = max(0.001, sqrt(bx * bx + by * by))

                let rayLen: CGFloat = b.size * (0.24 + 0.48 * pwr + 0.15 * act) * (0.76 + 0.44 * r3)
                let endPt = CGPoint(x: pk.x + bx / bLen * rayLen, y: pk.y + by / bLen * rayLen)
                let rayBend: CGFloat = sgn * rayLen * (0.13 + 0.11 * r1)
                safeBlade(b, pk, endPt, 0.45 + 0.75 * pwr, peakW > 0.15 ? 3 : 1, rayBend)
                b.dot(endPt, markSize(0.50 + 0.75 * pwr), peakW > 0.15 ? 5 : 3)
            }
        }

        // Living braided nucleus anchors the moving center of mass.
        let heart: CGPoint = b.point(driftX * 2.5, driftY * 2.5)
        b.dot(heart, markSize(1.85 + 0.95 * pwr), 1)
        b.dot(heart, markSize(0.95 + 0.40 * pwr), 4)
        let hAng: CGFloat = sgn * t * 1.9 * tempo
        let hR: CGFloat = b.size * (0.06 + 0.04 * act)
        b.dot(b.point(cos(hAng) * hR, sin(hAng) * hR), markSize(0.75 + 0.45 * act), 5)
        let hAng2: CGFloat = -hAng * 1.37 + 1.9
        b.dot(b.point(cos(hAng2) * hR * 1.45, sin(hAng2) * hR * 1.45), markSize(0.55 + 0.35 * pwr), 5)
    }

    // Tidal Prism Wake: 3D breathing chiral tensegrity shards with specular refraction lances.
    static func neonB(_ b: Brush) {
        let t: CGFloat = b.time
        let stage: CGFloat = t / 8.0
        let sgn: CGFloat = b.spin < 0.0 ? -1.0 : 1.0
        let pwr: CGFloat = clamp(b.power, 0.0, 1.0)
        let act: CGFloat = clamp(b.intensity, 0.0, 1.0)
        let tempo: CGFloat = modeTempo(b.mode)

        let driftX: CGFloat = sin(b.center.x * 0.0029 - b.center.y * 0.0023)
        let driftY: CGFloat = cos(b.center.y * 0.0033 + b.center.x * 0.0018)

        let rot = Rot3(
            rx: 0.52 + sin(t * 0.43 + stage * 0.67) * 0.48 + driftY * 0.32,
            ry: sgn * t * 0.68 * tempo + cos(stage * 0.89) * 0.42 + driftX * 0.36,
            rz: -sgn * t * 0.25 * tempo + sin(t * 0.19) * 0.38
        )

        let lPhi: CGFloat = -sgn * t * 0.62 + stage * 0.77
        let lElev: CGFloat = sin(t * 0.37 + 0.6) * 0.64
        let light = norm3(Vec3(x: cos(lPhi) * cos(lElev), y: sin(lElev), z: sin(lPhi) * cos(lElev)))

        // Rotating 3D tidal shear elongates the prism field into a shifting oval wake.
        let tAng: CGFloat = sgn * t * 0.19 + stage * 0.55 + driftX * 0.5
        let tAxis = norm3(Vec3(x: cos(tAng), y: sin(tAng) * 0.72, z: sin(tAng * 0.7) * 0.65))
        let tStretch: CGFloat = 0.26 + 0.28 * pwr

        let unfold: CGFloat = 0.68 + 0.32 * clamp(b.phase * 1.5, 0.0, 1.0)
        let scale: CGFloat = b.size * (0.46 + 0.22 * pwr + 0.08 * act)

        let baseTet: [Vec3] = [
            Vec3(x: 0.577, y: 0.577, z: 0.577),
            Vec3(x: 0.577, y: -0.577, z: -0.577),
            Vec3(x: -0.577, y: 0.577, z: -0.577),
            Vec3(x: -0.577, y: -0.577, z: 0.577)
        ]

        var inner3: [Vec3] = []
        var innerP: [Proj] = []
        inner3.reserveCapacity(4)
        innerP.reserveCapacity(4)

        for i in 0..<4 {
            let fi: CGFloat = CGFloat(i)
            let seed: CGFloat = b.random(353 + i * 23)
            let rad: CGFloat = (0.28 + 0.14 * pwr + 0.08 * sin(t * (1.05 + 0.33 * fi) + seed * 6.28318)) * unfold
            let v0 = baseTet[i]
            let vr = rot.apply(Vec3(x: v0.x * rad, y: v0.y * rad, z: v0.z * rad))
            let ptT: CGFloat = dot3(vr, tAxis) * tStretch
            let v3 = Vec3(x: vr.x + tAxis.x * ptT, y: vr.y + tAxis.y * ptT, z: vr.z + tAxis.z * ptT)
            inner3.append(v3)
            innerP.append(project3(v3, scale, 3.0, b))
        }

        let tetPairs: [(Int, Int)] = [(0, 1), (0, 2), (0, 3), (1, 2), (1, 3), (2, 3)]
        for pair in tetPairs {
            let a3 = inner3[pair.0]; let b3 = inner3[pair.1]
            let aP = innerP[pair.0]; let bP = innerP[pair.1]
            let mid3 = Vec3(x: (a3.x + b3.x) * 0.5, y: (a3.y + b3.y) * 0.5, z: (a3.z + b3.z) * 0.5)
            let spec: CGFloat = abs(dot3(norm3(mid3), light))
            let glint: CGFloat = spec * spec * spec
            let w: CGFloat = 0.95 + 0.65 * (aP.persp + bP.persp) * 0.35

            if mid3.z > 0.0 {
                safeBlade(b, aP.pt, bP.pt, max(1.25, w * 1.28), 3)
                safeBlade(b, aP.pt, bP.pt, max(0.68, w * 0.66), 4)
                if glint > 0.24 {
                    safeBlade(b, aP.pt, bP.pt, max(0.35, w * 0.36), 5)
                }
            } else {
                safeBlade(b, aP.pt, bP.pt, w * 1.12, 0)
                safeBlade(b, aP.pt, bP.pt, w * 0.72, 2)
            }
        }

        for i in 0..<4 {
            let p = innerP[i]
            let r: CGFloat = 0.85 + 0.65 * pwr + 0.20 * p.persp
            b.dot(p.pt, markSize(r), p.z > 0.0 ? 5 : 3)
        }

        let crownCount: Int = b.simple ? 5 : 7
        var shards: [PrismShard] = []
        shards.reserveCapacity(crownCount)

        for i in 0..<crownCount {
            let fi: CGFloat = CGFloat(i)
            let fn: CGFloat = CGFloat(crownCount)
            let r1: CGFloat = b.random(401 + i * 19)
            let r2: CGFloat = b.random(509 + i * 31)

            // Asymmetric 3D Fibonacci shell avoids flat ring symmetry.
            let y0: CGFloat = 1.0 - 2.0 * (fi + 0.5) / fn
            let ringR: CGFloat = sqrt(max(0.0, 1.0 - y0 * y0))
            let phi: CGFloat = fi * 2.399963 + r1 * 0.45
            let rad: CGFloat = (0.64 + 0.28 * pwr + 0.14 * sin(t * (0.82 + 0.41 * r1) + r2 * 6.28318)) * unfold
            let v0 = Vec3(x: cos(phi) * ringR * rad, y: y0 * rad, z: sin(phi) * ringR * rad)

            let vr = rot.apply(v0)
            let ptT: CGFloat = dot3(vr, tAxis) * tStretch
            let c3 = Vec3(x: vr.x + tAxis.x * ptT, y: vr.y + tAxis.y * ptT, z: vr.z + tAxis.z * ptT)
            let cProj = project3(c3, scale, 3.0, b)

            let cDir = norm3(c3)
            let upRef = abs(cDir.y) > 0.85 ? Vec3(x: 1.0, y: 0.0, z: 0.0) : Vec3(x: 0.0, y: 1.0, z: 0.0)
            let t1 = norm3(cross3(cDir, upRef))
            let t2 = norm3(cross3(cDir, t1))
            let twist: CGFloat = sgn * t * 0.45 * tempo + fi * 1.25 + r2 * 2.1
            let ct: CGFloat = cos(twist); let st: CGFloat = sin(twist)
            let axis = norm3(Vec3(
                x: t1.x * ct + t2.x * st,
                y: t1.y * ct + t2.y * st,
                z: t1.z * ct + t2.z * st
            ))
            let faceNorm = norm3(cross3(axis, cDir))

            let halfL: CGFloat = (0.22 + 0.11 * r1 + 0.09 * pwr) * unfold
            let a3 = Vec3(x: c3.x - axis.x * halfL, y: c3.y - axis.y * halfL, z: c3.z - axis.z * halfL)
            let b3 = Vec3(x: c3.x + axis.x * halfL, y: c3.y + axis.y * halfL, z: c3.z + axis.z * halfL)
            let pA = project3(a3, scale, 3.0, b).pt
            let pB = project3(b3, scale, 3.0, b).pt

            let spec: CGFloat = abs(dot3(faceNorm, light))
            let glint: CGFloat = spec * spec * spec
            shards.append(PrismShard(c3: c3, proj: cProj, tipA: pA, tipB: pB, spec: spec, glint: glint, seed: r2))
        }

        // Tensegrity tethers and skip-2 chiral braces link core and floating crown.
        for i in 0..<crownCount {
            let sA = shards[i]
            let sB = shards[(i + 2) % crownCount]
            let anchor = innerP[i & 3]
            let tetherBend: CGFloat = sgn * (sA.seed - 0.5) * b.size * 0.07
            safeBlade(b, anchor.pt, sA.proj.pt, 0.48 + 0.36 * pwr, (i & 1) == 0 ? 1 : 2, tetherBend)

            let zLink: CGFloat = (sA.proj.z + sB.proj.z) * 0.5
            if zLink > 0.08 {
                safeBlade(b, sA.proj.pt, sB.proj.pt, 1.05, 3)
                safeBlade(b, sA.proj.pt, sB.proj.pt, 0.52, 4)
            } else {
                safeBlade(b, sA.proj.pt, sB.proj.pt, 0.72, (i & 1) == 0 ? 0 : 2)
            }
        }

        // Faceted 3D prism shards and outward collimated refraction lances.
        let sparkCount: Int = b.simple ? 1 : 2
        for i in 0..<crownCount {
            let sh = shards[i]
            let dx: CGFloat = sh.tipB.x - sh.tipA.x
            let dy: CGFloat = sh.tipB.y - sh.tipA.y
            let segLen: CGFloat = max(0.001, sqrt(dx * dx + dy * dy))
            let nx: CGFloat = -dy / segLen
            let ny: CGFloat = dx / segLen
            let wShard: CGFloat = 1.15 + 0.75 * sh.proj.persp + 0.55 * sh.glint

            if sh.proj.z > -0.05 {
                let litA = CGPoint(x: sh.tipA.x + nx * 1.15, y: sh.tipA.y + ny * 1.15)
                let litB = CGPoint(x: sh.tipB.x + nx * 1.15, y: sh.tipB.y + ny * 1.15)
                let occA = CGPoint(x: sh.tipA.x - nx * 0.55, y: sh.tipA.y - ny * 0.55)
                let occB = CGPoint(x: sh.tipB.x - nx * 0.55, y: sh.tipB.y - ny * 0.55)
                safeBlade(b, litA, litB, wShard * 1.12, sh.spec > 0.48 ? 3 : 2)
                safeBlade(b, occA, occB, wShard * 0.84, 4)
                if sh.glint > 0.20 {
                    let spA = CGPoint(x: sh.tipA.x + nx * 0.25, y: sh.tipA.y + ny * 0.25)
                    let spB = CGPoint(x: sh.tipB.x + nx * 0.25, y: sh.tipB.y + ny * 0.25)
                    safeBlade(b, spA, spB, wShard * 0.42, 5)
                }
            } else {
                safeBlade(b, sh.tipA, sh.tipB, wShard * 1.10, 0)
                safeBlade(b, sh.tipA, sh.tipB, wShard * 0.72, sh.spec > 0.52 ? 1 : 2)
            }

            let cDir = norm3(sh.c3)
            let rayDir = norm3(Vec3(
                x: cDir.x + light.x * 0.32,
                y: cDir.y + light.y * 0.32,
                z: cDir.z + light.z * 0.32
            ))
            let rayDist: CGFloat = 0.42 + 0.68 * pwr + 0.22 * act
            let tip3 = Vec3(
                x: sh.c3.x + rayDir.x * rayDist,
                y: sh.c3.y + rayDir.y * rayDist,
                z: sh.c3.z + rayDir.z * rayDist
            )
            let rayTip: CGPoint = project3(tip3, scale, 3.0, b).pt
            let beamW: CGFloat = 0.48 + 0.92 * pwr * (0.58 + 0.42 * sh.spec)
            safeBlade(b, sh.proj.pt, rayTip, beamW, sh.spec > 0.46 ? 3 : 1)

            if sh.glint > 0.22 || (pwr > 0.52 && (i & 1) == 0) {
                let midTip = CGPoint(
                    x: sh.proj.pt.x + (rayTip.x - sh.proj.pt.x) * 0.72,
                    y: sh.proj.pt.y + (rayTip.y - sh.proj.pt.y) * 0.72
                )
                safeBlade(b, sh.proj.pt, midTip, 0.36 + 0.40 * sh.glint, 5)
            }

            for s in 0..<sparkCount {
                let u: CGFloat = fract(t * (0.68 + 0.38 * sh.seed) + CGFloat(s) * 0.5 + sh.seed)
                let reach: CGFloat = 0.16 + 1.04 * u
                let sp = CGPoint(
                    x: sh.proj.pt.x + (rayTip.x - sh.proj.pt.x) * reach,
                    y: sh.proj.pt.y + (rayTip.y - sh.proj.pt.y) * reach
                )
                let r: CGFloat = (0.45 + 1.20 * sin(u * CGFloat.pi)) * (0.70 + 0.40 * pwr)
                let band: Int = s == 0 ? (sh.spec > 0.45 ? 5 : 3) : (sh.proj.z > 0.0 ? 1 : 0)
                b.dot(sp, markSize(r), band)
            }
        }

        // Compact central focus anchors the shifting prism weight to the trail.
        let heart: CGPoint = b.point(driftX * 3.0, driftY * 3.0)
        b.dot(heart, markSize(2.05 + 0.80 * pwr), 1)
        b.dot(heart, markSize(1.05 + 0.35 * pwr), 4)
        b.dot(heart, markSize(0.58 + 0.28 * act), 5)
    }
}
