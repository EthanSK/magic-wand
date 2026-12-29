// The extracted receiver methods still make their real eligibility checks.
// These replays never contact Agent Flow or capture the screen.
export const circlingFixture = `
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
