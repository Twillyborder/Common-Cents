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
  NSArray *go = @[@0.0, @200, @350, @350, @0.05];
  for (NSString *v in @[@"live", @"fix", @"contain"]) for (NSString *s in @[@"seed", @"open fast, swipe up", @"open slow, swipe up", @"open, down then up", @"pull down x3 then up", @"menu bar x4 then up", @"plus x4 then up", @"down/up quickly"]) {
    NSString *ms = [s containsString:@"slow"] ? @"3000" : @"60";
    app.launchEnvironment = @{@"U": [NSString stringWithFormat:@"http://localhost:8123/v/%@/%@/", v, ms]}; [app launch]; sleep(1);
    [self mark:[NSString stringWithFormat:@"%@ | %@", v, s]];
    NSMutableArray *l = [NSMutableArray array]; double t = 0;
    [l addObject:go];
    if ([s isEqual:@"seed"]) { [self play:l]; sleep(5); continue; }
    if ([s hasPrefix:@"open"]) t = 0.35; else { [self play:l]; [l removeAllObjects]; sleep(5); }
    if ([s hasSuffix:@"swipe up"]) for (int i = 0; i < 22; i++) { [l addObject:@[@(t), @200, @620, @450, @0.12]]; t += 0.45; }
    if ([s isEqual:@"open, down then up"]) for (int i = 0; i < 22; i++) { [l addObject:i % 2 ? @[@(t), @200, @620, @450, @0.12] : @[@(t), @200, @350, @600, @0.12]]; t += 0.45; }
    if ([s hasPrefix:@"pull"]) { for (int i = 0; i < 3; i++) { [l addObject:@[@(t), @200, @350, @600, @0.12]]; t += 0.35; } }
    if ([s hasPrefix:@"menu"]) { for (int i = 0; i < 4; i++) { [l addObject:@[@(t), @200, @845, @650, @0.12]]; t += 0.35; } }
    if ([s hasPrefix:@"plus"]) { for (int i = 0; i < 4; i++) { [l addObject:@[@(t), @353, @747, @550, @0.12]]; t += 0.35; } }
    if ([s hasSuffix:@"then up"] && ![s hasPrefix:@"open"]) for (int i = 0; i < 14; i++) { [l addObject:@[@(t), @200, @620, @450, @0.12]]; t += 0.35; }
    if ([s hasPrefix:@"down/up"]) for (int i = 0; i < 24; i++) { [l addObject:i % 3 ? @[@(t), @200, @620, @560, @0.08] : @[@(t), @200, @400, @600, @0.08]]; t += 0.25; }
    [self play:l]; sleep(2);
  }
}
@end
