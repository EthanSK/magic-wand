import Foundation

// No event posting, launchctl, microphone requests, hardware or app lifecycle.
typealias Policy = WandAppUpdatePolicy
for mask in 0..<16 {
    let activity = Policy.Activity(updatingFirmware: mask & 1 != 0, usingWand: mask & 2 != 0,
                                   recording: mask & 4 != 0, temporarySettings: mask & 8 != 0)
    precondition((activity.blocker(endingSession: false) == nil) == (mask == 0))
    precondition((activity.blocker(endingSession: true) == nil) == (mask & 7 == 0))
}
let flow = Policy.Flow.running(pid: 13, build: "1")
let reply = Data(#"{"schema":1,"requestID":"abc","appPID":13,"ready":true}"#.utf8)
precondition(flow.accepts(reply, request: "abc"))
precondition(!flow.accepts(reply, request: "old"))
precondition(!Policy.Flow.absent.accepts(reply, request: "abc"))
precondition(!Policy.Flow.running(pid: 12, build: "1").accepts(reply, request: "abc"))
for bad in ["{}", "not JSON", #"{"schema":1,"requestID":"abc","appPID":13,"ready":false}"#,
            #"{"schema":1,"requestID":"abc","appPID":13,"ready":1}"#,
            #"{"schema":2,"requestID":"abc","appPID":13,"ready":true}"#] {
    precondition(!flow.accepts(Data(bad.utf8), request: "abc"))
}
let approval = Policy.Approval(build: "2", flow: flow, announced: 5)
precondition(!approval.valid(for: "2", flow: flow, now: 9.99))
precondition(approval.valid(for: "2", flow: flow, now: 10))
precondition(!approval.valid(for: "2", flow: flow, now: 30))
precondition(!approval.valid(for: "2", flow: .absent, now: 10))
precondition(!approval.valid(for: "2", flow: .running(pid: 13, build: "2"), now: 10))
precondition(!approval.valid(for: "3", flow: flow, now: 10))
let transfer = Policy.Handoff(outgoing: "1", incoming: "2", deadline: 60)
func launch(_ current: String, _ disk: String?, _ now: Double,
            managed: Bool = true, background: Bool = true) -> Policy.Handoff.Action {
    transfer.action(running: current, installed: disk, now: now, managed: managed, background: background)
}
// The old image is relaunched by KeepAlive before Sparkle has finished.
precondition(launch("1", "1", 20) == .awaitReplacement)
precondition(launch("1", nil, 21) == .awaitReplacement)
precondition(launch("1", "2", 22) == .retireOldImage)
precondition(launch("2", "2", 23, background: false) == .yieldToJob)
precondition(launch("2", "2", 24) == .proceed)
// Timed-out, orphaned, stale after reboot, unrelated, or user-unloaded job.
precondition(launch("1", "1", 60) == .proceed)
precondition(launch("1", "1", 1) == .proceed)
precondition(launch("3", "3", 20) == .proceed)
precondition(launch("2", "2", 20, managed: false, background: false) == .proceed)
precondition(Policy.Handoff(outgoing: "3", incoming: "2", deadline: 50)
    .action(running: "3", installed: "3", now: 40, managed: true, background: true) == .proceed)
