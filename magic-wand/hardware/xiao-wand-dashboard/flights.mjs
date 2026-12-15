// Ethan wants surprises that take a while to repeat. Each profile drives
// a different approach, turn and departure in world space. Gravity and
// impacts still act on the craft. The hand always overrides guidance.
const {sin,cos,PI}=Math;
const bell=x=>Math.exp(-x*x);
const ease=x=>x*x*(3-2*x);
const arc=t=>4*t*(1-t);
const flights=[
  // Low crossing, high crossing, transit behind the planets, close fly-by.
  t=>[5*t-2.5,-.76+.38*sin(2*PI*t),.66],
  t=>[5*t-2.5,.14+1.26*sin(PI*t),-.24],
  t=>[4.9*t-2.45,1.2-2.5*t,.65-1.8*arc(t)],
  t=>[4.8*t-2.4,-1+1.52*ease(t),-.56+2*bell(5*t-2.2)],
  // Slingshot, survey loop, wide turn, hairpin with a change of altitude.
  t=>[2.4*Math.tanh(5.6*t-2.8),1.22-2.57*bell(4*t-2),.57*sin(2*PI*t)],
  t=>[-1.5-.86*cos(2*PI*t),1.04*sin(2*PI*t),cos(2*PI*t+.4)],
  t=>[-2.37+4.52*sin(PI*t),1.41*cos(PI*t),-.56+.87*t],
  t=>[-2.4+3.95*arc(t),1.01*Math.tanh(12*t-6),.84-.72*arc(t)],
  // Figure eight, barrel path, dive, short station-keeping burn.
  t=>[-2.3*cos(2*PI*t),1.21*sin(4*PI*t),-.92*sin(2*PI*t)],
  t=>[4.8*t-2.4,1.12*sin(3*PI*t),.92*cos(3*PI*t)],
  t=>[4.65*t-2.39,1.35-2.82*bell(6*t-3.9),.68-.84*t],
  t=>[4.7*ease(t)-2.4+.74*sin(t*2*PI),-1.17+.31*cos(t*2*PI),1.1*arc(t)],
  // A long bank away, climbing spiral, tidal orbit and a steep return.
  t=>[-2.4+1.86*sin(PI*t),1.4-2.8*t,1.12*cos(PI*t)],
  t=>[-.83-(1.61-.69*t)*cos(2.6*PI*t),(.62+.82*t)*sin(2.6*PI*t),2*t-1],
  t=>[-2.6*cos(2*PI*t),-1.42*sin(2*PI*t),.97*cos(4*PI*t)],
  t=>[5*t-2.5,1.45*Math.tanh(10*t-5),-.86*cos(2*PI*t)],
];
export const courseCount=flights.length;
export function waypoint(course,t,out,side=1){
  const [x,y,z]=flights[course](Math.max(0,Math.min(1,t)));
  return out.set(x*side,y,z);
}
// 19 x 16 is a full cycle because the two event counts are coprime.
// A new view can start mid-cycle instead of showing the ISS on every load.
export function flightAt(pass,count){
  return {ship:pass%count,course:(pass*7)%courseCount,side:pass%2?-1:1};
}
