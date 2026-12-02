import Foundation

struct TrainingClock {
    private(set) var duration = 60
    private(set) var deadline: ContinuousClock.Instant?
    private var pausedRemaining: Duration = .seconds(60)

    func remaining(at instant: ContinuousClock.Instant = .now) -> Duration {
        guard let deadline else { return pausedRemaining }
        return max(.zero, instant.duration(to: deadline))
    }

    var isRunning: Bool { deadline != nil }

    mutating func choose(_ seconds: Int) {
        duration = seconds
        reset()
    }

    mutating func start(at instant: ContinuousClock.Instant = .now) {
        guard !isRunning else { return }
        if pausedRemaining == .zero { reset() }
        deadline = instant.advanced(by: pausedRemaining)
    }

    mutating func pause(at instant: ContinuousClock.Instant = .now) {
        pausedRemaining = remaining(at: instant)
        deadline = nil
    }

    mutating func reset() {
        deadline = nil
        pausedRemaining = .seconds(duration)
    }

    @discardableResult
    mutating func finishIfDue(at instant: ContinuousClock.Instant = .now) -> Bool {
        guard let deadline, deadline <= instant else { return false }
        pause(at: instant)
        return true
    }
}
