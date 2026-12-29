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
    float gas = exFbm(w * 1.15, 5);
    // Both kinds of light below start above this. Clear sky needs no more noise.
    if (gas <= 0.40) { return exStars(d, grid, seed) + 0.5 * exStars(d.yzx, grid * 1.8, seed + 0.37); }
    float veil = exFbm(w * 2.1 + 7.0, 4), dust = exFbm(w * 1.7 + 19.0, 4);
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

// MARK: The wilds
//
// Ethan wants what comes after the white to be wilder, made by the program as it goes, with bodies
// that act on each other. So nothing here is a clip. A dark mass and its companion are on one real orbit. Each
// frame follows light backwards from the eye, and both masses bend it on the way. The rest comes
// out of where the two are at that moment:
//
//   the companion swells towards the hole, and spills over when it comes too close
//   the disc is cut off by the companion's tide, and wears two arms that keep pointing at it
//   its outer edge lies in the plane of the orbit while its middle keeps the hole's own tilt
//   the orbit shakes the space around it, twice for every time round
//
// A chapter is a set of numbers and never a picture, so one world turns into the next by changing
// its rules under the same bodies. In between, each chapter lets one law of nature loose, and that
// is always back to nothing before the chapter ends:
//
//   0 overflow   1 plunge   2 light in waves   3 jets   4 resonant rings
//   5 a prism of gravity    6 a nova           7 a way through to the world before
//
// Angles run on `time` at rates that never change, as above. One loop with a fixed limit, no
// textures and no memory of the last frame. — Claude Opus 5.6

struct WildLaw {
    float4 orbit;    // separation, eccentricity, tilt, node
    float4 hole;     // mass, tilt of its disc, node of its disc, size of its disc
    float4 mate;     // radius, mass, how much of a star it is, how much of a mirror
    float4 gas;      // heat, liveliness, opacity, how far its colours leave a hot body's
    float4 sky;      // hue, clouds, where in the sky, width of the view
};
struct WildScene {
    WildLaw law;
    float4 hole, mate, moon;                       // centre and radius
    float3 apart, plane, axis;                     // hole to mate, orbit's normal, hole's own normal
    float3 spout, reach, bow;                      // where the overflow starts, goes and sags
    float distance, phase, way, time, seed;
    float pull, star, gloss, stretch, stream, thick;
    float disc, discIn, discOut, arms;
    float wake, fringe, jet, rings, prism, nova, shell, mouth, drive;
    float4 relic;                                  // the sky of the world before
    float3 eye;
};

static WildLaw wildLaw(float id, float seed) {
    float3 a = exHash3(float3(id * 1.7 + 3.0, seed * 61.0, 5.0)), b = exHash3(float3(id * 2.3 + 11.0, seed * 47.0, 17.0));
    float3 c = exHash3(float3(id * 1.3 + 29.0, seed * 83.0, 31.0)), d = exHash3(float3(id * 3.1 + 7.0, seed * 29.0, 43.0));
    float3 e = exHash3(float3(id * 2.9 + 19.0, seed * 71.0, 59.0));
    // The companion is a star, a drop of the black liquid from outside, or a second hole.
    float star = 1.0 - smoothstep(0.50, 0.62, c.z), gloss = smoothstep(0.50, 0.62, c.z) * (1.0 - smoothstep(0.78, 0.88, c.z));
    float mass = mix(0.085, 0.045, max(star, gloss));
    WildLaw w;
    w.orbit = float4(mix(1.15, 1.60, a.x), 0.06 + 0.30 * a.y, mix(0.35, 1.32, a.z), 1.6 * (b.x - 0.5));
    w.hole = float4(mix(0.095, 0.165, b.y), mix(0.72, 1.40, b.z), 1.5 * (c.x - 0.5), mix(0.62, 1.02, c.y));
    w.mate = float4(mix(mass, mix(0.18, 0.29, d.x), max(star, gloss)), mass, star, gloss);
    w.gas = float4(mix(0.75, 1.35, d.y), d.z, mix(0.50, 0.92, e.x), 0.78 * e.y * e.y);
    w.sky = float4(e.z, a.y, 2.6 * (d.z - 0.5), mix(1.80, 2.30, b.x));
    return w;
}

