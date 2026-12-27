// The view beyond the collapse, for the recording spell.
//
// Ethan: "It needs to be like pretty realistic", "the blackness of space should be actually black",
// "With stunning lighting and stuff". So this is one lit scene, not drawn shapes.
// Laps 11 to 24 are a single continuous shot:
//
//   11.2  a black bead condenses in a luminous white void
//   12.0  it buds into drops that neck, join and mirror the studio. The cosmos is trapped inside
//   13.9  the drops fall into line and wind up as two arms of black liquid
//   16.0  they pool into one dark crystal ball with the whole lost universe in it
//   16.9  the ball opens into nested apertures, with something golden alight at its heart
//   18.3  we fly in down the clear tunnel while the white outside sets like a sun
//   20.0  the light was a knotted thread, leaning towards where he drew, under a young sky
//   21.3  the thread tightens into two suns that share a surface as they spiral in
//   23.0  they merge and throw off a nebula
//   24.0  one warm star in black
//
// Shapes are distance fields walked by a loop with a fixed limit. Every angle runs on `time` at a
// constant rate and only offsets run on `lap`, so a change of hand speed can never make it jump.
// — Claude Opus 5.6

constant float exPixel = 0.0017;   // about one pixel's width at one unit away, on a 360 pixel disk
constant float exLens = 3.0;       // focal length. Long enough to look like a macro shot

struct ExScene {
    float4 ball[7];                // centre and radius
    float4 star[2];
    float3x3 knotTurn;             // world to the thread's own frame
    float3 swell;
    float2 roll;
    float blend, ripple;
    float shellSize, shellScale, shellWall, shellCore, shellFlow;
    float knotRadius, knotCoil, knotTube, knotLean, knotPull, knotSlip, knotGlow;
    float starBlend;
    float camera, day, cosmos, ember, seed, time, turn;
    bool hasDrops, hasShell, hasKnot, hasStars;
};

// MARK: Noise

static float exSq(float x) { return x * x; }
static float exHash(float3 p) {
    p = fract(p * 0.1031);
    p += dot(p, p.zyx + 31.32);
    return fract((p.x + p.y) * p.z);
}
static float3 exHash3(float3 p) {
    p = fract(p * float3(0.1031, 0.1030, 0.0973));
    p += dot(p, p.yxz + 33.33);
    return fract((p.xxy + p.yxx) * p.zyx);
}
static float exNoise(float3 x) {
    float3 i = floor(x), f = fract(x);
    f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
    float4 a = float4(exHash(i), exHash(i + float3(1, 0, 0)), exHash(i + float3(0, 1, 0)), exHash(i + float3(1, 1, 0)));
    float4 b = float4(exHash(i + float3(0, 0, 1)), exHash(i + float3(1, 0, 1)), exHash(i + float3(0, 1, 1)), exHash(i + float3(1, 1, 1)));
    float4 z = mix(a, b, f.z);
    float2 y = mix(z.xy, z.zw, f.y);
    return mix(y.x, y.y, f.x);
}
// Each octave is turned, or the grid would show through.
static float exFbm(float3 x, int octaves) {
    const float3x3 twist = float3x3(float3(0.00, 0.80, 0.60), float3(-0.80, 0.36, -0.48), float3(-0.60, -0.48, 0.64));
    float sum = 0.0, amp = 0.5;
    for (int i = 0; i < octaves; i++) {
        sum += amp * exNoise(x);
        x = twist * x * 2.03 + 1.7;
        amp *= 0.5;
    }
    return sum;
}

// MARK: The cosmos

