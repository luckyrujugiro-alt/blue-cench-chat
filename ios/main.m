// Blue Cench for iPhone and iPad. One page is stored in the app and works offline (nearby chat); a second one shows a Blue Cench server.
#import <UIKit/UIKit.h>
#import <WebKit/WebKit.h>
#import <AVFoundation/AVFoundation.h>
#import <CommonCrypto/CommonDigest.h>
#import <MultipeerConnectivity/MultipeerConnectivity.h>
#import <UserNotifications/UserNotifications.h>
#include "net.h"

static NSString *const HOME = @"bluecench-app"; // answered from inside the app, never from the network
@class Main;
static __weak Main *shared;

// ---------- iPhone to iPhone without any Wi-Fi network (Apple's own peer-to-peer Wi-Fi) ----------
@interface Direct : NSObject <MCNearbyServiceAdvertiserDelegate, MCNearbyServiceBrowserDelegate, MCSessionDelegate>
@property (copy) void (^emit)(NSDictionary *);
- (void)start:(NSString *)name ident:(NSString *)ident;
- (void)stop;
- (BOOL)connect:(NSString *)addr;
- (BOOL)send:(NSString *)conn data:(NSData *)data;
- (void)close:(NSString *)conn;
@end

@interface Main : UIViewController <WKScriptMessageHandler, WKURLSchemeHandler, WKNavigationDelegate, WKUIDelegate, UNUserNotificationCenterDelegate>
@property (strong) WKWebView *home, *web;
@property (strong) Direct *direct;
@property (strong) dispatch_queue_t work, order;
@property (copy) NSString *server;
- (void)event:(NSString *)json;
@end

static NSString *json(id v) { NSData *d = [NSJSONSerialization dataWithJSONObject:@[v ?: [NSNull null]] options:0 error:nil]; NSString *s = [[NSString alloc] initWithData:d encoding:NSUTF8StringEncoding]; return [s substringWithRange:NSMakeRange(1, s.length - 2)]; }
static void onNet(const char *j) { NSString *s = [NSString stringWithUTF8String:j]; if (s) [shared event:s]; }