static WildScene wildCompose(float lap, float time, float seed, float turn, float2 pull, float4 world, float4 past, float drive) {
    WildScene s;
    float z = saturate(world.z), era = saturate(past.x / 7.0);
    bool last = world.y < 0.0;
    WildLaw w = wildLaw(world.x, seed);
    float hand = last ? 0.0 : smoothstep(0.71, 1.0, z);
    if (hand > 0.0) {
        WildLaw next = wildLaw(world.y, seed);
        w.orbit = mix(w.orbit, next.orbit, hand); w.hole = mix(w.hole, next.hole, hand);
        w.mate = mix(w.mate, next.mate, hand); w.gas = mix(w.gas, next.gas, hand); w.sky = mix(w.sky, next.sky, hand);
    }
    // It grows out of the dark as the white sets. Laps below 11 belong to the way back to the start.
    float rise = lap < 11.0 ? 1.0 : smoothstep(18.4, 23.4, lap);
    // The very last world ends as the young star that the first one opens with.
    float shed = last ? smoothstep(0.40, 0.66, z) : 0.0, home = last ? smoothstep(0.50, 0.86, z) : 0.0;
    w.gas.w *= 1.0 - home;
    float beat = smoothstep(0.04, 0.34, z) * (1.0 - smoothstep(0.54, 0.88, z)) * (1.0 - shed);
    int kind = int(max(world.x, 0.0)) >> 7;
    float roche = kind == 0 ? beat : 0.0, plunge = kind == 1 ? beat : 0.0;

    s.time = time; s.seed = seed; s.drive = drive;
    s.way = -turn;   // p points down and this scene points up
    // One law at a time, or he cannot tell what he is looking at. Older stories keep only a trace.
    s.fringe = (kind == 2 ? beat : 0.0) + 0.08 * era * w.gas.y * (1.0 - shed) * rise;
    s.jet = ((kind == 3 ? beat : 0.0) + 0.08 * era * w.sky.y * (1.0 - shed) * rise) * (1.0 + 0.3 * drive);
    s.rings = kind == 4 ? beat : 0.0;
    s.prism = (kind == 5 ? beat : 0.0) + 0.10 * era;
    s.nova = kind == 6 ? smoothstep(0.10, 0.17, z) * (1.0 - smoothstep(0.46, 0.76, z)) * (1.0 - shed) : 0.0;
    s.shell = mix(0.15, 2.0, pow(smoothstep(0.08, 0.86, z), 0.8));
    s.mouth = kind == 7 ? beat : 0.0;
    s.relic = s.mouth > 0.0 ? wildLaw(past.y, seed).sky : w.sky;

    // The orbit. It opens with the companion on the side where he began to draw.
    s.star = mix(w.mate.z, 1.0, home); s.gloss = w.mate.w * (1.0 - home);
    float mass = w.hole.x * (1.0 + 0.25 * era) * rise * (1.0 - shed);
    float size = mix(w.mate.x * mix(0.25, 1.0, rise), 0.204 * w.sky.w, home);   // 0.204 of the view is the sun at lap 1.5
    float e = w.orbit.y, wide = w.orbit.x * (1.0 + 0.5 * (1.0 - rise)) * (1.0 - 0.45 * plunge) * (1.0 - 0.18 * roche);
    wide = max(wide, (2.2 * mass + 1.5 * w.mate.x) / (1.0 - e));
    float mean = s.way * (0.55 + 0.15 * seed) * time + atan2(-pull.y, pull.x + 1e-4), swing = mean + e * sin(mean);
    for (int i = 0; i < 2; i++) { swing -= (swing - e * sin(swing) - mean) / (1.0 - e * cos(swing)); }
    float2 at = float2(cos(swing) - e, sqrt(1.0 - e * e) * sin(swing));
    float ci = cos(w.orbit.z), si = sin(w.orbit.z), cn = cos(w.orbit.w), sn = sin(w.orbit.w);
    float3 along = float3(cn, sn, 0.0), across = float3(-sn * ci, cn * ci, si);
    s.plane = float3(sn * si, -cn * si, ci);
    s.apart = normalize(along * at.x + across * at.y);
    s.phase = atan2(at.y, at.x);
    s.distance = max(0.05, wide * length(at) * (1.0 - home));
    float heavy = 0.24 + 0.22 * w.gas.y;           // how much of the swing is the hole's
    s.hole = float4(-s.apart * s.distance * heavy, mass);
    s.mate = float4(s.apart * s.distance * (1.0 - heavy) * (1.0 - home), size);
    s.pull = w.mate.y * rise * (1.0 - shed);
    float cube = s.distance * s.distance * s.distance;
    s.stretch = min(0.42, 0.15 / cube) * max(s.star, s.gloss) * (1.0 - shed);

    // The disc.
    float dn = cos(w.hole.z), ds = sin(w.hole.z);
    s.axis = float3(ds * sin(w.hole.y), -dn * sin(w.hole.y), cos(w.hole.y));
    s.discIn = max(1.9 * mass, 0.004);
    s.discOut = min(w.hole.w * (1.0 + 0.3 * s.rings), 0.52 * s.distance);
    s.disc = smoothstep(0.15, 0.7, rise) * (1.0 - shed) * smoothstep(1.12, 1.55, s.discOut / s.discIn);
    s.arms = saturate(0.30 + 0.55 / cube);
    s.wake = (min(0.008, 0.004 / cube) + 0.012 * plunge) * rise * (1.0 - shed);

    // The camera goes to what the chapter is about, and comes away before the next world forms.
    // It moves closer and never zooms, so the stars stay as far away as they are.
    float3 subject = float3(0.0);
    float close = 1.0;
    switch (kind) {
        case 0: subject = 0.5 * (s.hole.xyz + s.mate.xyz); close = 0.76; break;   // the thread between them
        case 1: close = 0.74; break;                                              // both, as they fall
        case 3: subject = 0.6 * s.hole.xyz; close = 1.16; break;                  // the full length of the jets
        case 4: subject = s.hole.xyz; close = 0.60; break;                        // the gaps in the rings
        case 6: subject = 0.7 * s.mate.xyz; close = 1.18; break;                  // room for the shell
        case 7: subject = s.hole.xyz; close = 0.52; break;                        // the way through
        default: break;
    }
    s.eye = float3(subject.xy * beat, 7.0 * mix(1.0, close, beat));

    // Overflow leaves the near point of the star. It is carried on by the orbit, so it falls past the
    // hole on the leading side and joins the disc already going the right way.
    float3 side = cross(s.plane, s.apart) * s.way;
    s.stream = s.star * (1.0 - shed) * rise * saturate(0.55 * (1.0 - smoothstep(0.85, 1.55, s.distance)) + roche);
    s.thick = 0.040 + 0.030 * roche;
    s.spout = s.mate.xyz - s.apart * size * (1.0 + s.stretch);
    s.reach = s.hole.xyz + max(s.discOut, 2.5 * mass) * 0.8 * (0.38 * s.apart + 0.92 * side) - s.spout;
    s.bow = -0.16 * s.distance * side;

    // A moon joins once the story is a few worlds old. The pair pushes and pulls it as they turn.
    float round = s.way * 0.17 * time + 6.2831853 * seed;
    float path = max(1.62, wide * (1.0 + e) * (1.0 - heavy) + 1.4 * size + 0.2) + 0.10 * cos(2.0 * (round - s.phase));
    s.moon = float4((along * cos(round) + across * sin(round)) * path + 0.3 * s.plane * sin(0.7 * round),
                    0.085 * smoothstep(0.6, 1.7, past.x) * (1.0 - shed));
    s.law = w;
    return s;
}

