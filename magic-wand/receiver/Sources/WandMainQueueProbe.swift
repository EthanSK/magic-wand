import Foundation

/// Bounded diagnostic only: measures dispatch delay, never delays or buffers input.
/// A single outstanding ping prevents the probe itself creating a backlog.
final class WandMainQueueProbe {
    private let queue=DispatchQueue(label:"com.ethansk.wand.input-timing",qos:.userInteractive)
    private let available=DispatchSemaphore(value:1)
    private var timer:DispatchSourceTimer?
    private var maximum=0.0,reportedAt=ProcessInfo.processInfo.systemUptime
    init(duration:Double=60, enqueue: @escaping (@escaping () -> Void) -> Void = { DispatchQueue.main.async(execute: $0) }, report:@escaping (Double)->Void) {
        let end=ProcessInfo.processInfo.systemUptime+duration
        let timer=DispatchSource.makeTimerSource(queue:queue)
        self.timer=timer
        timer.schedule(deadline:.now(),repeating:.milliseconds(20))
        timer.setEventHandler { [weak self] in
            guard let self else{return}
            let sent=ProcessInfo.processInfo.systemUptime
            guard sent<end else {self.timer?.cancel();self.timer=nil;return}
            guard self.available.wait(timeout:.now()) == .success else{return}
            enqueue { [weak self] in
                guard let self else{return}
                let now=ProcessInfo.processInfo.systemUptime
                self.maximum=max(self.maximum,now-sent)
                self.available.signal()
                if now-self.reportedAt>=5 {
                    report(self.maximum);self.maximum=0;self.reportedAt=now
                }
            }
        }
        timer.resume()
    }
    deinit {timer?.cancel()}
}