@implementation Direct { MCPeerID *_me; NSString *_ident; MCNearbyServiceAdvertiser *_ad; MCNearbyServiceBrowser *_look; NSMutableDictionary<NSString *, MCPeerID *> *_found; NSMutableDictionary<NSString *, MCSession *> *_open; NSMutableSet<MCSession *> *_all; NSMutableDictionary<NSValue *, NSString *> *_ids; NSMutableSet<NSValue *> *_mine; NSInteger _n; }
- (instancetype)init { if ((self = [super init])) { _found = [NSMutableDictionary new]; _open = [NSMutableDictionary new]; _all = [NSMutableSet new]; _ids = [NSMutableDictionary new]; _mine = [NSMutableSet new]; } return self; }
- (void)start:(NSString *)name ident:(NSString *)ident {
  [self stop]; _ident = ident; NSString *n = name; while ([n lengthOfBytesUsingEncoding:NSUTF8StringEncoding] > 60) n = [n substringToIndex:[n rangeOfComposedCharacterSequenceAtIndex:n.length - 1].location];
  _me = [[MCPeerID alloc] initWithDisplayName:n.length ? n : @"Blue Cench"];
  _ad = [[MCNearbyServiceAdvertiser alloc] initWithPeer:_me discoveryInfo:@{ @"id": ident } serviceType:@"bluecench"]; _ad.delegate = self; [_ad startAdvertisingPeer];
  _look = [[MCNearbyServiceBrowser alloc] initWithPeer:_me serviceType:@"bluecench"]; _look.delegate = self; [_look startBrowsingForPeers];
}
- (void)stop { [_ad stopAdvertisingPeer]; [_look stopBrowsingForPeers]; _ad = nil; _look = nil; NSSet *a; @synchronized (self) { a = [_all copy]; [_all removeAllObjects]; [_found removeAllObjects]; } for (MCSession *s in a) [s disconnect]; }
- (MCSession *)session { MCSession *s = [[MCSession alloc] initWithPeer:_me securityIdentity:nil encryptionPreference:MCEncryptionRequired]; s.delegate = self; @synchronized (self) { [_all addObject:s]; } return s; }
- (BOOL)connect:(NSString *)addr { MCPeerID *p; @synchronized (self) { p = _found[addr]; } if (!p || !_look) return NO; MCSession *s = [self session]; @synchronized (self) { [_mine addObject:[NSValue valueWithNonretainedObject:s]]; } [_look invitePeer:p toSession:s withContext:nil timeout:15]; return YES; }
- (BOOL)send:(NSString *)conn data:(NSData *)data { MCSession *s; @synchronized (self) { s = _open[conn]; } if (!s.connectedPeers.count) return NO; return [s sendData:data toPeers:s.connectedPeers withMode:MCSessionSendDataReliable error:nil]; }
- (void)close:(NSString *)conn { MCSession *s; @synchronized (self) { s = _open[conn]; } [s disconnect]; }
- (void)advertiser:(MCNearbyServiceAdvertiser *)a didReceiveInvitationFromPeer:(MCPeerID *)p withContext:(NSData *)c invitationHandler:(void (^)(BOOL, MCSession *))answer { answer(YES, [self session]); } // the page decides who may chat
- (void)browser:(MCNearbyServiceBrowser *)b foundPeer:(MCPeerID *)p withDiscoveryInfo:(NSDictionary<NSString *, NSString *> *)i {
  NSString *who = i[@"id"]; if (!who || [who isEqualToString:_ident]) return; NSString *addr = [@"mc:" stringByAppendingString:who]; @synchronized (self) { _found[addr] = p; }
  self.emit(@{ @"t": @"found", @"via": @"direct", @"addr": addr, @"name": p.displayName ?: @"", @"id": who });
}
- (void)browser:(MCNearbyServiceBrowser *)b lostPeer:(MCPeerID *)p { }
- (void)session:(MCSession *)s peer:(MCPeerID *)p didChangeState:(MCSessionState)st {
  NSValue *k = [NSValue valueWithNonretainedObject:s];
  if (st == MCSessionStateConnected) { NSString *c, *addr = p.displayName; BOOL mine; @synchronized (self) { c = [NSString stringWithFormat:@"d%ld", (long)++_n]; _open[c] = s; _ids[k] = c; mine = [_mine containsObject:k]; for (NSString *a in _found) if ([_found[a] isEqual:p]) addr = a; } self.emit(@{ @"t": @"open", @"conn": c, @"addr": addr, @"via": @"direct", @"out": @(mine) }); }
  else if (st == MCSessionStateNotConnected) { NSString *c; @synchronized (self) { c = _ids[k]; if (c) [_open removeObjectForKey:c]; [_ids removeObjectForKey:k]; [_mine removeObject:k]; [_all removeObject:s]; } if (c) self.emit(@{ @"t": @"closed", @"conn": c }); }
}
- (void)session:(MCSession *)s didReceiveData:(NSData *)d fromPeer:(MCPeerID *)p { NSString *c; @synchronized (self) { c = _ids[[NSValue valueWithNonretainedObject:s]]; } if (c) self.emit(@{ @"t": @"data", @"conn": c, @"data": [d base64EncodedStringWithOptions:0] }); }
- (void)session:(MCSession *)s didReceiveStream:(NSInputStream *)i withName:(NSString *)n fromPeer:(MCPeerID *)p { }
- (void)session:(MCSession *)s didStartReceivingResourceWithName:(NSString *)n fromPeer:(MCPeerID *)p withProgress:(NSProgress *)g { }
- (void)session:(MCSession *)s didFinishReceivingResourceWithName:(NSString *)n fromPeer:(MCPeerID *)p atURL:(NSURL *)u withError:(NSError *)e { }
- (void)session:(MCSession *)s didReceiveCertificate:(NSArray *)c fromPeer:(MCPeerID *)p certificateHandler:(void (^)(BOOL))ok { ok(YES); }
@end