/// The colour of something this hot. `odd` moves it from a glowing body to a gas with lines of its own.
static float3 wildTint(float hue, float heat, float odd) {
    heat = max(heat, 0.0);
    float3 ember = float3(1.0 - 0.42 * saturate(heat - 1.0), saturate(0.06 + 0.64 * heat), saturate(0.56 * heat * heat - 0.02));
    float3 line = 0.5 + 0.5 * cos(6.2831853 * (hue + 0.16 * heat + float3(0.0, 0.33, 0.67)));
    return mix(ember, 1.15 * line * line, odd);
}
static float3 wildSky(float3 d, float4 sky, thread const WildScene &s) {
    float3 q = d * 6.5 + float3(s.seed * 37.0 + sky.z, s.seed * 13.0 - 0.6 * sky.z, 0.02 * s.time);
    float3 w = q + 1.9 * (float3(exNoise(q * 0.8 + 3.1), exNoise(q * 0.8 + 17.3), exNoise(q * 0.8 + 41.7)) - 0.5);
    float gas = exFbm(w, 4), cloud = smoothstep(mix(0.54, 0.40, sky.y), mix(0.76, 0.64, sky.y), gas);
    if (cloud <= 0.0) { return float3(0.0); }
    float lane = exFbm(w * 1.9 + 23.0, 3);
    float3 cold = 0.5 + 0.5 * cos(6.2831853 * (sky.x + float3(0.0, 0.33, 0.67)));
    float3 warm = 0.5 + 0.5 * cos(6.2831853 * (sky.x + 0.36 + float3(0.0, 0.28, 0.55)));
    float3 c = mix(cold * cold, warm * warm, smoothstep(0.34, 0.56, lane)) * cloud * cloud * 0.40;
    // Quieter than the bodies in front of it, which are what he should see first.
    c += float3(1.0, 0.80, 0.60) * exSq(cloud * cloud) * 0.32;
    return c * (1.0 - 0.85 * smoothstep(0.46, 0.60, lane));
}
static float3 wildStars(float3 d, float seed) {
    return exStars(d, 38.0, seed) + 0.6 * exStars(d.yzx, 67.0, seed + 0.37);
}

