import SwiftUI

struct TrainingTimer: View {
    @Environment(\.dismiss) private var dismiss
    @Environment(\.dynamicTypeSize) private var typeSize
    @Binding var clock: TrainingClock

    private let presets = [30, 60, 120, 180]

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 24) {
                    if clock.isRunning {
                        TimelineView(.periodic(from: .now, by: 0.25)) { _ in
                            clockFace
                        }
                    } else {
                        clockFace
                    }
                    VStack(alignment: .leading, spacing: 10) {
                        Text("计时时长")
                            .font(.subheadline.weight(.semibold))
                        presetButtons
                    }
                    controls
                }
                .padding(24)
                .frame(maxWidth: 490)
                .frame(maxWidth: .infinity)
            }
            .background(ClubColors.background.ignoresSafeArea())
            .navigationTitle("训练计时")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .confirmationAction) {
                    Button("关闭") { dismiss() }
                }
            }
        }
    }

    private var clockFace: some View {
        let components = clock.remaining().components
        let remaining = Double(components.seconds) + Double(components.attoseconds) / 1e18
        let seconds = Int(ceil(remaining))
        return VStack(spacing: 8) {
            Text(String(format: "%02d:%02d", seconds / 60, seconds % 60))
                .font(.system(size: 58, weight: .semibold, design: .monospaced))
                .minimumScaleFactor(0.55)
                .lineLimit(1)
                .accessibilityLabel("剩余 \(seconds / 60) 分 \(seconds % 60) 秒")
            Text(seconds == 0 ? "计时结束" : (clock.isRunning ? "计时中" : "剩余时间"))
                .font(.subheadline)
                .foregroundStyle(.secondary)
            ProgressView(value: remaining, total: Double(clock.duration))
                .tint(ClubColors.rose)
                .padding(.top, 12)
                .accessibilityHidden(true)
        }
        .padding(22)
        .frame(maxWidth: .infinity, minHeight: 190)
        .background(ClubColors.panel, in: RoundedRectangle(cornerRadius: 24))
    }

    private var presetButtons: some View {
        LazyVGrid(columns: Array(repeating: GridItem(.flexible()), count: typeSize.isAccessibilitySize ? 2 : 4)) {
            ForEach(presets, id: \.self) { seconds in
                let title = seconds < 60 ? "\(seconds) 秒" : "\(seconds / 60) 分钟"
                Button {
                    clock.choose(seconds)
                } label: {
                    Text(title)
                        .font(.subheadline.weight(.semibold))
                        .frame(maxWidth: .infinity, minHeight: 44)
                        .background(
                            clock.duration == seconds ? ClubColors.crimson : ClubColors.panel,
                            in: RoundedRectangle(cornerRadius: 12)
                        )
                        .contentShape(RoundedRectangle(cornerRadius: 12))
                }
                .buttonStyle(.plain)
                .accessibilityAddTraits(clock.duration == seconds ? .isSelected : [])
            }
        }
        .disabled(clock.isRunning)
    }

    private var controls: some View {
        HStack(spacing: 12) {
            Button {
                if clock.isRunning { clock.pause() }
                else { clock.start() }
            } label: {
                Label(actionTitle, systemImage: clock.isRunning ? "pause.fill" : "play.fill")
                    .font(.headline)
                    .frame(maxWidth: .infinity)
                    .padding(.vertical, 14)
                    .contentShape(Rectangle())
            }
            .foregroundStyle(ClubColors.background)
            .background(ClubColors.rose, in: RoundedRectangle(cornerRadius: 14))
            .buttonStyle(.plain)
            Button {
                clock.reset()
            } label: {
                Image(systemName: "arrow.counterclockwise")
                    .font(.headline)
                    .frame(width: 52, height: 52)
                    .background(ClubColors.panel, in: RoundedRectangle(cornerRadius: 14))
            }
            .buttonStyle(.plain)
            .accessibilityLabel("重置计时")
        }
    }

    private var actionTitle: String {
        if clock.isRunning { return "暂停" }
        let remaining = clock.remaining()
        if remaining == .zero { return "再计一次" }
        return remaining == .seconds(clock.duration) ? "开始" : "继续"
    }
}
