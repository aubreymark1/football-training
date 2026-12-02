import Foundation

enum ClubSection: String, Hashable {
    case training = "/football/"
    case freeTraining = "/football/free"
    case matches = "/football/matches"
    case chat = "/football/club-agent/"
    case moments = "/football/moments"
    case team = "/football/team"
    case account = "/football/account"

    static let host = "lingnanunited.site"

    var url: URL {
        URL(string: "https://\(Self.host)\(rawValue)")!
    }

    var title: String {
        switch self {
        case .training: "训练任务"
        case .freeTraining: "自主打卡"
        case .matches: "比赛中心"
        case .chat: "球队群聊"
        case .moments: "球队动态"
        case .team: "球队资料"
        case .account: "我的账号"
        }
    }

    static func contains(_ url: URL) -> Bool {
        guard url.scheme == "https", url.host == host,
              url.user == nil, url.password == nil,
              url.port == nil || url.port == 443 else { return false }
        return url.path == "/football" || url.path.hasPrefix("/football/")
    }

    static func isSignIn(_ url: URL) -> Bool {
        ["/football/login", "/football/join", "/football/reset-password"].contains(url.path)
    }
}
