import SwiftUI
import UIKit

@MainActor
struct ClubHome: View {
    @Environment(\.dynamicTypeSize) private var typeSize
    @Environment(\.scenePhase) private var scenePhase
    @StateObject private var browser = ClubBrowser()
    @State private var clock = TrainingClock()
    @State private var showTimer = false

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 24) {
                    masthead
                    trainingCard
                    shortcuts
                }
                .padding(.horizontal, 22)
                .padding(.vertical, 24)
                .frame(maxWidth: 660)
                .frame(maxWidth: .infinity)
            }
            .background(ClubColors.background.ignoresSafeArea())
            .toolbar(.hidden, for: .navigationBar)
            .navigationDestination(for: ClubSection.self) { section in
                ClubWebsite(section: section, browser: browser)
            }
        }
        .sheet(isPresented: $showTimer) {
            TrainingTimer(clock: $clock)
        }
        .task(id: clock.deadline) {
            guard let deadline = clock.deadline else { return }
            do {
                try await Task.sleep(until: deadline, clock: .continuous)
                finishTimer()
            } catch {
                // Pausing or resetting cancels the scheduled completion.
            }
        }
        .onChange(of: scenePhase) { phase in
            if phase == .active { finishTimer() }
        }
    }

    private var masthead: some View {
        HStack(spacing: 12) {
            Image("ClubCrest")
                .resizable()
                .scaledToFit()
                .frame(width: 54, height: 54)
                .accessibilityHidden(true)
            VStack(alignment: .leading, spacing: 4) {
                Text("岭足").font(.title.bold())
                Text("LINGNAN UNITED")
                    .font(.caption2.weight(.semibold))
                    .tracking(1.7)
                    .foregroundStyle(.secondary)
                    .accessibilityHidden(true)
            }
            Spacer(minLength: 6)
            NavigationLink(value: ClubSection.account) {
                Image(systemName: "person.crop.circle")
                    .font(.title2)
                    .frame(width: 46, height: 46)
                    .background(ClubColors.panel, in: Circle())
            }
            .buttonStyle(.plain)
            .accessibilityLabel("我的账号")
        }
        .accessibilityElement(children: .contain)
    }

    private var trainingCard: some View {
        VStack(alignment: .leading, spacing: 17) {
            VStack(alignment: .leading, spacing: 6) {
                Text("训练打卡")
                    .font(.largeTitle.bold())
                    .accessibilityAddTraits(.isHeader)
                Text("查看球队任务，记录今天的训练。")
                    .font(.subheadline)
                    .foregroundStyle(.white.opacity(0.86))
                    .fixedSize(horizontal: false, vertical: true)
            }
            NavigationLink(value: ClubSection.training) {
                Label("查看训练任务", systemImage: "arrow.right")
                    .labelStyle(.clubAction)
                    .font(.subheadline.bold())
                    .padding(.horizontal, 16)
                    .padding(.vertical, 13)
                    .foregroundStyle(ClubColors.background)
                    .background(.white, in: RoundedRectangle(cornerRadius: 12))
            }
            .buttonStyle(.plain)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(24)
        .background {
            RoundedRectangle(cornerRadius: 24)
                .fill(LinearGradient(
                    colors: [ClubColors.crimson, Color(red: 0.27, green: 0.06, blue: 0.13)],
                    startPoint: .topLeading, endPoint: .bottomTrailing
                ))
        }
    }

    private var shortcuts: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text("常用入口")
                .font(.headline)
                .accessibilityAddTraits(.isHeader)
            LazyVGrid(
                columns: Array(repeating: GridItem(.flexible(), spacing: 12), count: typeSize.isAccessibilitySize ? 1 : 2),
                spacing: 12
            ) {
                shortcut(.freeTraining, icon: "figure.run")
                shortcut(.matches, icon: "soccerball")
                shortcut(.chat, icon: "bubble.left.and.bubble.right")
                Button {
                    showTimer = true
                } label: {
                    ShortcutTile(title: "训练计时", icon: "timer")
                }
                .buttonStyle(.plain)
                shortcut(.moments, icon: "photo.on.rectangle.angled")
                shortcut(.team, icon: "person.3")
            }
        }
    }

    private func shortcut(_ section: ClubSection, icon: String) -> some View {
        NavigationLink(value: section) {
            ShortcutTile(title: section.title, icon: icon)
        }
        .buttonStyle(.plain)
    }

    @MainActor
    private func finishTimer() {
        if clock.finishIfDue(), scenePhase == .active {
            UINotificationFeedbackGenerator().notificationOccurred(.success)
        }
    }
}

private struct ShortcutTile: View {
    let title: String
    let icon: String

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            Image(systemName: icon)
                .font(.title3)
                .foregroundStyle(ClubColors.rose)
                .accessibilityHidden(true)
            Text(title)
                .font(.subheadline.weight(.semibold))
                .fixedSize(horizontal: false, vertical: true)
        }
        .padding(16)
        .frame(maxWidth: .infinity, minHeight: 90, alignment: .leading)
        .background(ClubColors.panel, in: RoundedRectangle(cornerRadius: 16))
        .contentShape(RoundedRectangle(cornerRadius: 16))
    }
}

private struct ClubActionStyle: LabelStyle {
    func makeBody(configuration: Configuration) -> some View {
        HStack(spacing: 10) {
            configuration.title
            configuration.icon.accessibilityHidden(true)
        }
    }
}

private extension LabelStyle where Self == ClubActionStyle {
    static var clubAction: Self { ClubActionStyle() }
}