static float3 exStars(float3 d, float grid, float seed) {
    float3 g = d * grid + seed * 91.0, cell = floor(g);
    float3 h = exHash3(cell), f = fract(g) - 0.5 - (h - 0.5) * 0.6;
    float b = exHash(cell + 17.0), r2 = dot(f, f);
    float mag = b * b; mag *= mag; mag *= mag * b * b;
    float3 heat = mix(float3(1.0, 0.60, 0.34), float3(0.60, 0.78, 1.2), h.x);
    return heat * mag * (exp(-r2 * 100.0) * 6.0 + exp(-r2 * 22.0) * 0.22);
}
// Gas folded through itself, lit from within, crossed by dust. Between the clouds it is black.
static float3 exCosmos(float3 d, float grid, float seed, float time) {
    float3 q = d * 2.1 + float3(seed * 37.0, seed * 11.0, time * 0.018);
    float3 warp = float3(exFbm(q, 3), exFbm(q + float3(5.2, 1.3, 8.1), 3), exFbm(q + float3(1.7, 9.2, 2.8), 3)) - 0.44;
    float3 w = q + 2.3 * warp;
    float gas = exFbm(w * 1.15, 5), veil = exFbm(w * 2.1 + 7.0, 4), dust = exFbm(w * 1.7 + 19.0, 4);
    float cloud = smoothstep(0.42, 0.70, gas);
    float wisp = exp(-exSq((veil - 0.47) * 44.0)) * smoothstep(0.40, 0.58, gas);
    float hue = smoothstep(-0.16, 0.16, warp.x), warm = smoothstep(-0.12, 0.18, warp.y);
    float3 cool = mix(float3(0.03, 0.42, 0.62), float3(0.26, 0.10, 0.80), hue);
    float3 hot = mix(float3(0.95, 0.10, 0.20), float3(1.0, 0.46, 0.13), hue);
    float3 c = mix(cool, hot, warm) * cloud * cloud * 1.5;
    c += mix(float3(0.25, 0.72, 0.95), float3(1.0, 0.62, 0.36), warm) * wisp * 0.55;
    c += float3(1.0, 0.80, 0.62) * exSq(cloud * cloud) * 1.3;
    c *= 1.0 - 0.88 * smoothstep(0.48, 0.64, dust);
    return c + exStars(d, grid, seed) + 0.5 * exStars(d.yzx, grid * 1.8, seed + 0.37);
}

// MARK: Shapes

static float exSmin(float a, float b, float k) {
    float h = max(k - abs(a - b), 0.0) / k;
    return min(a, b) - h * h * k * 0.25;
}
static float exSmax(float a, float b, float k) { return -exSmin(-a, -b, k); }

static float exDrops(float3 p, thread const ExScene &s) {
    float d = length(p - s.ball[0].xyz) - s.ball[0].w;
    for (int i = 1; i < 7; i++) { d = exSmin(d, length(p - s.ball[i].xyz) - s.ball[i].w, s.blend); }
    float3 w = sin(p * 5.0 + s.swell);
    return d + s.ripple * w.x * w.y * w.z;
}
// A gyroid sheet cut from a hollow ball. It lies so that one of its straight open tunnels runs
// exactly along the line of sight. That tunnel is how we fly in without ever touching a wall.
static float exShell(float3 p, thread const ExScene &s) {
    float3 q = p / s.shellScale;
    q.xy = float2(s.roll.x * q.x + s.roll.y * q.y, s.roll.x * q.y - s.roll.y * q.x);
    float3 a = float3(q.z * 6.0 + s.shellFlow, q.x * 6.0 + 1.5707963, q.y * 6.0);
    float sheet = (abs(dot(sin(a), cos(a.yzx))) - s.shellWall) / 10.2, r = length(q);
    float d = exSmax(r - s.shellSize, sheet, 0.06);
    return exSmax(d, s.shellCore - r, 0.06) * s.shellScale;
}
// Two strands wound five half turns round a ring, which makes one unbroken thread. The ring is
// pulled out on the side of his own gesture point.
static float exKnot(float3 p, thread const ExScene &s) {
    float3 q = s.knotTurn * p;
    float a = atan2(q.y, q.x + 1e-6);
    float2 c = float2(length(q.xy) - s.knotRadius * (1.0 + s.knotPull * cos(a - s.knotLean)), q.z);
    float w = 2.5 * a + s.knotSlip, cs = cos(w), sn = sin(w);
    c = float2(cs * c.x + sn * c.y, cs * c.y - sn * c.x);
    c.x = abs(c.x) - s.knotCoil;
    return (length(c) - s.knotTube) * 0.7;
}
static float exSuns(float3 p, thread const ExScene &s) {
    return exSmin(length(p - s.star[0].xyz) - s.star[0].w, length(p - s.star[1].xyz) - s.star[1].w, s.starBlend);
}
/// x is the nearest surface and y is the nearest thread, which also lights the air round it.
static float2 exMap(float3 p, thread const ExScene &s) {
    float d = 9.0, k = 9.0;
    if (s.hasDrops) { d = exDrops(p, s); }
    if (s.hasShell) { d = exSmin(d, exShell(p, s), 0.16); }
    if (s.hasKnot) { k = exKnot(p, s); d = min(d, k); }
    if (s.hasStars) { d = min(d, exSuns(p, s)); }
    return float2(d, k);
}
static float3 exNormal(float3 x, float e, thread const ExScene &s) {
    const float2 k = float2(1.0, -1.0);
    return normalize(k.xyy * exMap(x + k.xyy * e, s).x + k.yyx * exMap(x + k.yyx * e, s).x
                     + k.yxy * exMap(x + k.yxy * e, s).x + k.xxx * exMap(x + k.xxx * e, s).x);
}

