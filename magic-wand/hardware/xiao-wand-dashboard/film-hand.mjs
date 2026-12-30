// Illustration coordinates are local to the grip. +x points towards the tip.
// Each frame comes entirely from the pose so scrubbing never leaves a held key.
const radians = Math.PI / 180;
const cyan = '#67f6ff';
const ink = '#151b2a';
const gold = ['#ffefae', '#dfa133', '#9a5715', '#f1bd52'];
const skin = ['#ffe2ba', '#efa576', '#c46c53', '#854047'];

function shade(ctx, top, bottom, stops) {
  const gradient = ctx.createLinearGradient(0, top, 0, bottom);
  stops.forEach((colour, i) => gradient.addColorStop(i / (stops.length - 1), colour));
  return gradient;
}

function paint(ctx, fill, edge, width = 1.5) {
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  if (edge) {
    ctx.strokeStyle = edge;
    ctx.lineWidth = width;
    ctx.stroke();
  }
}

function box(ctx, x, y, width, height, radius, ...style) {
  ctx.beginPath();
  ctx.roundRect(x, y, width, height, radius);
  paint(ctx, ...style);
}

function oval(ctx, x, y, a, b, ...style) {
  ctx.beginPath();
  ctx.ellipse(x, y, a, b, 0, 0, 2 * Math.PI);
  paint(ctx, ...style);
}

function line(ctx, x, y, endX, endY, colour, width) {
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(endX, endY);
  paint(ctx, null, colour, width);
}

function palm(ctx) {
  // Sleeve, wrist and far side of the hand behind the shaft.
  ctx.beginPath();
  ctx.moveTo(-133, 49);
  ctx.bezierCurveTo(-101, 28, -119, -18, -78, -27);
  ctx.bezierCurveTo(-54, -34, -23, -18, 4, -20);
  ctx.bezierCurveTo(38, -22, 59, 15, 43, 46);
  ctx.bezierCurveTo(25, 85, -32, 64, -68, 93);
  ctx.lineTo(-100, 109);
  ctx.closePath();
  paint(ctx, shade(ctx, -28, 90, skin), '#793f40');
  ctx.save();
  ctx.translate(-105, 76);
  ctx.rotate(-.61);
  box(ctx, -47, -39, 62, 79, 14, shade(ctx, -39, 40, ['#6684a5', '#2a4263', '#151b2a']), '#8294a9');
  box(ctx, -1, -40, 18, 81, 7, '#243753', '#849cb3');
  line(ctx, 11, -34, 11, 33, '#dfb65d', 2);
  ctx.restore();
}

function fingers(ctx, bank) {
  // Four separate flexed fingers curl up from underneath. The little finger
  // sits furthest back. Staggering the folds keeps the grip legible at 1/3 size.
  for (let i = 0; i < 4; i++) {
    ctx.save();
    ctx.translate(-65 + 30 * i, 67 - (i - 2) ** 2 * 2 + bank);
    ctx.rotate(-.32 + i * .06);
    const length = [45, 49, 51, 47][i];
    ctx.beginPath();
    ctx.moveTo(-16, -13);
    ctx.bezierCurveTo(-18, -length, -12, -length - 6, 2, -length - 6);
    ctx.bezierCurveTo(18, -length - 6, 15, -34, 16, -15);
    ctx.bezierCurveTo(18, 7, -14, 9, -16, -13);
    paint(ctx, shade(ctx, -length - 8, 4, skin), '#8e4641');
    box(ctx, -8, -length - 3, 17, 15, 6, '#fbc7aa', '#d98f73', 1);
    ctx.beginPath();
    ctx.moveTo(-8, -22);
    ctx.quadraticCurveTo(0, -18, 9, -21);
    paint(ctx, null, '#a25141', 1.4);
    ctx.restore();
  }
}

