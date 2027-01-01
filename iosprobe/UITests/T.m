#import <XCTest/XCTest.h>
// several touches in one recorded event, so nothing waits for the app to settle between swipes
@interface NSObject (Priv)
- (id)initForTouchAtPoint:(CGPoint)p offset:(double)o;
- (void)moveToPoint:(CGPoint)p atOffset:(double)o;
- (void)liftUpAtOffset:(double)o;
- (id)initWithName:(NSString *)n interfaceOrientation:(NSInteger)o;
- (void)addPointerEventPath:(id)p;
- (id)eventSynthesizer;
- (void)synthesizeEvent:(id)e completion:(void (^)(BOOL, NSError *))c;
@end
@interface T : XCTestCase @end
@implementation T
- (void)mark:(NSString *)s {
  NSString *e = [s stringByAddingPercentEncodingWithAllowedCharacters:NSCharacterSet.URLPathAllowedCharacterSet];
  dispatch_semaphore_t d = dispatch_semaphore_create(0);
  [[NSURLSession.sharedSession dataTaskWithURL:[NSURL URLWithString:[@"http://localhost:8123/mark/" stringByAppendingString:e]] completionHandler:^(NSData *a, NSURLResponse *b, NSError *c) { dispatch_semaphore_signal(d); }] resume];
  dispatch_semaphore_wait(d, dispatch_time(DISPATCH_TIME_NOW, 5 * NSEC_PER_SEC));
}
// each item: start second, x, from y, to y, duration
- (void)play:(NSArray<NSArray<NSNumber *> *> *)l {
  id rec = [[NSClassFromString(@"XCSynthesizedEventRecord") alloc] initWithName:@"s" interfaceOrientation:1];
  for (NSArray<NSNumber *> *i in l) {
    double t = i[0].doubleValue, x = i[1].doubleValue, a = i[2].doubleValue, b = i[3].doubleValue, d = i[4].doubleValue;
    id p = [[NSClassFromString(@"XCPointerEventPath") alloc] initForTouchAtPoint:CGPointMake(x, a) offset:t];
    for (int k = 1; k <= 8; k++) [p moveToPoint:CGPointMake(x, a + (b - a) * k / 8) atOffset:t + d * k / 8];
    [p liftUpAtOffset:t + d + 0.01]; [rec addPointerEventPath:p];
  }
  XCTestExpectation *e = [self expectationWithDescription:@"played"];
  [[XCUIDevice.sharedDevice eventSynthesizer] synthesizeEvent:rec completion:^(BOOL ok, NSError *err) { if (!ok) NSLog(@"PROBE synth error %@", err); [e fulfill]; }];
  [self waitForExpectations:@[e] timeout:60];
}
- (void)testIt {
  XCUIApplication *app = [XCUIApplication new];
  NSString *ins = NSProcessInfo.processInfo.environment[@"INS"];
  for (NSString *v in @[@"old", @"live", @"fix"]) for (NSString *s in @[@"seed", @"open, middle 1", @"open, middle 2", @"open, middle 3", @"open, pulls then up", @"settled, pulls then up", @"settled, mixed", @"settled, side column", @"settled, menu bar then middle", @"sideways row"]) {
    if ([v isEqual:@"old"] && ([s containsString:@"middle 2"] || [s containsString:@"middle 3"] || [s hasPrefix:@"sideways"])) continue;
    NSMutableDictionary *env = [@{@"U": [NSString stringWithFormat:@"http://localhost:8123/v/%@/60/%@", v, [s hasPrefix:@"sideways"] ? @"#hz" : @""]} mutableCopy]; if (ins.length) env[@"INS"] = ins;
    app.launchEnvironment = env; [app launch]; sleep(1);
    CGSize z = app.frame.size; double W = z.width, H = z.height;
    [self mark:[NSString stringWithFormat:@"%@ | %@ | %.0fx%.0f", v, s, W, H]];
    NSMutableArray *l = [NSMutableArray array]; double t = 0;
    [l addObject:@[@0.0, @(W / 3), @350, @350, @0.05]];
    if ([s isEqual:@"seed"]) { [self play:l]; sleep(5); continue; }
    if ([s hasPrefix:@"open"]) t = 0.6; else { [self play:l]; [l removeAllObjects]; sleep(4); }
    double mid = W * 0.4, side = W - 30, a = H * 0.65, b = H * 0.45;
    #define ADD(x, f, g, n, gap) for (int i = 0; i < n; i++) { [l addObject:@[@(t), @(x), @(f), @(g), @0.1]]; t += gap; }
    if ([s containsString:@"open, middle"]) { for (int k = 0; k < 6; k++) { ADD(mid, a, b, 2, 0.3) ADD(mid, b, a, 2, 0.3) } }
    if ([s hasSuffix:@"pulls then up"]) { ADD(mid, b, a, 5, 0.22) ADD(mid, a, b, 2, 0.3) ADD(mid, b, a, 5, 0.22) ADD(mid, a, b, 2, 0.3) }
    if ([s hasSuffix:@"mixed"]) { for (int k = 0; k < 5; k++) { ADD(mid, a, b, 4, 0.2) ADD(mid, b, a, 4, 0.2) } }
    if ([s hasSuffix:@"side column"]) { ADD(side, a, b, 3, 0.45) ADD(side, b, a, 3, 0.45) ADD(mid, a, b, 2, 0.45) }
    if ([s containsString:@"menu bar"]) { ADD(mid, H - 45, H * 0.7, 4, 0.25) ADD(mid, b, a, 4, 0.25) ADD(mid, a, b, 2, 0.3) }
    if ([s hasPrefix:@"sideways"]) { [l addObject:@[@0.0, @(mid), @420, @420, @0.12]]; [self play:l]; XCUICoordinate *o = [app coordinateWithNormalizedOffset:CGVectorMake(0, 0)]; [[o coordinateWithOffset:CGVectorMake(W * 0.6, 420)] pressForDuration:0.02 thenDragToCoordinate:[o coordinateWithOffset:CGVectorMake(W * 0.2, 420)]]; sleep(2); continue; }
    [self play:l]; sleep(2);
  }
}
@end