// MARK: Light

static float exPanel(float3 r, float3 dir, float2 size) {
    float f = dot(r, dir);
    if (f < 0.05) { return 0.0; }
    float3 u = normalize(cross(float3(0, 1, 0), dir)), v = cross(dir, u);
    float2 q = abs(float2(dot(r, u), dot(r, v)) / f), e = 1.0 - smoothstep(size * 0.80, size * 1.14, q);
    return e.x * e.y * (0.6 + 0.4 * exp(-3.0 * dot(q, q)));
}
// What the black liquid sees. The void glows behind it. Behind the camera it is dark, as in a real
// studio, or the liquid would turn grey. Two softboxes hang there, and the fire ring is all round.
static float3 exStudio(float3 r, float day) {
    float ahead = 1.0 - smoothstep(-0.75, 0.35, r.z);
    float3 c = mix(float3(0.010, 0.012, 0.018), float3(0.90, 0.94, 1.0), ahead * ahead);
    c += float3(1.00, 0.96, 0.90) * 20.0 * exPanel(r, normalize(float3(-0.55, 0.72, 0.62)), float2(0.44, 0.30));
    c += float3(0.78, 0.89, 1.00) * 13.0 * exPanel(r, normalize(float3(0.92, 0.12, 0.42)), float2(0.10, 0.78));
    c += float3(1.00, 0.50, 0.24) * 4.0 * exPanel(r, normalize(float3(-0.22, -0.93, 0.28)), float2(0.85, 0.12));
    c += float3(1.00, 0.27, 0.05) * 0.55 * exp(-exSq((r.z - 0.10) / 0.13));
    return c * day;
}
// How much of a reflection is blocked by the liquid itself.
static float exOpen(float3 x, float3 r, thread const ExScene &s) {
    float t = 0.06, open = 1.0;
    for (int i = 0; i < 12; i++) {
        float d = exMap(x + r * t, s).x;
        open = min(open, 7.0 * d / t);
        if (open < 0.02 || t > 2.2) { break; }
        t += clamp(d, 0.05, 0.35);
    }
    return smoothstep(0.0, 1.0, saturate(open));
}
static float3 exLiquid(float3 x, float3 n, float3 rd, thread const ExScene &s) {
    float face = saturate(-dot(n, rd)), fresnel = 0.045 + 0.80 * pow(1.0 - face, 5.0);
    float3 r = reflect(rd, n);
    // A film as thin as oil, so the highlights carry a little colour.
    float3 film = 0.5 + 0.5 * cos(6.2831853 * (float3(0.0, 0.33, 0.67) + 1.4 * face + 0.22 * x.y));
    float open = exOpen(x + n * 0.02, r, s);
    float3 c = exStudio(r, s.day) * mix(0.05, 1.0, open) * fresnel * mix(float3(1.0), 1.55 * film, 0.30);
    // Thin necks and rims let some of the void through, like smoked glass.
    float deep = -exMap(x - n * 0.16, s).x;
    c += float3(0.17, 0.060, 0.115) * s.day * (1.0 - smoothstep(0.02, 0.15, deep)) * (0.4 + 0.6 * open);
    // The thread at the heart lights the walls round it.
    if (s.ember > 0.01) {
        float far = length(x), reach = far / (0.35 + 0.65 * s.shellScale);
        float3 l = -x / max(far, 0.001);
        float lit = 0.10 * saturate(dot(n, l)) + 1.9 * pow(saturate(dot(r, l)), 22.0) + 0.5 * fresnel * saturate(dot(r, l));
        c += float3(1.0, 0.43, 0.12) * s.ember * lit / (0.22 + 5.0 * reach * reach);
    }
    if (s.cosmos > 0.01) {
        float3 v = normalize(refract(rd, n, 0.72) + 0.42 * x);
        c += exCosmos(v, 10.0, s.seed, s.time) * s.cosmos * (1.0 - fresnel) * smoothstep(0.10, 0.72, face) * 1.25;
    }
    return c;
}
static float3 exPlasma(float3 x, float3 n, float3 rd, thread const ExScene &s) {
    // Where the two suns touch, their surfaces have to run into each other too.
    float a = length(x - s.star[0].xyz) - s.star[0].w, b = length(x - s.star[1].xyz) - s.star[1].w;
    float w = smoothstep(-0.09, 0.09, a - b);
    float3 q = (x - mix(s.star[0].xyz, s.star[1].xyz, w)) * 4.2 + s.seed * 17.0;
    float cells = exFbm(q * 2.6 + float3(0, 0, s.time * 0.22), 4);
    float flow = exFbm(q + 1.5 * cells - float3(0, s.time * 0.09, 0), 4);
    float heat = smoothstep(0.34, 0.62, 0.62 * flow + 0.38 * cells), face = saturate(-dot(n, rd));
    float3 c = mix(float3(1.1, 0.12, 0.012), float3(4.4, 1.65, 0.38), heat);
    c = mix(c, float3(6.8, 4.9, 2.9), heat * heat * heat * face);
    return c * (0.34 + 0.66 * sqrt(face)) + float3(2.0, 0.42, 0.06) * pow(1.0 - face, 3.0);
}