/// How far a point is from the companion's surface. It is drawn out along the line to the hole, and
/// more to a point on the near side.
static float wildMateGap(float3 b, float r, thread const WildScene &s) {
    float c = -dot(b, s.apart) / max(r, 1e-4), c2 = c * c;
    return r - s.mate.w * (1.0 + s.stretch * (0.55 * c2 + 0.55 * max(c, 0.0) * c2 * c));
}
static float3 wildNormal(float r, thread const WildScene &s) {
    return mix(s.axis, s.plane, 0.8 * smoothstep(0.45, 1.0, r / s.discOut));
}

// Light from one crossing of the disc, and how much of what lies behind it is hidden.
static float4 wildDisc(float3 y, float3 ray, thread const WildScene &s) {
    float r = length(y);
    if (r < s.discIn || r > 1.25 * s.discOut) { return float4(0.0); }
    float3 n = normalize(wildNormal(r, s)), e1 = s.apart - n * dot(s.apart, n);
    e1 = normalize(e1 + 1e-3 * cross(n, float3(0.31, 0.77, 0.55)));
    float3 e2 = cross(n, e1);
    float c = dot(y, e1) / r, q = dot(y, e2) / r, phi = atan2(q, c + 1e-6);
    // Drawn out towards the companion, and just as far on the other side. That is what a tide does.
    float rim = s.discOut * (1.0 + 0.18 * s.arms * (c * c - q * q));
    float edge = smoothstep(s.discIn, 1.12 * s.discIn, r) * (1.0 - smoothstep(0.70 * rim, rim, r)) * s.disc;
    if (edge < 0.003) { return float4(0.0); }

    // The inner gas laps the outer. Wound up for ever it would turn to mush, so two patterns take
    // turns, and each is only sheared for four seconds.
    float omega = s.way * 0.41 / (r * sqrt(r)), grain = 0.0;
    for (int k = 0; k < 2; k++) {
        float u = 0.25 * s.time + 0.5 * float(k), born = floor(u), age = u - born;
        float a = phi + s.phase - 4.0 * omega * (age - 0.5);
        float3 at = float3(1.7 * cos(a), 1.7 * sin(a), 11.0 * r) + 61.0 * fract(born * 0.618034 + 0.37 * float(k));
        grain += (1.0 - abs(2.0 * age - 1.0)) * (0.62 * exNoise(at) + 0.38 * exNoise(at * 2.6 + 9.0));
    }
    float arm = 0.5 + 0.5 * cos(2.0 * (phi + s.way * 3.1 * log(r / s.discIn)));
    arm = s.arms * arm * arm * arm * smoothstep(1.1 * s.discIn, 0.8 * s.discOut + 0.4 * s.discIn, r);
    float body = 0.22 + 1.05 * smoothstep(0.24, 0.78, grain) + 1.3 * arm;
    if (s.rings > 0.01) {
        // Gas that goes round a whole number of times for each orbit is always kicked in the same
        // place, and is cleared away. This is what makes the gaps in Saturn's rings.
        float beats = pow(s.distance / r, 1.5) * 1.5, kick = abs(2.0 * fract(beats) - 1.0);
        float gap = smoothstep(0.70, 0.92, kick) * (1.0 - smoothstep(9.0, 14.0, beats));
        body *= mix(1.0, 1.25 * (1.0 - gap), s.rings);
    }

    // The side that comes towards us is brighter and bluer. Light that climbs out of the well tires.
    float3 flow = s.way * (e2 * c - e1 * q);
    float speed = 0.70 * sqrt(s.hole.w / r), shift = sqrt(max(0.10, 1.0 - 1.3 * s.hole.w / r)) / (1.0 + speed * dot(flow, ray));
    float fall = s.discIn / r, heat = s.law.gas.x * (1.0 + 0.2 * s.drive) * pow(fall, 0.75) * (0.70 + 0.60 * grain) + 0.30 * arm;
    float3 light = wildTint(s.law.sky.x + 0.45, heat * shift, s.law.gas.w) * body * pow(shift, 1.9) * 2.2 * fall;
    // What the companion does, the disc shows. It is lit by the star, and by the flash as it passes.
    float3 over = s.hole.xyz + y - s.mate.xyz;
    float away = length(over);
    light += float3(1.0, 0.52, 0.20) * s.star * body * 0.05 / (away * away + 0.05);
    light += float3(0.9, 1.1, 1.4) * s.nova * body * 0.8 * exp(-exSq((away - s.shell) / 0.10));
    return float4(light * edge, edge * saturate(s.law.gas.z * body));
}
// The nova's skin. Its rim is brightest because we look along it there.
static float3 wildShell(float3 y, float3 ray, thread const WildScene &s) {
    float3 n = normalize(y);
    float slant = max(abs(dot(n, ray)), 0.15), fold = exFbm(n * 2.6 + s.seed * 23.0, 3);
    float fibre = 1.0 - abs(2.0 * exNoise(n * 8.0 + 5.0 * fold + s.seed * 7.0) - 1.0);
    fibre *= fibre; fibre *= fibre;
    float3 c = mix(wildTint(s.law.sky.x, 0.6, 1.0), float3(1.3, 0.42, 0.16), smoothstep(0.32, 0.54, fold));
    return c * (0.05 + 0.75 * fibre) * s.nova * 0.12 / slant;
}