function thumb(ctx, x, y) {
  // x,y is the contact point. Flex the two joints while the base stays
  // anchored in the palm. A visible air gap separates hover from touch.
  ctx.beginPath();
  ctx.moveTo(-111, 37);
  ctx.bezierCurveTo(-122, 0, -102, y - 7, -66, y - 23);
  ctx.bezierCurveTo(-46, y - 31, x - 17, y - 46, x + 8, y - 32);
  ctx.bezierCurveTo(x + 30, y - 23, x + 22, y, x + 2, y);
  ctx.bezierCurveTo(x - 19, y + 2, -41, y + 1, -47, y + 20);
  ctx.bezierCurveTo(-54, y + 38, -57, 60, -88, 48);
  ctx.quadraticCurveTo(-107, 49, -111, 37);
  paint(ctx, shade(ctx, y - 36, 46, skin), '#8b4540');
  ctx.beginPath();
  ctx.moveTo(x - 12, y - 30);
  ctx.bezierCurveTo(x + 12, y - 35, x + 20, y - 24, x + 13, y - 15);
  ctx.quadraticCurveTo(x + 5, y - 10, x - 13, y - 15);
  ctx.quadraticCurveTo(x - 18, y - 22, x - 12, y - 30);
  paint(ctx, '#ffd2b5', '#cf8267');
  line(ctx, x - 8, y - 28, x + 4, y - 28, '#fff0d6', 2);
  ctx.beginPath();
  ctx.moveTo(-53, y - 19);
  ctx.quadraticCurveTo(-46, y - 14, -47, y - 6);
  paint(ctx, null, '#b26248');
}

function shaft(ctx, roll) {
  const carbon = shade(ctx, -10, 10, ['#93a2af', '#35465a', '#0a0e1c', '#323b4a']);
  box(ctx, -134, -10, 391, 20, 9, carbon, '#8792a3');
  for (let x = 58; x < 248; x += 8) line(ctx, x, -7, x + 7, 7, '#a9c7ec27', 3);
  for (const x of [-130, 57, 234]) box(ctx, x, -12, 7, 24, 2, shade(ctx, -12, 12, gold));
  // A witness mark revolves around the carbon, independent of elevation.
  const mark = 9 * Math.sin(roll);
  line(ctx, 149, mark, 230, mark, '#ffe49d', 2);
  oval(ctx, 250, mark, 5, 3, cyan);
  // The far half of the guide ring goes behind the shaft. Its moving
  // marker shows a twist even when the tip barely changes position.
  if (roll) {
    ctx.save();
    ctx.globalAlpha *= Math.min(1, Math.abs(roll) / (10 * radians));
    ctx.beginPath();
    const cut = Math.asin(11 / 49);
    ctx.ellipse(177, 0, 14, 49, 0, Math.PI / 2, Math.PI - cut);
    ctx.moveTo(177 - 14 * Math.cos(cut), -11);
    ctx.ellipse(177, 0, 14, 49, 0, Math.PI + cut, Math.PI * 1.5);
    paint(ctx, null, '#64cedc80', 2);
    ctx.beginPath();
    ctx.ellipse(177, 0, 14, 49, 0, -Math.PI / 2, Math.PI / 2);
    paint(ctx, null, '#a5deeb', 2);
    ctx.beginPath();
    ctx.ellipse(177, 0, 14, 49, 0, 0, roll, roll < 0);
    paint(ctx, null, cyan, 5);
    oval(ctx, 177 + 14 * Math.cos(roll), 49 * Math.sin(roll), 6, 6, cyan, ink);
    ctx.restore();
  }
  for (const [i, colour] of ['#ee4b48', '#fcf5e7', '#27cd84'].entries()) {
    ctx.beginPath();
    ctx.moveTo(45, -12 + i * 4);
    ctx.bezierCurveTo(65, -25 + i * 5, 71, 3 + i * 4, 98, -9 + i * 4);
    paint(ctx, null, colour, 3);
  }
  box(ctx, 88, -22, 47, 39, 6, shade(ctx, -22, 17, gold), ink);
  ctx.save();
  ctx.translate(91, -6 + mark);
  ctx.scale(1, Math.cos(roll));
  box(ctx, 0, -15, 41, 30, 4, '#155459', ink);
  for (let x = 4; x < 40; x += 5) {
    for (const y of [-12, 12]) box(ctx, x - 1.5, y - 2, 3, 4, 1, '#fbda8a');
  }
  box(ctx, 4, -8, 18, 16, 2, '#98acba', '#e7edf3');
  box(ctx, 30, -7, 14, 14, 2, '#c8d4df', ink);
  ctx.restore();
}

