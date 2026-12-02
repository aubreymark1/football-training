import SwiftUI

@main
@MainActor
struct LingzuApp: App {
    var body: some Scene {
        WindowGroup {
            ClubHome()
                .preferredColorScheme(.dark)
                .tint(ClubColors.rose)
        }
    }
}

enum ClubColors {
    static let background = Color(red: 20 / 255, green: 20 / 255, blue: 22 / 255)
    static let panel = Color(red: 30 / 255, green: 30 / 255, blue: 34 / 255)
    static let rose = Color(red: 255 / 255, green: 116 / 255, blue: 136 / 255)
    static let crimson = Color(red: 155 / 255, green: 21 / 255, blue: 53 / 255)
}
