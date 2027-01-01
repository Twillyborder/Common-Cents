import SwiftUI
import WebKit
// full-screen web view, like an app opened from the home screen. GO loads the page, so a run of touches can start right as it opens
final class VC: UIViewController {
  let w = WKWebView()
  override func viewDidLoad() {
    if let r = ProcessInfo.processInfo.environment["INS"], let n = Double(r) { additionalSafeAreaInsets = UIEdgeInsets(top: 0, left: 0, bottom: 0, right: n) }; w.frame = view.bounds; w.autoresizingMask = [.flexibleWidth, .flexibleHeight]; view.addSubview(w)
    let b = UIButton(type: .system); b.setTitle("GO", for: .normal); b.frame = CGRect(x: 0, y: 200, width: view.bounds.width, height: 300)
    b.addAction(UIAction { [weak self] _ in b.removeFromSuperview()
      self?.w.load(URLRequest(url: URL(string: ProcessInfo.processInfo.environment["U"]!)!)) }, for: .touchDown); view.addSubview(b) }
}
struct Web: UIViewControllerRepresentable {
  func makeUIViewController(context: Context) -> VC { VC() }
  func updateUIViewController(_ v: VC, context: Context) {}
}
@main struct A: App { var body: some Scene { WindowGroup { Web().ignoresSafeArea() } } }
