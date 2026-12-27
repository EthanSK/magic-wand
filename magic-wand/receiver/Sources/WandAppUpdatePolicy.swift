#if WAND_SPARKLE || WAND_UPDATE_TEST
import Foundation

/// Sparkle owns the download and replacement. This policy only decides when
/// the app may let go of the Wand. It never asks a sleeping Wand to wake up.
/// — GPT-6.3 Astra
enum WandAppUpdatePolicy {
    enum Wait: Equatable { case wand, firmware, agentFlow, session }

    struct Activity: Equatable {
        let updatingFirmware: Bool
        let usingWand: Bool
        let recording: Bool
        let temporarySettings: Bool

        func blocker(endingSession: Bool) -> Wait? {
            if updatingFirmware { return .firmware }
            if recording { return .agentFlow }
            if usingWand { return .wand }
            if temporarySettings && !endingSession { return .session }
            return nil
        }
    }

    // A restart notice is valid for this specific update and Agent Flow
    // process only. Restart, new input or revoking automatic install breaks it.
    struct Approval: Equatable {
        let build: String
        let flow: Flow
        let announced: TimeInterval

        func valid(for target: String, flow current: Flow, now: TimeInterval) -> Bool {
            build == target && flow == current && (5...20).contains(now - announced)
        }
    }

    enum Flow: Equatable {
        case absent
        case running(pid: Int32, build: String)

        func accepts(_ data: Data, request: String) -> Bool {
            struct Reply: Decodable {
                let schema: Int
                let requestID: String
                let appPID: Int32
                let ready: Bool
            }
            guard case .running(let pid, _) = self,
                  data.count <= 1_024, let reply = try? JSONDecoder().decode(Reply.self, from: data)
            else { return false }
            return reply.schema == 1 && reply.requestID == request && reply.appPID == pid && reply.ready
        }
    }

    // The installed LaunchAgent has KeepAlive=true and runs the binary
    // directly. It can race the installer between exit and the atomic swap.
    // The handoff contains no executable, command, path or device state.
    struct Handoff: Codable {
        let outgoing: String
        let incoming: String
        let deadline: TimeInterval

        enum Action: Equatable { case proceed, yieldToJob, awaitReplacement, retireOldImage }

        func action(running: String, installed: String?, now: TimeInterval,
                    managed: Bool, background: Bool) -> Action {
            guard managed, deadline.isFinite, now.isFinite, deadline - now <= 45,
                  let before = UInt64(outgoing), let after = UInt64(incoming), after > before,
                  running == outgoing || running == incoming else { return .proceed }
            if running == outgoing, installed == incoming { return .retireOldImage }
            guard now < deadline else { return .proceed }
            if !background { return .yieldToJob }
            return running == outgoing ? .awaitReplacement : .proceed
        }
    }
}
#endif
