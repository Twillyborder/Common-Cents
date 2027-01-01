import SwiftUI
import WebKit
// full-screen web view, like an app opened from the home screen
struct Web: UIViewRepresentable {
  func makeUIView(context: Context) -> WKWebView {
    let w = WKWebView(); w.scrollView.contentInsetAdjustmentBehavior = .never
    w.load(URLRequest(url: URL(string: ProcessInfo.processInfo.environment["U"]!)!)); return w }
  func updateUIView(_ v: WKWebView, context: Context) {}
}
@main struct A: App { var body: some Scene { WindowGroup { Web().ignoresSafeArea() } } }