static float3 wildMate(float3 x, float3 ray, thread const WildScene &s) {
    float3 b = x - s.mate.xyz, c = float3(0.0);
    if (max(s.star, s.gloss) < 0.01) { return c; }
    const float2 e = float2(0.004, 0.0);
    float f = wildMateGap(b, length(b), s);
    float3 gx = b + e.xyy, gy = b + e.yxy, gz = b + e.yyx;
    float3 n = normalize(float3(wildMateGap(gx, length(gx), s), wildMateGap(gy, length(gy), s), wildMateGap(gz, length(gz), s)) - f);
    float face = saturate(-dot(n, ray)), inner = saturate(-dot(n, s.apart));
    if (s.star > 0.01) {
        float spin = s.way * 0.30 * s.time, cs = cos(spin), sn = sin(spin);
        float3 o = b / max(s.mate.w, 0.01);
        o.xz = float2(cs * o.x + sn * o.z, cs * o.z - sn * o.x);
        float cells = exFbm(o * 5.2 + float3(0.0, 0.21 * s.time, 0.0), 3), flow = exFbm(o * 2.3 + 1.4 * cells + s.seed * 17.0, 4);
        float heat = smoothstep(0.32, 0.60, 0.62 * flow + 0.38 * cells);
        float3 skin = mix(float3(1.1, 0.13, 0.014), float3(4.4, 1.75, 0.42), heat);
        skin = mix(skin, 3.0 * wildTint(s.law.sky.x + 0.5, 0.6 + 0.7 * heat, 1.0), s.law.gas.w);
        c += s.star * (skin * (0.30 + 0.70 * sqrt(face)) + float3(2.4, 1.3, 0.7) * s.stream * pow(inner, 7.0));
    }
    if (s.gloss > 0.01) {
        // The liquid from outside. All its light is somebody else's.
        float3 r = reflect(ray, n), a = x - s.hole.xyz, seen = 1.7 * wildSky(r, s.law.sky, s) + wildStars(r, s.seed);
        float lean = dot(r, s.axis), t = abs(lean) > 1e-3 ? -dot(a, s.axis) / lean : -1.0;
        if (t > 0.0) {
            float far = length(a + r * t);
            float band = smoothstep(0.9 * s.discIn, 1.3 * s.discIn, far) * (1.0 - smoothstep(0.6 * s.discOut, 1.1 * s.discOut, far));
            seen += wildTint(s.law.sky.x + 0.45, s.law.gas.x * s.discIn / max(far, 0.01), s.law.gas.w) * 13.0 * band * s.disc;
        }
        float3 film = 0.5 + 0.5 * cos(6.2831853 * (float3(0.0, 0.33, 0.67) + 1.3 * face + 0.4 * n.y));
        c += s.gloss * seen * (0.10 + 0.82 * pow(1.0 - face, 5.0)) * mix(float3(1.0), 1.6 * film, 0.35);
    }
    return c;
}
static float3 wildMoon(float3 x, float3 ray, thread const WildScene &s) {
    float3 n = (x - s.moon.xyz) / s.moon.w, sun = s.mate.xyz - x, glow = s.hole.xyz - x;
    float ground = exFbm(n * 2.9 + s.seed * 31.0, 4), rim = pow(1.0 - saturate(-dot(n, ray)), 3.0);
    float3 soil = mix(float3(0.10, 0.07, 0.06), mix(float3(0.42, 0.33, 0.25), wildTint(s.law.sky.x, 0.5, 1.0) * 0.5, 0.4), smoothstep(0.34, 0.58, ground));
    float3 lit = float3(3.0, 2.0, 1.2) * s.star * saturate(dot(n, normalize(sun)));
    lit += wildTint(s.law.sky.x + 0.45, s.law.gas.x, s.law.gas.w) * 1.6 * s.disc * saturate(dot(n, normalize(glow)));
    return soil * lit + 0.35 * lit * rim * wildTint(s.law.sky.x, 0.4, 1.0);
}