@implementation Main
- (void)viewDidLoad {
  [super viewDidLoad]; shared = self; self.server = @""; self.view.backgroundColor = [UIColor colorWithRed:4 / 255.0 green:7 / 255.0 blue:13 / 255.0 alpha:1];
  self.work = dispatch_queue_create("bc.work", DISPATCH_QUEUE_CONCURRENT); self.order = dispatch_queue_create("bc.order", DISPATCH_QUEUE_SERIAL);
  self.direct = [Direct new]; __weak Main *me = self; self.direct.emit = ^(NSDictionary *e) { [me event:json(e)]; };
  [UNUserNotificationCenter currentNotificationCenter].delegate = self;
  self.home = [self page:YES]; [self.home loadRequest:[NSURLRequest requestWithURL:[NSURL URLWithString:[HOME stringByAppendingString:@"://app/index.html"]]]];
}
- (UIStatusBarStyle)preferredStatusBarStyle { return UIStatusBarStyleLightContent; }
- (WKWebView *)page:(BOOL)own {
  WKWebViewConfiguration *c = [WKWebViewConfiguration new]; c.allowsInlineMediaPlayback = YES; c.mediaTypesRequiringUserActionForPlayback = WKAudiovisualMediaTypeNone; c.applicationNameForUserAgent = @"BlueCenchApp/3.2 iOS";
  if (own) { [c setURLSchemeHandler:self forURLScheme:HOME]; [c.userContentController addScriptMessageHandler:self name:@"bc"]; } // only the page inside the app gets this
  WKWebView *v = [[WKWebView alloc] initWithFrame:self.view.bounds configuration:c]; v.autoresizingMask = UIViewAutoresizingFlexibleWidth | UIViewAutoresizingFlexibleHeight; v.navigationDelegate = self; v.UIDelegate = self; v.opaque = NO; v.backgroundColor = self.view.backgroundColor; v.scrollView.backgroundColor = self.view.backgroundColor;
  v.scrollView.contentInsetAdjustmentBehavior = UIScrollViewContentInsetAdjustmentNever; v.allowsBackForwardNavigationGestures = !own; [self.view addSubview:v]; return v;
}
// ---------- the page stored in the app ----------
- (void)webView:(WKWebView *)v startURLSchemeTask:(id<WKURLSchemeTask>)t {
  NSURL *u = t.request.URL; NSString *p = u.path.length > 1 ? [u.path substringFromIndex:1] : @"index.html"; NSString *root = [[NSBundle mainBundle].resourcePath stringByAppendingPathComponent:@"assets"], *x = p.pathExtension;
  NSData *d = [p containsString:@".."] ? nil : [NSData dataWithContentsOfFile:[root stringByAppendingPathComponent:p]];
  NSDictionary *types = @{ @"html": @"text/html; charset=utf-8", @"js": @"text/javascript; charset=utf-8", @"css": @"text/css; charset=utf-8", @"json": @"application/json", @"svg": @"image/svg+xml", @"woff2": @"font/woff2" };
  NSHTTPURLResponse *r = [[NSHTTPURLResponse alloc] initWithURL:u statusCode:d ? 200 : 404 HTTPVersion:@"HTTP/1.1" headerFields:@{ @"Content-Type": types[x] ?: @"application/octet-stream", @"Content-Length": [NSString stringWithFormat:@"%lu", (unsigned long)d.length], @"Cache-Control": @"no-store" }];
  [t didReceiveResponse:r]; [t didReceiveData:d ?: [NSData data]]; [t didFinish];
}
- (void)webView:(WKWebView *)v stopURLSchemeTask:(id<WKURLSchemeTask>)t { }
// ---------- links, camera and microphone, dialogs ----------
- (NSString *)originOf:(NSURL *)u { return [NSString stringWithFormat:@"%@://%@%@", u.scheme.lowercaseString, u.host.lowercaseString, u.port ? [@":" stringByAppendingString:u.port.stringValue] : @""]; }
- (void)webView:(WKWebView *)v decidePolicyForNavigationAction:(WKNavigationAction *)a decisionHandler:(void (^)(WKNavigationActionPolicy))ok {
  NSURL *u = a.request.URL; NSString *s = u.scheme.lowercaseString; BOOL own = v == self.home;
  if ([s isEqualToString:@"bluecench"]) { ok(WKNavigationActionPolicyCancel); [self closeServer]; return; }
  if ([@[ @"about", @"blob", @"data" ] containsObject:s ?: @""]) { ok(WKNavigationActionPolicyAllow); return; }
  if (own ? [s isEqualToString:HOME] : [[self originOf:u] isEqualToString:self.server]) {
    if (!own && [u.query containsString:@"download"] && a.targetFrame) { ok(WKNavigationActionPolicyCancel); [self download:u]; return; }
    if (a.targetFrame) { ok(WKNavigationActionPolicyAllow); return; }
  }
  ok(WKNavigationActionPolicyCancel); if ([@[ @"http", @"https", @"mailto", @"tel" ] containsObject:s ?: @""]) [[UIApplication sharedApplication] openURL:u options:@{} completionHandler:nil];
}
- (void)webView:(WKWebView *)v requestMediaCapturePermissionForOrigin:(WKSecurityOrigin *)o initiatedByFrame:(WKFrameInfo *)f type:(WKMediaCaptureType)t decisionHandler:(void (^)(WKPermissionDecision))ok { ok(f.isMainFrame ? WKPermissionDecisionGrant : WKPermissionDecisionDeny); } // iOS itself still asks the person once
- (void)webViewWebContentProcessDidTerminate:(WKWebView *)v { [v reload]; }
- (void)webView:(WKWebView *)v didFailProvisionalNavigation:(WKNavigation *)n withError:(NSError *)e { if (v == self.web && e.code != NSURLErrorCancelled) { [self closeServer]; [self say:@"Cannot reach this Blue Cench" text:@"Check that it is running, and that you are on the same Wi-Fi or that the link is still active."]; } }
- (void)say:(NSString *)t text:(NSString *)m { UIAlertController *a = [UIAlertController alertControllerWithTitle:t message:m preferredStyle:UIAlertControllerStyleAlert]; [a addAction:[UIAlertAction actionWithTitle:@"OK" style:UIAlertActionStyleDefault handler:nil]]; [self show:a]; }
- (void)show:(UIViewController *)c { UIViewController *top = self; while (top.presentedViewController) top = top.presentedViewController; c.popoverPresentationController.sourceView = self.view; c.popoverPresentationController.sourceRect = CGRectMake(CGRectGetMidX(self.view.bounds), CGRectGetMaxY(self.view.bounds) - 80, 1, 1); [top presentViewController:c animated:YES completion:nil]; }
// ---------- a Blue Cench server ----------
- (void)openServer:(NSString *)origin { [self.web removeFromSuperview]; self.server = origin; self.web = [self page:NO]; self.home.hidden = YES; [self.web loadRequest:[NSURLRequest requestWithURL:[NSURL URLWithString:[origin stringByAppendingString:@"/"]]]]; }
- (void)closeServer { if (!self.web) return; [self.web stopLoading]; [self.web removeFromSuperview]; self.web = nil; self.server = @""; self.home.hidden = NO; }
// A computer at home has a home-made certificate. Ask once, remember it, and warn if it ever changes.
- (void)webView:(WKWebView *)v didReceiveAuthenticationChallenge:(NSURLAuthenticationChallenge *)c completionHandler:(void (^)(NSURLSessionAuthChallengeDisposition, NSURLCredential *))ok {
  SecTrustRef trust = c.protectionSpace.serverTrust; NSString *ip = c.protectionSpace.host;
  if (![c.protectionSpace.authenticationMethod isEqualToString:NSURLAuthenticationMethodServerTrust] || !trust || SecTrustEvaluateWithError(trust, NULL) || ![ip rangeOfString:@"^(10\\.|192\\.168\\.|172\\.(1[6-9]|2[0-9]|3[01])\\.|169\\.254\\.|100\\.)[0-9.]+$" options:NSRegularExpressionSearch].length) { ok(NSURLSessionAuthChallengePerformDefaultHandling, nil); return; }
  NSArray *chain = CFBridgingRelease(SecTrustCopyCertificateChain(trust)); if (!chain.count) { ok(NSURLSessionAuthChallengeCancelAuthenticationChallenge, nil); return; }
  NSData *d = CFBridgingRelease(SecCertificateCopyData((__bridge SecCertificateRef)chain[0])); unsigned char m[CC_SHA256_DIGEST_LENGTH]; CC_SHA256(d.bytes, (CC_LONG)d.length, m); NSMutableString *f = [NSMutableString new]; for (int i = 0; i < CC_SHA256_DIGEST_LENGTH; i++) [f appendFormat:@"%02X", m[i]];
  NSString *key = [NSString stringWithFormat:@"trust %@:%ld", ip, (long)c.protectionSpace.port], *was = [[NSUserDefaults standardUserDefaults] stringForKey:key]; NSURLCredential *yes = [NSURLCredential credentialForTrust:trust];
  if ([was isEqualToString:f]) { ok(NSURLSessionAuthChallengeUseCredential, yes); return; }
  UIAlertController *a = [UIAlertController alertControllerWithTitle:was ? [NSString stringWithFormat:@"The identity of %@ has changed", ip] : [NSString stringWithFormat:@"Connect to the Blue Cench at %@?", ip] message:[NSString stringWithFormat:@"%@\n\nCertificate: %@", was ? @"This happens after it was installed again, but it can also be someone else." : @"Continue only if you know whose computer this is.", [f substringToIndex:24]] preferredStyle:UIAlertControllerStyleAlert];
  [a addAction:[UIAlertAction actionWithTitle:@"Cancel" style:UIAlertActionStyleCancel handler:^(UIAlertAction *x) { ok(NSURLSessionAuthChallengeCancelAuthenticationChallenge, nil); [self closeServer]; }]];
  [a addAction:[UIAlertAction actionWithTitle:@"Connect" style:UIAlertActionStyleDefault handler:^(UIAlertAction *x) { [[NSUserDefaults standardUserDefaults] setObject:f forKey:key]; ok(NSURLSessionAuthChallengeUseCredential, yes); }]]; [self show:a];
}
- (void)download:(NSURL *)u { // read inside the page, so its own sign-in and certificate are used
  [self.web callAsyncJavaScript:@"const r = await fetch(u); if (!r.ok) throw new Error(); const n = /filename\\*?=(?:UTF-8'')?\"?([^\";]+)/i.exec(r.headers.get('content-disposition') || ''); const b = new Uint8Array(await r.arrayBuffer()); let s = ''; for (let i = 0; i < b.length; i += 32768) s += String.fromCharCode.apply(null, b.subarray(i, i + 32768)); return [n ? decodeURIComponent(n[1]) : 'file', btoa(s)];" arguments:@{ @"u": u.absoluteString } inFrame:nil inContentWorld:WKContentWorld.pageWorld completionHandler:^(id r, NSError *e) { if ([r isKindOfClass:[NSArray class]] && ((NSArray *)r).count == 2) [self share:r[0] data:[[NSData alloc] initWithBase64EncodedString:r[1] options:0]]; else [self say:@"This file cannot be saved" text:@"Try again in a moment."]; }];
}
- (void)share:(NSString *)name data:(NSData *)d {
  NSString *n = [[name componentsSeparatedByCharactersInSet:[NSCharacterSet characterSetWithCharactersInString:@"/\\:\n\r"]] componentsJoinedByString:@"_"]; NSURL *u = [[NSURL fileURLWithPath:NSTemporaryDirectory()] URLByAppendingPathComponent:n.length ? n : @"file"];
  if (![d writeToURL:u atomically:YES]) return; [self show:[[UIActivityViewController alloc] initWithActivityItems:@[ u ] applicationActivities:nil]];
}
// ---------- what the page inside the app may ask for ----------
- (void)event:(NSString *)j { dispatch_async(dispatch_get_main_queue(), ^{ [self.home evaluateJavaScript:[NSString stringWithFormat:@"window.bcnEvent&&bcnEvent(%@)", j] completionHandler:nil]; }); }
- (void)reply:(NSNumber *)n ok:(BOOL)ok value:(id)v { dispatch_async(dispatch_get_main_queue(), ^{ [self.home evaluateJavaScript:[NSString stringWithFormat:@"bcnReply(%ld,%@,%@)", (long)n.integerValue, ok ? @"true" : @"false", json(v)] completionHandler:nil]; }); }
- (void)userContentController:(WKUserContentController *)c didReceiveScriptMessage:(WKScriptMessage *)q {
  if (!q.frameInfo.isMainFrame || ![q.frameInfo.securityOrigin.protocol isEqualToString:HOME] || ![q.body isKindOfClass:[NSDictionary class]]) return;
  NSNumber *n = q.body[@"id"]; NSString *m = q.body[@"m"]; NSDictionary *a = [q.body[@"a"] isKindOfClass:[NSDictionary class]] ? q.body[@"a"] : @{}; if (![n isKindOfClass:[NSNumber class]] || ![m isKindOfClass:[NSString class]]) return;
  NSString *(^str)(NSString *) = ^NSString *(NSString *k) { return [a[k] isKindOfClass:[NSString class]] ? a[k] : @""; }; NSString *conn = str(@"conn"), *addr = str(@"addr"); void (^bad)(NSString *) = ^(NSString *t) { [self reply:n ok:NO value:t]; }; void (^good)(id) = ^(id v) { [self reply:n ok:YES value:v]; };
  if ([m isEqualToString:@"send"]) { dispatch_async(self.order, ^{ NSData *d = [[NSData alloc] initWithBase64EncodedString:str(@"data") options:0]; BOOL ok = d && ([conn hasPrefix:@"d"] ? [self.direct send:conn data:d] : bc_send([conn hasPrefix:@"w"] ? [conn substringFromIndex:1].intValue : 0, d.bytes, d.length)); if (ok) good(@YES); else bad(@"closed"); }); return; }
  if ([m isEqualToString:@"start"]) { [self.direct start:str(@"name") ident:str(@"id")]; dispatch_async(self.work, ^{ good(@(bc_start(onNet, 47474, NULL, NULL))); }); return; }
  if ([m isEqualToString:@"beacon"]) { NSData *d = [[NSData alloc] initWithBase64EncodedString:str(@"data") options:0]; if (d) bc_beacon(d.bytes, d.length); good(@YES); return; }
  if ([m isEqualToString:@"stop"]) { [self.direct stop]; dispatch_async(self.work, ^{ bc_stop(); good(@YES); }); return; }
  if ([m isEqualToString:@"scan"]) { bc_ask(); dispatch_after(dispatch_time(DISPATCH_TIME_NOW, 4 * NSEC_PER_SEC), dispatch_get_main_queue(), ^{ good(@YES); }); return; }
  if ([m isEqualToString:@"connect"]) { if ([addr hasPrefix:@"mc:"]) { if ([self.direct connect:addr]) good(@YES); else bad(@"That device is no longer in range."); return; } NSArray *p = [addr componentsSeparatedByString:@":"]; if (p.count != 2) { bad(@"That address is not valid."); return; } dispatch_async(self.work, ^{ if (bc_connect([p[0] UTF8String], [p[1] intValue])) good(@YES); else bad(@"That device did not answer."); }); return; }
  if ([m isEqualToString:@"close"]) { if ([conn hasPrefix:@"d"]) [self.direct close:conn]; else if ([conn hasPrefix:@"w"]) bc_close([conn substringFromIndex:1].intValue); good(@YES); return; }
  UNUserNotificationCenter *u = [UNUserNotificationCenter currentNotificationCenter];
  if ([m isEqualToString:@"perms"]) { [u getNotificationSettingsWithCompletionHandler:^(UNNotificationSettings *s) { good(@{ @"bluetooth": @"granted", @"notifications": s.authorizationStatus == UNAuthorizationStatusAuthorized ? @"granted" : s.authorizationStatus == UNAuthorizationStatusDenied ? @"denied" : @"prompt" }); }]; return; }
  if ([m isEqualToString:@"ask"]) { if ([str(@"what") isEqualToString:@"notifications"]) [u requestAuthorizationWithOptions:UNAuthorizationOptionAlert | UNAuthorizationOptionSound completionHandler:^(BOOL y, NSError *e) { good(@(y)); }]; else good(@YES); return; }
  if ([m isEqualToString:@"notify"]) { UNMutableNotificationContent *t = [UNMutableNotificationContent new]; t.title = str(@"title"); t.body = str(@"text"); t.sound = [UNNotificationSound defaultSound]; [u addNotificationRequest:[UNNotificationRequest requestWithIdentifier:[NSUUID UUID].UUIDString content:t trigger:nil] withCompletionHandler:nil]; good(@YES); return; }
  if ([m isEqualToString:@"save"]) { NSData *d = [[NSData alloc] initWithBase64EncodedString:str(@"data") options:0]; if (!d) { bad(@"This file cannot be saved."); return; } [self share:str(@"name") data:d]; good(@YES); return; }
  if ([m isEqualToString:@"openServer"]) { NSURL *w = [NSURL URLWithString:str(@"url")]; if (!w.host || ![@[ @"http", @"https" ] containsObject:w.scheme.lowercaseString ?: @""]) { bad(@"That address is not valid."); return; } [self openServer:[self originOf:w]]; good(@YES); return; }
  bad(@"Unknown request.");
}
@end

@interface App : UIResponder <UIApplicationDelegate>
@property (strong, nonatomic) UIWindow *window;
@end
@implementation App
- (BOOL)application:(UIApplication *)a didFinishLaunchingWithOptions:(NSDictionary *)o {
  [[AVAudioSession sharedInstance] setCategory:AVAudioSessionCategoryPlayAndRecord mode:AVAudioSessionModeDefault options:AVAudioSessionCategoryOptionDefaultToSpeaker | AVAudioSessionCategoryOptionAllowBluetoothA2DP | AVAudioSessionCategoryOptionMixWithOthers error:nil];
  self.window = [[UIWindow alloc] initWithFrame:[UIScreen mainScreen].bounds]; self.window.rootViewController = [Main new]; [self.window makeKeyAndVisible]; return YES;
}
@end
int main(int c, char *v[]) { @autoreleasepool { return UIApplicationMain(c, v, nil, NSStringFromClass([App class])); } }
