import XCTest
final class T: XCTestCase {
  func testSwipes() {
    for v in ["old", "live", "fix"] {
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
      drag(0.5, 0.6, 0.3); sleep(1); say("middle"); top()
      drag(0.5, 0.93, 0.6); sleep(1); say("menu bar"); top()
      drag(0.88, 0.855, 0.5); sleep(1); say("plus"); top()
      app.buttons["Calendar"].firstMatch.tap(); sleep(1); say("tap on menu")
      // pull down at the top, then swipe up straight away
      drag(0.5, 0.35, 0.7); drag(0.5, 0.6, 0.3); sleep(1); say("pull down then middle"); top()
      drag(0.5, 0.93, 0.6); drag(0.5, 0.6, 0.3); sleep(1); say("menu bar then middle"); top()
      drag(0.5, 0.7, 0.2); sleep(1); drag(0.5, 0.6, 0.3); sleep(1); say("two in a row"); top()
      let a = XCTAttachment(screenshot: app.screenshot()); a.name = v; a.lifetime = .keepAlways; add(a)
      app.terminate()
    }
  }
}