/// `world` and `past` are the story's own numbers. `drive` is 0, or up to 1 for a harder cast.
float3 wilds(float2 p, float lap, float time, float seed, float turn, float2 threadPoint,
             float4 world, float4 past, float drive) {
    WildScene s = wildCompose(lap, time, seed, turn, threadPoint, world, past, drive);
    float2 q = float2(p.x, -p.y);
    float out = length(q);
    // Ripples leave the pair as a pinwheel with two arms. They bend the view and are not drawn.
    float crest = s.wake * smoothstep(0.12, 0.55, out)
        * sin(2.0 * (atan2(q.y, q.x + 1e-6) - s.phase - s.law.orbit.w) + s.way * 9.0 * out);
    q *= 1.0 + crest;
    float3 aim = normalize(float3(q * s.law.sky.w / 7.0, -1.0)), v = aim;
    float3 eye = s.eye, x = eye + aim * (max(eye.z - 3.3, 0.1) / -aim.z + 0.04 * exHash(float3(p * 913.0, 3.0)));

    float3 light = float3(0.0), before = x;
    float clear = 1.0, closest = 9.0, level = 0.0, skin = 0.0, corona = 0.0, ra = 9.0, rb = 9.0, gapB = 9.0;
    float alongStream = 1.0 / max(dot(s.reach, s.reach), 1e-3);
    int end = 0;   // 0 the sky, 1 the hole, 2 the companion, 3 the moon, 4 hidden
    for (int i = 0; i < 64; i++) {
        float3 a = x - s.hole.xyz, b = x - s.mate.xyz;
        float a2 = max(dot(a, a), 1e-6), b2 = max(dot(b, b), 1e-6), ia = rsqrt(a2), ib = rsqrt(b2);
        ra = a2 * ia; rb = b2 * ib;
        gapB = wildMateGap(b, rb, s);
        float gapC = s.moon.w > 0.004 ? length(x - s.moon.xyz) - s.moon.w : 9.0;
        closest = min(closest, ra);

        // Thin things are caught where the ray passes through them, so no step can miss one.
        if (s.disc > 0.01) {
            float now = dot(a, wildNormal(ra, s));
            if (i > 0 && now * level < 0.0) {
                float4 sheet = wildDisc(mix(before, x, level / (level - now)) - s.hole.xyz, normalize(v), s);
                light += clear * sheet.rgb;
                clear *= 1.0 - sheet.a;
            }
            level = now;
        }
        if (s.nova > 0.01) {
            float now = rb - s.shell;
            if (i > 0 && now * skin < 0.0) {
                light += clear * wildShell(mix(before, x, skin / (skin - now)) - s.mate.xyz, normalize(v), s);
            }
            skin = now;
        }
        if (ra < 1.02 * s.hole.w) { end = 1; break; }
        if (gapB < 0.003) { end = 2; break; }
        if (gapC < 0.003) { end = 3; break; }
        if (clear < 0.012) { end = 4; break; }
        if (dot(x, x) > 12.5 && dot(x, v) > 0.0) { break; }

        float stride = min(min(0.42, 0.25 * ra), 0.8 * min(gapB, gapC) + 0.004);
        float3 glow = float3(0.0);
        if (s.stream > 0.01) {
            float u = saturate(dot(x - s.spout, s.reach) * alongStream);
            float gap = length(x - s.spout - s.reach * u - s.bow * (4.0 * u * (1.0 - u))), wide = s.thick * (1.0 - 0.45 * u) + 0.012;
            stride = min(stride, 0.40 * gap + 0.35 * wide);
            if (gap < 2.6 * wide) {
                float knot = exNoise(float3(13.0 * u - 1.5 * s.time, 18.0 * gap, 9.0 * s.seed));
                glow += wildTint(s.law.sky.x + 0.45, 0.55 + 0.75 * u, 0.6 * s.law.gas.w)
                    * s.stream * exp(-exSq(gap / wide)) * (0.30 + 1.9 * knot * knot) * 13.0;
            }
        }
        if (s.jet > 0.01) {
            float height = dot(a, s.axis), rise = abs(height), side = sqrt(max(a2 - height * height, 0.0));
            float wide = 0.030 + 0.095 * rise;
            if (rise < 2.6) { stride = min(stride, 0.35 * side + 0.40 * wide); }
            if (side < 2.4 * wide) {
                // Knots thrown out one after another, on a line that winds as it climbs.
                float knot = 0.62 + 0.38 * sin(10.0 * rise - 2.2 * s.time + 2.0 * s.way * dot(a, s.apart) / wide);
                glow += mix(float3(0.34, 0.62, 1.5), wildTint(s.law.sky.x, 0.9, 1.0), s.law.gas.w) * s.jet * knot
                    * exp(-exSq(side / wide) - 1.0 * rise) * smoothstep(1.2 * s.hole.w, 2.6 * s.hole.w + 0.01, rise) * 5.5;
            }
        }
        stride = max(stride, 0.012);
        light += clear * glow * stride;
        if (s.star > 0.01) corona += clear * stride * exp(-2.4 * max(gapB, 0.0)) * 0.030 / (gapB * gapB + 0.010);

        // The path light really takes past one still mass, with both pulls added together. The hole
        // can catch it, and far out it bends by the amount Einstein gave.
        float3 la = cross(a, v), lb = cross(b, v);
        float ia2 = ia * ia, ib2 = ib * ib;
        v -= stride * 1.5 * (a * (s.hole.w * dot(la, la) * ia2 * ia2 * ia) + b * (s.pull * dot(lb, lb) * ib2 * ib2 * ib));
        before = x;
        x += v * stride;
    }
    // Still circling, or skimming a surface, when the loop ran out. It would have gone in.
    if (end == 0 && ra < 2.4 * s.hole.w) { end = 1; }
    if (end == 0 && (gapB < 0.02 || rb < 2.2 * s.pull)) { end = 2; }

    float3 d = normalize(v);
    // The time light loses in passing both masses. Adding it up along the way would leave a seam
    // wherever two neighbours took a different number of steps.
    float3 offA = cross(s.hole.xyz - eye, aim), offB = cross(s.mate.xyz - eye, aim);
    float delay = s.hole.w * log(43.0 / (dot(offA, offA) + s.hole.w * s.hole.w + 1e-4))
        + s.pull * log(43.0 / (dot(offB, offB) + s.pull * s.pull + 1e-4));
    float3 wave = 0.5 + 0.5 * cos(100.0 * delay * float3(1.0, 1.13, 1.29) - 0.5 * s.time);
    if (end == 0 && clear > 0.02) {
        float bent = 1.0 - dot(d, aim), calm = exp(-1.6 * bent);
        float3 sky = wildSky(d, s.law.sky, s);
        if (s.prism > 0.02) {
            // Here gravity bends blue further than red, so every star near a mass is a small spectrum.
            float3 lean = (d - aim) * 0.10 * s.prism;
            sky += calm * float3(wildStars(normalize(d - lean), seed).r, wildStars(d, seed).g, wildStars(normalize(d + lean), seed).b);
        } else { sky += calm * wildStars(d, seed); }
        sky *= mix(float3(1.0), 0.35 + 1.5 * wave, saturate(s.fringe));
        light += clear * sky * (1.0 + 4.0 * crest);
        // Light that went most of the way round before it got out.
        light += clear * wildTint(s.law.sky.x + 0.45, 1.2, s.law.gas.w) * 1.1 * s.disc * exp(-10.0 * max(0.0, closest / max(s.hole.w, 0.002) - 1.5));
    } else if (end == 1 && s.mouth > 0.01) {
        // The hole is a way through. On the far side is the sky of the world he has just left.
        float3 y = normalize(x - s.hole.xyz), there = normalize(d - 0.9 * y);
        float open = 0.25 + 0.75 * smoothstep(0.05, 0.75, abs(dot(y, d)));
        light += clear * s.mouth * open * (3.6 * wildSky(there, s.relic, s) + 1.4 * wildStars(there, seed + 0.61));
    } else if (end == 2) {
        light += clear * wildMate(x, d, s);
    } else if (end == 3) {
        light += clear * wildMoon(x, d, s);
    }
    light += s.star * corona * mix(float3(1.0, 0.40, 0.12), wildTint(s.law.sky.x + 0.5, 0.8, 1.0), s.law.gas.w) * 0.85;
    if (s.fringe > 0.01) {
        // Light as long waves. The bands follow the time it lost to both masses, so they join up
        // round the pair and part again as it opens.
        light += (end == 0 ? clear : 0.3 * clear) * s.fringe * wave * wave * wave * 0.15 * smoothstep(0.12, 0.75, delay) * exp(-0.9 * out);
    }
    light *= 1.0 - 0.45 * smoothstep(0.72, 1.02, length(p));
    return clamp(light, 0.0, 24.0);
}