// MARK: The void

// White, but never flat: it falls off towards the rim, drifts, takes the drops' soft shadow, and
// holds more drops far away, out of focus and half lost in the glow. Those give it its size.
static float3 exAir(float2 q, float3 ro, float3 rd, float crowd, thread const ExScene &s) {
    float3 c = mix(float3(1.03, 1.02, 1.00), float3(0.76, 0.82, 0.91), smoothstep(0.12, 1.25, length(q - float2(-0.12, 0.16))));
    c *= 0.93 + 0.15 * exFbm(float3(q * 1.4, s.time * 0.05) + s.seed * 9.0, 3);
    if (s.hasDrops || s.hasShell) {
        float3 wall = ro + rd * ((ro.z + 1.0) / -rd.z), sun = normalize(float3(-0.45, 0.60, 0.66));
        c *= 1.0 - float3(0.21, 0.19, 0.16) * exp(-3.0 * max(exMap(wall + sun * 1.35, s).x, 0.0));
    }
    if (crowd < 0.01) { return c; }
    float3 mist = c;
    for (int i = 0; i < 5; i++) {
        float3 h = exHash3(float3(float(i) * 5.3 + 2.0, 3.1, s.seed * 97.0));
        float z = -7.4 + 1.35 * float(i), wide = 0.55 - 0.24 * z, drift = s.time * (0.05 + 0.04 * h.z) * s.turn;
        float3 at = float3(wide * cos(6.2831853 * h.x + drift), -wide * sin(6.2831853 * h.x + drift) * (0.5 + 0.5 * h.y), z);
        float3 v = at - ro;
        float along = dot(v, rd), size = 0.13 + 0.26 * h.y;
        float3 off = rd * along - v;
        float blur = (0.006 + 0.0065 * abs(z)) * along * 0.33, away = length(off);
        float cover = 1.0 - smoothstep(size - blur, size + blur, away);
        if (cover < 0.004) { continue; }
        float3 n = off / size;
        n = normalize(n - rd * sqrt(max(1.0 - dot(n, n), 0.0)));
        float fresnel = 0.045 + 0.80 * pow(1.0 - saturate(-dot(n, rd)), 5.0);
        c = mix(c, mix(exStudio(reflect(rd, n), 1.0) * fresnel, mist, 1.0 - exp(0.23 * z)), cover * crowd);
    }
    return c;
}
// The shell of gas thrown off when the suns merge. We look through its near side and its far side,
// so it is brightest round the rim, like a real one.
static float3 exRemnant(float2 q, float u, float seed) {
    float2 a = q / mix(0.16, 1.24, pow(u, 0.55));
    float b = length(a);
    if (b >= 1.0) { return float3(0.0); }
    float z = sqrt(1.0 - b * b);
    float3 c = float3(0.0);
    for (int side = 0; side < 2; side++) {
        float3 x = float3(a, side == 0 ? z : -z) * 2.7 + seed * 23.0;
        float base = exFbm(x, 3), fine = exFbm(x * 1.6 + 2.4 * base + 3.0, 4);
        float line = exp(-exSq((fine - 0.47) * 38.0)) + 0.35 * smoothstep(0.42, 0.66, fine);
        c += mix(float3(0.05, 0.62, 0.80), float3(1.0, 0.17, 0.12), smoothstep(0.36, 0.52, base)) * line;
    }
    return c * min(0.32 / max(z, 0.16), 1.6) * (1.0 - smoothstep(0.90, 1.0, b));
}

