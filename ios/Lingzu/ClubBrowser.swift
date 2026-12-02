import SwiftUI
import UIKit
import WebKit

@MainActor
final class ClubBrowser: NSObject, ObservableObject, WKNavigationDelegate, WKUIDelegate {
    @Published private(set) var isLoading = false
    @Published private(set) var canGoBack = false
    @Published private(set) var failure: String?

    private var pendingSection: ClubSection?
    private var retryURL = ClubSection.training.url
    private var activeNavigation: WKNavigation?

    private let refresh = UIRefreshControl()
    private(set) lazy var webView: WKWebView = {
        let configuration = WKWebViewConfiguration()
        configuration.websiteDataStore = .default()
        configuration.allowsInlineMediaPlayback = true
        // The current server recognizes the final token for official mobile app sessions.
        configuration.applicationNameForUserAgent = "Lingzu-iOS/1.0 LingzuApp/1.0"

        let view = WKWebView(frame: .zero, configuration: configuration)
        view.navigationDelegate = self
        view.uiDelegate = self
        let background = UIColor(ClubColors.background)
        view.backgroundColor = background
        view.underPageBackgroundColor = background
        view.scrollView.alwaysBounceVertical = true
        view.scrollView.refreshControl = refresh
        refresh.addTarget(self, action: #selector(refreshPage), for: .valueChanged)
        return view
    }()

    func open(_ section: ClubSection) {
        // Preserve the login form and any autofill state when choosing another shortcut.
        if let url = webView.url, ClubSection.isSignIn(url), !isLoading, failure == nil {
            pendingSection = section
            return
        }
        if isLoading && pendingSection == section { return }
        if !isLoading && failure == nil && webView.url == section.url { return }
        pendingSection = section
        load(section.url)
    }

    func retry() {
        load(retryURL)
    }

    func goBack() {
        guard canGoBack else { return }
        activeNavigation = webView.goBack()
    }

    private func load(_ url: URL) {
        failure = nil
        isLoading = true
        retryURL = url
        activeNavigation = webView.load(URLRequest(url: url))
    }

    @objc private func refreshPage() {
        guard let url = webView.url else {
            retry()
            return
        }
        // Load the URL with GET so refresh never resubmits a training form.
        load(url)
    }

    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        guard let url = action.request.url else {
            decisionHandler(.cancel)
            return
        }
        if action.targetFrame?.isMainFrame == false {
            decisionHandler(.allow)
        } else if ClubSection.contains(url) {
            if action.request.httpMethod == "GET" { retryURL = url }
            if action.targetFrame == nil {
                decisionHandler(.cancel)
                activeNavigation = webView.load(action.request)
            } else {
                decisionHandler(.allow)
            }
        } else {
            decisionHandler(.cancel)
            if action.navigationType == .linkActivated, ["https", "http", "mailto", "tel"].contains(url.scheme ?? "") {
                UIApplication.shared.open(url)
            }
        }
    }

    func webView(_ webView: WKWebView, decidePolicyFor response: WKNavigationResponse,
                 decisionHandler: @escaping (WKNavigationResponsePolicy) -> Void) {
        if response.isForMainFrame, let response = response.response as? HTTPURLResponse,
           response.statusCode >= 500 {
            showFailure("球队网站暂时不可用")
            decisionHandler(.cancel)
        } else {
            decisionHandler(.allow)
        }
    }

    func webView(_ webView: WKWebView, didStartProvisionalNavigation navigation: WKNavigation!) {
        activeNavigation = navigation
        isLoading = true
        failure = nil
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        guard activeNavigation === navigation else { return }
        activeNavigation = nil
        isLoading = false
        refresh.endRefreshing()
        guard let url = webView.url else { return }
        canGoBack = !ClubSection.isSignIn(url)
            && webView.backForwardList.backItem.map { !ClubSection.isSignIn($0.url) } == true
        // The website redirects successful sign-ins to its training homepage.
        if let requested = pendingSection, !ClubSection.isSignIn(url) {
            pendingSection = nil
            if url.path == ClubSection.training.url.path && requested != .training {
                load(requested.url)
            }
        }
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        navigationFailed(navigation, error: error)
    }

    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
        navigationFailed(navigation, error: error)
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        showFailure("网页需要重新载入")
    }

    private func navigationFailed(_ navigation: WKNavigation?, error: Error) {
        guard activeNavigation === navigation else { return }
        if (error as NSError).code == NSURLErrorCancelled {
            activeNavigation = nil
            isLoading = false
            refresh.endRefreshing()
        } else {
            showFailure("暂时无法连接球队网站")
        }
    }

    private func showFailure(_ message: String) {
        activeNavigation = nil
        isLoading = false
        failure = message
        refresh.endRefreshing()
    }

    func webView(_ webView: WKWebView, runJavaScriptAlertPanelWithMessage message: String,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping () -> Void) {
        guard let presenter = dialogPresenter(for: frame) else {
            completionHandler()
            return
        }
        let alert = UIAlertController(title: "岭足官网", message: message, preferredStyle: .alert)
        alert.addAction(UIAlertAction(title: "好", style: .default) { _ in completionHandler() })
        presenter.present(alert, animated: true)
    }

    func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (Bool) -> Void) {
        guard let presenter = dialogPresenter(for: frame) else {
            completionHandler(false)
            return
        }
        let alert = UIAlertController(title: "岭足官网", message: message, preferredStyle: .alert)
        alert.addAction(UIAlertAction(title: "取消", style: .cancel) { _ in completionHandler(false) })
        alert.addAction(UIAlertAction(title: "确定", style: .default) { _ in completionHandler(true) })
        presenter.present(alert, animated: true)
    }

    private func dialogPresenter(for frame: WKFrameInfo) -> UIViewController? {
        guard frame.isMainFrame, let url = frame.request.url, ClubSection.contains(url),
              var controller = webView.window?.rootViewController else { return nil }
        while let presented = controller.presentedViewController { controller = presented }
        guard !controller.isBeingDismissed, !(controller is UIAlertController) else { return nil }
        return controller
    }
}
