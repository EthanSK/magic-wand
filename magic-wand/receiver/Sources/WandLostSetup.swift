import Foundation
import Darwin

/// A review-only migration for Receiver 330. It discarded an entire released
/// setup if the three-minute clock ran out while recording. There is no saved
/// layout to import. Only a complete, unambiguous series of actual pin reports
/// from that Receiver's single known Bluetooth owner can supply a draft.
/// No log record is ever delivered as a button event, command or saved layout.
struct WandLostSetup {
    let board:String
    let expires:Date
    let draft:WandPinLearning

    // Read before this process first publishes status. The previous Receiver
    // only allowed the saved radio identity, or an explicit device override.
    // Refuse overrides, unknown sessions, and changes to that roster.
    static func load(in directory:URL) -> Self? {
        let roster=directory.appendingPathComponent("sense-device.json")
        guard let snapshot=local(directory.appendingPathComponent("status.json"),limit:131072),
              let status=try? JSONSerialization.jsonObject(with:snapshot) as? [String:Any],
              (status["versions"] as? [String:Any])?["build"] as? String == "330",
              let check=status["buttonCheck"] as? [String:Any],check["phase"] as? String == "timedOut",
              check["active"] as? Bool == false,check["setup"] as? Bool == true,
              // 330 leaves wiring out while the Wand is asleep or disconnected.
              // That is not a saved layout. The connected board must still
              // report that it has none before anything can be reviewed.
              status["wiring"] == nil || (status["wiring"] as? [String:Any])?.isEmpty == true,
              // The log never names the chosen setup. A setup with top keys
              // has more roles than this draft, so never offer it as complete.
              (check["total"] as? Int ?? 4)==4,
              let device=local(roster,limit:65536),
              let saved=try? JSONDecoder().decode(WandSenseRoster.self,from:device),
              WandSenseRoster.valid(saved.id),saved.id==saved.preferred,
              let name=saved.names?[saved.id],saved.names?.values.filter({$0==name}).count==1,
              let picker=status["wandSelection"] as? [String:Any],picker["locked"] as? Bool == false,
              let options=picker["options"] as? [[String:Any]],
              let selected=options.first(where:{$0["selected"] as? Bool == true}),
              selected["name"] as? String==name,selected["preferred"] as? Bool==true,
              let modified=try? roster.resourceValues(forKeys:[.contentModificationDateKey]).contentModificationDate,
              let current=local(directory.appendingPathComponent("receiver.log"),limit:524288)
              else{return nil}
        let previous=local(directory.appendingPathComponent("receiver.previous.log"),limit:524288) ?? Data()
        return recover(lines:String(decoding:previous+current,as:UTF8.self),board:saved.id,
                       rosterSince:modified,now:Date())
    }

    private static func local(_ url:URL,limit:Int)->Data? {
        let fd=open(url.path,O_RDONLY|O_NOFOLLOW|O_NONBLOCK)
        guard fd>=0 else{return nil}
        let file=FileHandle(fileDescriptor:fd,closeOnDealloc:true)
        defer {try? file.close()}
        var info=stat()
        guard fstat(fd,&info)==0,info.st_uid==geteuid(),info.st_mode & S_IFMT==S_IFREG,
              info.st_mode & 0o022==0,info.st_size>0,info.st_size<=limit,
              let data=try? file.read(upToCount:limit+1),data.count==info.st_size else{return nil}
        return data
    }

    static func recover(lines:String,board:String,rosterSince:Date,now:Date) -> Self? {
        let clock=ISO8601DateFormatter()
        var connected=false, recording=false, candidate:Self?, pass:WandPinLearning?
        var start:Date?, spare:[UInt32]?
        for line in lines.split(separator:"\n") {
            let entry=line.split(separator:" ",maxSplits:1)
            guard entry.count==2 else{continue}
            let m=entry[1]
            // Dictation belongs to the Mac, not the radio link. It can start
            // before the Wand connects and stay on through a reconnect.
            if m.hasPrefix("RECORDING_STATE ") {recording=m=="RECORDING_STATE true";continue}
            if m.hasPrefix("STARTED ") || m.hasPrefix("DIAGNOSTIC_LINES_DROPPED ") {
                connected=false;recording=false;pass=nil;candidate=nil;continue
            }
            if m.hasPrefix("SENSE_CONNECTED ") {
                connected=m.hasPrefix("SENSE_CONNECTED Bluetooth wand-sense-31 ") &&
                    (clock.date(from:String(entry[0])).map{$0>rosterSince && $0<=now} ?? false)
                // The same Wand can sleep or drop its link after the setup.
                // This process only ever joined the saved radio identity, so
                // that reconnect changes nothing. Any other session does.
                pass=nil
                if !connected {candidate=nil}
                continue
            }
            if m.hasPrefix("SENSE_DISCONNECTED ") {connected=false;pass=nil;continue}
            guard connected else{continue}
            if m=="BUTTON_CHECK started" {
                start=clock.date(from:String(entry[0]))
                spare=nil
                pass=WandPinLearning(upper:[])
                pass?.acknowledge("learn-")
                continue
            }
            if m.hasPrefix("BUTTON_CHECK ") {
                defer {pass=nil}
                // An empty retry is harmless. Later physical progress or a
                // deliberate cancellation always supersedes the earlier draft.
                if m != "BUTTON_CHECK timedOut" {candidate=nil;continue}
                guard let check=pass,!check.pins.isEmpty else{continue}
                candidate=nil
                guard recording, let began=start,let end=clock.date(from:String(entry[0])),
                      (179...185).contains(end.timeIntervalSince(began)),
                      (0...14400).contains(now.timeIntervalSince(end)),
                      let complete=check.pendingReview() else{continue}
                candidate=Self(board:board,expires:end.addingTimeInterval(14400),draft:complete)
                continue
            }
            guard var check=pass,m.hasPrefix("SENSE_EVENT in ") else{continue}
            let sample=String(m.dropFirst("SENSE_EVENT ".count))
            let fields=sample.split(separator:" ")
            let rows=(0...10).compactMap{WandButtonCheck.reading(fields,pin:"D"+String($0))}
            // Unusable evidence ends this attempt. It must not also hide a
            // complete setup that comes later in the same log.
            guard fields.count==12,rows.count==11,let at=clock.date(from:String(entry[0])),
                  let start,at>=start else{pass=nil;candidate=nil;continue}
            // The touch discovery changes all other inputs from pull-down
            // to pull-up and zeros counters. Require that physical boundary.
            if let touch=check.pins.first,check.acknowledged=="learn-" {
                let others=(0...10).filter{$0 != touch}
                // A pull-down report can already be on its way when the board
                // is told to switch. Live setup ignored it, then waited for a
                // clear pad. Never learn from a report that it didn't use.
                if rows[touch].0==1 || others.allSatisfy({rows[$0].0==0}) {continue}
                guard others.allSatisfy({rows[$0].1==0}),
                      others.filter({rows[$0].0==0}).count==1 else{pass=nil;continue}
                check.acknowledge(check.expected)
            }
            check.observe(sample)
            if !check.pins.isEmpty {candidate=nil}
            pass=check
            // A fifth key pressed after all four roles means the setup also
            // expected top keys. Don't quietly drop them from the draft.
            if check.pins.count==check.order.count {
                let counts=(0...10).filter{!check.pins.contains($0)}.map{rows[$0].1}
                if let spare,spare != counts {pass=nil}
                else {spare=counts}
            }
        }
        return candidate
    }
}