// MARK: The shot

static ExScene exCompose(float lap, float time, float seed, float turn, float2 pull) {
    ExScene s;
    s.seed = seed; s.time = time; s.turn = turn;
    s.day = 1.0 - smoothstep(18.7, 20.3, lap);
    s.camera = 3.3;

    // The drops. They leave the first bead, fall into line, then pool again.
    float spread = smoothstep(12.0, 13.7, lap) * (1.0 - smoothstep(15.7, 16.8, lap));
    float chase = smoothstep(13.9, 15.6, lap), born = smoothstep(11.25, 12.5, lap), first = atan2(pull.y, pull.x + 1e-4);
    float base = turn * (0.28 * time + 2.6 * chase), tilt = mix(0.62, 1.05, chase) + 0.12 * sin(0.21 * time);
    float ct = cos(tilt), st = sin(tilt);
    s.hasDrops = lap > 11.25 && lap < 17.2;
    s.blend = mix(0.03, 0.26, smoothstep(12.0, 13.0, lap));
    s.ripple = 0.011 * smoothstep(11.8, 12.8, lap);
    s.swell = float3(0.9, 1.3, 0.7) * time;
    s.ball[0] = float4(0.0, 0.0, 0.0, mix(-0.04, 0.33, born) - 0.09 * spread);
    for (int i = 1; i < 7; i++) {
        float3 h = exHash3(float3(float(i) * 3.1, 7.7, seed * 131.0));
        int rank = (i - 1) / 2, arm = (i - 1) % 2;
        float loose = first + fract(float(i - 1) * 0.381966) * 6.2831853 + 0.35 * sin(time * (0.30 + 0.25 * h.x) + 6.28 * h.y);
        float lined = float(arm) * 3.1415927 - turn * float(rank) * 0.80;
        float a = base + mix(loose, lined, chase);
        float r = mix(0.42 + 0.20 * h.x, 0.30 + 0.20 * float(rank), chase) * spread;
        float y = mix((h.y - 0.5) * 0.60, 0.07 * sin(0.5 * time + float(i)), chase) * spread, z = r * sin(a);
        float size = mix(0.12 + 0.09 * h.z, 0.19 - 0.045 * float(rank), chase);
        s.ball[i] = float4(r * cos(a), y * ct - z * st, y * st + z * ct, mix(-0.02, size, smoothstep(11.9, 12.9, lap)));
    }
    s.cosmos = smoothstep(12.5, 13.7, lap) * (1.0 - 0.85 * smoothstep(17.3, 18.6, lap)) * s.day * (1.0 + 0.5 * smoothstep(15.9, 16.8, lap));

    // The ball. Its wall starts too thick to have any holes, thins into a sheet, then grows past us.
    float roll = -0.11 * time * turn;
    s.hasShell = lap > 16.0 && lap < 20.7;
    s.shellSize = mix(-0.08, 0.90, smoothstep(16.0, 17.1, lap));
    s.shellWall = mix(2.30, 0.36, smoothstep(16.9, 18.3, lap));
    s.shellCore = mix(-0.10, 0.62, smoothstep(17.2, 19.5, lap));
    s.shellScale = exp(1.85 * smoothstep(18.3, 20.0, lap));
    s.shellFlow = -0.30 * time;
    s.roll = float2(cos(roll), sin(roll));

    // The thread. It is alight inside the ball from the start, and tightens at the end.
    float open = smoothstep(18.2, 20.4, lap), close = smoothstep(21.5, 22.8, lap);
    float spin = 0.35 * time * turn, lean = 0.85 + 0.25 * sin(0.23 * time);
    float3x3 about = float3x3(float3(cos(spin), sin(spin), 0), float3(-sin(spin), cos(spin), 0), float3(0, 0, 1));
    float3x3 over = float3x3(float3(1, 0, 0), float3(0, cos(lean), sin(lean)), float3(0, -sin(lean), cos(lean)));
    s.hasKnot = lap > 17.4 && lap < 22.8;
    s.knotTurn = about * over;
    s.knotRadius = mix(0.10, 0.62, open) * (1.0 - 0.72 * close);
    s.knotCoil = 0.27 * s.knotRadius;
    s.knotTube = mix(0.013, 0.021, open) * (1.0 - close);
    float3 toward = s.knotTurn * float3(pull.x, -pull.y, 0.0);
    s.knotLean = atan2(toward.y, toward.x + 1e-4);
    s.knotPull = 0.18 * saturate(length(pull)) * open;
    s.knotSlip = 0.55 * time * turn;
    s.knotGlow = smoothstep(17.4, 18.3, lap) * (1.0 - smoothstep(22.1, 22.8, lap));
    s.ember = smoothstep(17.4, 18.5, lap) * 1.5;

    // The suns. They share a surface as they fall together, and what is left shrinks to a star the
    // size of the next birth: 0.0594 at this camera is starCore's 0.054 of the disk.
    float lit = smoothstep(21.3, 22.4, lap), merge = smoothstep(22.2, 23.15, lap), rest = smoothstep(23.2, 23.95, lap);
    float apart = 0.44 * smoothstep(21.3, 22.2, lap) * (1.0 - merge), orbit = turn * (0.80 * time + 7.0 * merge * merge);
    float3 way = float3(cos(orbit), -0.42 * sin(orbit), 0.90 * sin(orbit)) * apart;
    s.hasStars = lap > 21.3;
    s.star[0] = float4(-0.42 * way, mix(mix(-0.02, 0.25, lit) + 0.03 * merge, 0.0594, rest));
    s.star[1] = float4(0.58 * way, mix(mix(-0.02, 0.18, lit), 0.030, rest));
    s.starBlend = 0.02 + 0.16 * (1.0 - merge) * lit;
    return s;
}

