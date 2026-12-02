import SwiftUI
import WebKit

@MainActor
struct ClubWebsite: View {
    let section: ClubSection
    @ObservedObject var browser: ClubBrowser

    var body: some View {
        ZStack {
            WebsiteSurface(webView: browser.webView)
            if let failure = browser.failure {
                ContentUnavailableView {
                    Label(failure, systemImage: "wifi.exclamationmark")
                } description: {
                    Text("请检查网络，稍后再试。")
                } actions: {
                    Button("重新加载") { browser.retry() }
                        .buttonStyle(.borderedProminent)
                }
                .frame(maxWidth: .infinity, maxHeight: .infinity)
                .background(ClubColors.background)
            }
        }
        .overlay(alignment: .top) {
            if browser.isLoading && browser.failure == nil {
                ProgressView()
                    .progressViewStyle(.linear)
                    .accessibilityLabel("正在加载球队网站")
            }
        }
        .navigationTitle(section.title)
        .navigationBarTitleDisplayMode(.inline)
        .toolbar(.visible, for: .navigationBar)
        .toolbar {
            ToolbarItem(placement: .topBarTrailing) {
                if browser.canGoBack && browser.failure == nil {
                    Button {
                        browser.goBack()
                    } label: {
                        Image(systemName: "arrow.uturn.backward")
                    }
                    .accessibilityLabel("网页后退")
                }
            }
        }
        .onAppear { browser.open(section) }
    }
}

private struct WebsiteSurface: UIViewRepresentable {
    let webView: WKWebView

    func makeUIView(context: Context) -> WKWebView { webView }

    func updateUIView(_ view: WKWebView, context: Context) {}
}
