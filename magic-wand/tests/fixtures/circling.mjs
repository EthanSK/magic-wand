// The extracted receiver methods still make their real eligibility checks.
// These replays never contact Agent Flow or capture the screen.
export const circlingFixture = `
 // The same posted moves also tell a spare Wand that the pointer is busy.
 struct ActiveWandSpy {
   var posts=0
   mutating func selectedInput(at time:Double) { posts+=1 }
 }
 var senseLink:ActiveWandSpy?=ActiveWandSpy()
 struct CircleSpy {
   var acceptsHUDPointer = true
   var points = [CGPoint]()
   mutating func post(_ point:CGPoint,at time:Double) { points.append(point) }
   mutating func cancel() { points.removeAll() }
 }
 var circling = CircleSpy()
`;
export const circlingGate = circlingFixture + `
 enum CircleFlag {case agentFlowCircling}
 var debugControlFlags = [CircleFlag.agentFlowCircling:false]
 var trailAllowed=true, handwriting:Int?
`;