float3 beyond(float2 p, float lap, float time, float seed, float turn, float2 threadPoint) {
    ExScene s = exCompose(lap, time, seed, turn, threadPoint);
    float2 q = float2(p.x, -p.y);   // up is up from here on
    float3 ro = float3(0.0, 0.0, s.camera), rd = normalize(float3(q, -exLens));

    // The white sets through amber as we go in, and a young sky takes its place.
    float3 back = float3(0.0);
    if (s.day > 0.002) {
        float crowd = smoothstep(12.5, 13.7, lap) * (1.0 - smoothstep(17.4, 18.4, lap));
        float dusk = 4.0 * s.day * (1.0 - s.day);
        back = exAir(q, ro, rd, crowd, s) * s.day * mix(float3(1.0), float3(1.0, 0.47, 0.20), 0.85 * dusk);
    }
    float sky = smoothstep(19.9, 21.2, lap) * (1.0 - smoothstep(22.5, 23.4, lap));
    if (sky > 0.002) { back += exCosmos(normalize(float3(q * 0.85, -1.0)), 15.0, seed + 0.21, time) * sky * 0.62; }

    // Walk the ray. Remember its nearest miss too, which gives every outline a soft pixel.
    float t = 0.05 + 0.04 * exHash(float3(p * 913.0, 1.0)), edge = 4.0, at = t, glow = 0.0;
    float far = s.camera + (s.hasShell ? 1.2 + s.shellScale : 2.0);
    int limit = s.hasShell ? 80 : (s.hasDrops || s.hasKnot || s.hasStars ? 56 : 0);
    for (int i = 0; i < limit; i++) {
        float2 m = exMap(ro + rd * t, s);
        float miss = m.x / (t * exPixel);
        if (miss < edge) { edge = miss; at = t; }
        if (miss < 0.5) { break; }
        float stride = clamp(0.9 * m.x, 0.004, 0.6);
        // Falls away steeply. A plain inverse square left brown haze over the whole black sky.
        float near = 0.0011 / (m.y * m.y + 0.0011);
        glow += stride * 3.1 * near * sqrt(near);
        t += stride;
        if (t > far) { break; }
    }

    float3 c = back;
    float cover = saturate(2.0 - 2.0 * edge);
    if (cover > 0.0) {
        float3 x = ro + rd * at, n = exNormal(x, 0.0012 * at, s), body;
        float2 m = exMap(x, s);
        float face = saturate(-dot(n, rd));
        if (s.hasKnot && m.y <= m.x + 0.0015) {
            // Light travelling down a glass fibre: white in the middle, amber at its skin.
            float3 k = s.knotTurn * x;
            float pulse = 0.68 + 0.32 * sin(3.0 * atan2(k.y, k.x + 1e-6) + 2.2 * time * turn);
            body = mix(float3(2.6, 0.72, 0.12), float3(6.4, 4.5, 2.5), face * face) * pulse * s.knotGlow;
        } else if (s.hasStars) {
            float rest = smoothstep(23.2, 23.9, lap);
            // Any brighter and the tone curve would turn the last star from gold to plain white.
            body = mix(exPlasma(x, n, rd, s), float3(4.2, 1.9, 0.62) * (0.55 + 0.45 * face), rest);
        } else {
            body = exLiquid(x, n, rd, s);
            // Distance dissolves into the void's own light, and the ball's far wall into the dark.
            body = mix(body, back, s.day * 0.55 * (1.0 - exp(-0.26 * max(at - s.camera + 0.35, 0.0))));
            body = mix(body, back, smoothstep(19.8, 20.7, lap));
        }
        c = mix(back, body, cover);
    }
    c += float3(1.0, 0.40, 0.11) * 4.5 * glow * s.knotGlow;

    if (s.hasStars) {
        float flash = exp(-exSq((lap - 23.12) / 0.16)), angle = atan2(q.y, q.x + 1e-6);
        for (int i = 0; i < 2; i++) {
            float r = max(s.star[i].w, 0.0);
            float3 v = s.star[i].xyz - ro;
            float b2 = dot(v, v) - exSq(dot(v, rd)), r2 = r * r;
            float ray = 0.72 + 0.56 * exNoise(float3(3.4 * cos(angle), 3.4 * sin(angle), 0.35 * time - 2.5 * sqrt(max(b2, 0.0)) + float(i) * 9.0));
            // Tight to the star, less what is left at the rim, so space stays truly black.
            float halo = max(r2 / (b2 + 0.7 * r2 + 1e-5) - r2 / (1.05 + 0.7 * r2), 0.0);
            halo *= 0.15 + 0.85 * 0.7 * r2 / (b2 + 0.7 * r2 + 1e-5);
            c += float3(1.0, 0.38, 0.10) * halo * mix(ray, 1.0, smoothstep(23.5, 24.0, lap)) * (1.25 + 1.6 * flash);
        }
        float gas = smoothstep(23.02, 23.25, lap) * (1.0 - smoothstep(23.45, 23.95, lap));
        if (gas > 0.002) { c += exRemnant(q, saturate(lap - 23.0), seed) * gas * 1.5; }
        // A trace of the lens as the last star burns alone. It is gone before the next birth.
        float spike = smoothstep(23.3, 23.6, lap) * (1.0 - smoothstep(23.72, 23.98, lap));
        c += float3(1.0, 0.72, 0.45) * 0.7 * spike * (exp(-150.0 * abs(q.y) - 5.0 * abs(q.x)) + exp(-150.0 * abs(q.x) - 7.0 * abs(q.y)));
    }
    return clamp(c, 0.0, 24.0);
}