function controls(ctx, bank, face, key, touch, press) {
  box(ctx, -43, -34, 103, 61, 12, shade(ctx, -34, 27, gold), ink, 2);
  ctx.save();
  ctx.translate(9, -11 + bank);
  ctx.scale(1, face);
  box(ctx, -49, -31, 98, 62, 10, shade(ctx, -31, 31, gold), '#ffdda0');
  let x = 0, y = -9 + 6 * press;
  // Seen with the tip pointing right, top keys are towards the tip.
  for (const column of [-1, 1]) {
    for (const row of [-1, 1]) {
      const selected = (key==='bottom-pair' && column<0) || key === (column > 0 ? 'top' : 'bottom') + (row > 0 ? '-right' : '-left');
      const kx = column * 33, ky = row * 14;
      box(ctx, kx - 12, ky - 12, 24, 24, 6, '#080c16', selected ? cyan : '#a76827', selected ? 4 : 1);
      box(ctx, kx - 10, ky - 10, 20, 17, 5, selected ? cyan : shade(ctx, ky - 10, ky + 7, ['#465364', ink]));
      if (selected) { x = kx; y = key==='bottom-pair' ? 0 : ky; }
    }
  }
  box(ctx, -17, -26 + 6 * press, 34, 49, 7, '#1b3341', touch ? cyan : ink, 2);
  oval(ctx, 0, 6 * press, 13, 13, touch ? '#167587' : '#263c4b', touch ? cyan : '#adc6cb', 2);
  ctx.restore();
  return [9 + x, -11 + bank + y * face];
}

// No clock or event listeners. The film owns the timeline and reduced motion.
export function drawHand(ctx, {
  pitch = 10, roll = 0, yaw = 0, touch = 0, press = 0, key, onDesk = 0, padFree = false
} = {}) {
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const lift = pitch * radians * (1 - onDesk);
  const turn = yaw * radians * (1 - onDesk);
  const twist = roll * radians * (1 - onDesk);
  const bank = 23 * Math.sin(twist);
  const face = Math.cos(twist - .3);
  // Oblique viewpoint: yaw shortens the tube and sweeps the tip in depth.
  ctx.translate(186 + 55 * Math.sin(lift) + 15 * onDesk, 267 + 22 * Math.sin(lift) + 30 * onDesk);
  ctx.rotate(-lift - .53 * turn * Math.cos(lift));
  ctx.scale(Math.cos(turn), 1);
  const opacity = ctx.globalAlpha;
  if (onDesk) {
    ctx.globalAlpha = opacity * onDesk;
    oval(ctx, 55, 32, 192, 8, '#03071288');
    line(ctx, -151, 28, 267, 28, '#617995', 2);
  }
  ctx.globalAlpha = opacity * (1 - onDesk);
  palm(ctx);
  ctx.globalAlpha = opacity;
  shaft(ctx, twist);
  const contact = padFree ? 0 : Math.max(touch, press);
  const [padX, y] = controls(ctx, bank, face, key, contact, press);
  const x=padX+(padFree ? 14:0);
  if(padFree)line(ctx,x-4,y,x+4,y,'#11151d',8);
  ctx.globalAlpha = opacity * (1 - onDesk);
  fingers(ctx, bank * .5);
  thumb(ctx, x, y - (key ? 0 : 37 * (1 - (padFree ? press : contact))));
  const strength = key ? 1 : Math.max(contact,press);
  if (strength) {
    ctx.globalAlpha *= strength;
    const down = key ? 1 : press;
    oval(ctx, x, y, 5 + 3 * down, 5 + 3 * down, cyan, ink, 2);
    oval(ctx, x, y, 13 + 7 * down, 13 + 7 * down, null, cyan, 2.5);
    if (down) {
      ctx.globalAlpha *= down;
      for (let i = 0; i < 6; i++) {
        const u = Math.cos(i * Math.PI / 3), v = Math.sin(i * Math.PI / 3);
        line(ctx, x + 25 * u, y + 25 * v, x + 33 * u, y + 33 * v, cyan, 3);
      }
    }
  }
  ctx.restore();
}
