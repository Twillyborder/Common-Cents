import XCTest
final class T: XCTestCase {
  func testSwipes() {
    for v in ["live", "fix"] {
      let app = XCUIApplication(); app.launchEnvironment["U"] = "http://localhost:8123/\(v)/probe.html"; app.launch()
      let r = app.staticTexts.matching(NSPredicate(format: "label BEGINSWITH 'POS '")).firstMatch
      XCTAssertTrue(r.waitForExistence(timeout: 60)); sleep(2)
      func pos() -> String { r.label }
      func drag(_ x: Double, _ a: Double, _ b: Double) {
        let s = app.coordinate(withNormalizedOffset: CGVector(dx: x, dy: a)), e = app.coordinate(withNormalizedOffset: CGVector(dx: x, dy: b))
        s.press(forDuration: 0.02, thenDragTo: e, withVelocity: .fast, thenHoldForDuration: 0) }
      func say(_ n: String) { print("PROBE \(v) | \(n) | \(pos())") }
      func top() { app.buttons["RESET"].firstMatch.tap(); sleep(1) }
      say("start")
      for x in [0.1, 0.5, 0.9] { for y in [0.92, 0.95, 0.975] { drag(x, y, y - 0.35); sleep(1); say("x\(x) y\(y)"); top() } }
      drag(0.88, 0.855, 0.5); sleep(1); say("plus"); top()
      drag(0.5, 0.6, 0.3); sleep(1); say("middle"); top()
      let a = XCTAttachment(screenshot: app.screenshot()); a.name = v; a.lifetime = .keepAlways; add(a)
      app.terminate()
    }
  }
}
