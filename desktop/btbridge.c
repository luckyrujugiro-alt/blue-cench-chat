// Blue Cench Bluetooth helper: moves raw bytes between Bluetooth (RFCOMM) and the desktop app.
// In:  scan | connect AA:BB:CC:DD:EE:FF | send ID BASE64 | close ID        Out: state, found, open, data, sent, closed, fail
// It knows nothing about messages: everything it carries is already encrypted by the app.
#ifdef _WIN32
#define WIN32_LEAN_AND_MEAN
#include <winsock2.h>
#include <ws2bth.h>
#include <windows.h>
#include <bluetoothapis.h>
typedef SOCKET sock; typedef HANDLE lock_t;
#define BAD INVALID_SOCKET
#define shut(s) (shutdown(s, 2), closesocket(s))
#else
#include <errno.h>
#include <pthread.h>
#include <signal.h>
#include <sys/socket.h>
#include <sys/time.h>
#include <unistd.h>
typedef int sock;
#define BAD (-1)
#define shut(s) (shutdown(s, 2), close(s))
#define AF_BTH 31
struct rc_addr { unsigned short fam; unsigned char b[6]; unsigned char ch; };
struct l2_addr { unsigned short fam; unsigned short psm; unsigned char b[6]; unsigned short cid; unsigned char type; };
#endif
#include <stdarg.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#define MAXC 64
#define CHANNEL 22
// b1c3ec4a-7a11-4e2f-9d6b-47474b43454e
static const unsigned char UUID[16] = {0xb1,0xc3,0xec,0x4a,0x7a,0x11,0x4e,0x2f,0x9d,0x6b,0x47,0x47,0x4b,0x43,0x45,0x4e};
static sock conns[MAXC]; static int serial[MAXC], next_id = 1;
#ifdef _WIN32
static CRITICAL_SECTION L, O;
#define LOCK(x) EnterCriticalSection(&x)
#define UNLOCK(x) LeaveCriticalSection(&x)
#define THREAD(f, a) CloseHandle(CreateThread(NULL, 0, f, a, 0, NULL))
#define RET DWORD WINAPI
#else
static pthread_mutex_t L = PTHREAD_MUTEX_INITIALIZER, O = PTHREAD_MUTEX_INITIALIZER;
#define LOCK(x) pthread_mutex_lock(&x)
#define UNLOCK(x) pthread_mutex_unlock(&x)
static void spawn(void *(*f)(void *), void *a) { pthread_t t; if (!pthread_create(&t, NULL, f, a)) pthread_detach(t); }
#define THREAD(f, a) spawn(f, a)
#define RET void *
#endif
static void say(const char *f, ...) { va_list a; va_start(a, f); LOCK(O); vprintf(f, a); putchar('\n'); fflush(stdout); UNLOCK(O); va_end(a); }
static const char B[] = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
static void enc64(const unsigned char *d, int n, char *o) { int i; for (i = 0; i < n; i += 3) { unsigned v = d[i] << 16 | (i + 1 < n ? d[i + 1] << 8 : 0) | (i + 2 < n ? d[i + 2] : 0); *o++ = B[v >> 18]; *o++ = B[v >> 12 & 63]; *o++ = i + 1 < n ? B[v >> 6 & 63] : '='; *o++ = i + 2 < n ? B[v & 63] : '='; } *o = 0; }
static int dec64(const char *s, unsigned char *o) { int n = 0, bits = 0; unsigned v = 0; for (; *s && *s != '='; s++) { const char *p = strchr(B, *s); if (!p) break; v = v << 6 | (unsigned)(p - B); bits += 6; if (bits >= 8) { bits -= 8; o[n++] = v >> bits & 255; } } return n; }
struct arg { sock s; char addr[20]; int out; int slot; int id; };
static RET reader(void *p) {
  struct arg *a = p; unsigned char *b = malloc(16384); char *t = malloc(24000); int n;
  while ((n = recv(a->s, (char *)b, 16384, 0)) > 0) { enc64(b, n, t); say("data %d %s", a->id, t); }
  LOCK(L); if (serial[a->slot] == a->id) { serial[a->slot] = 0; shut(a->s); } UNLOCK(L);
  say("closed %d", a->id); free(b); free(t); free(a); return 0;
}
static void take(sock s, const char *addr, int out) {
  struct arg *a = calloc(1, sizeof *a); int i; LOCK(L); for (i = 0; i < MAXC && serial[i]; i++); if (i == MAXC) { UNLOCK(L); shut(s); free(a); return; }
  conns[i] = s; serial[i] = next_id++; a->s = s; a->slot = i; a->id = serial[i]; a->out = out; snprintf(a->addr, sizeof a->addr, "%s", addr); UNLOCK(L);
  say("open %d %s %s", a->id, addr, out ? "out" : "in"); THREAD(reader, a);
}
static int parse(const char *s, unsigned char *m) { unsigned x[6]; int i; if (sscanf(s, "%x:%x:%x:%x:%x:%x", x, x + 1, x + 2, x + 3, x + 4, x + 5) != 6) return 0; for (i = 0; i < 6; i++) m[i] = (unsigned char)x[i]; return 1; }

#ifdef _WIN32
static GUID guid(void) { GUID g; g.Data1 = 0xb1c3ec4a; g.Data2 = 0x7a11; g.Data3 = 0x4e2f; memcpy(g.Data4, UUID + 8, 8); return g; }
static void text(BTH_ADDR a, char *o) { sprintf(o, "%02X:%02X:%02X:%02X:%02X:%02X", (int)(a >> 40 & 255), (int)(a >> 32 & 255), (int)(a >> 24 & 255), (int)(a >> 16 & 255), (int)(a >> 8 & 255), (int)(a & 255)); }
static RET listener(void *p) {
  (void)p;
  for (;; Sleep(8000)) { // keeps trying, so Bluetooth can be switched on later
    SOCKADDR_BTH a; int n = sizeof a; sock s = socket(AF_BTH, SOCK_STREAM, BTHPROTO_RFCOMM); WSAQUERYSETW q; CSADDR_INFO c; GUID g = guid();
    if (s == BAD) { say("state off"); continue; }
    memset(&a, 0, sizeof a); a.addressFamily = AF_BTH; a.port = BT_PORT_ANY;
    if (bind(s, (SOCKADDR *)&a, sizeof a) || getsockname(s, (SOCKADDR *)&a, &n) || listen(s, 8)) { say("state off"); closesocket(s); continue; }
    memset(&q, 0, sizeof q); memset(&c, 0, sizeof c); c.LocalAddr.lpSockaddr = (SOCKADDR *)&a; c.LocalAddr.iSockaddrLength = sizeof a; c.RemoteAddr = c.LocalAddr; c.iSocketType = SOCK_STREAM; c.iProtocol = BTHPROTO_RFCOMM;
    q.dwSize = sizeof q; q.lpszServiceInstanceName = L"Blue Cench"; q.lpServiceClassId = &g; q.dwNameSpace = NS_BTH; q.dwNumberOfCsAddrs = 1; q.lpcsaBuffer = &c;
    if (WSASetServiceW(&q, RNRSERVICE_REGISTER, 0)) { say("state off"); closesocket(s); continue; }
    say("state on");
    for (;;) { SOCKADDR_BTH r; int m = sizeof r; char t[20]; sock k = accept(s, (SOCKADDR *)&r, &m); if (k == BAD) break; text(r.btAddr, t); take(k, t, 0); }
    closesocket(s); say("state off");
  }
}
static RET scan(void *p) {
  BLUETOOTH_DEVICE_SEARCH_PARAMS q; BLUETOOTH_DEVICE_INFO d; HBLUETOOTH_DEVICE_FIND f; int pass; (void)p;
  for (pass = 0; pass < 2; pass++) { // first the known devices at once, then the ones around
    memset(&q, 0, sizeof q); q.dwSize = sizeof q; q.fReturnAuthenticated = q.fReturnRemembered = q.fReturnConnected = 1; q.fReturnUnknown = pass; q.fIssueInquiry = pass; q.cTimeoutMultiplier = 6; memset(&d, 0, sizeof d); d.dwSize = sizeof d;
    f = BluetoothFindFirstDevice(&q, &d);
    if (f) { do { char t[20], n[800]; text(d.Address.ullLong, t); n[0] = 0; WideCharToMultiByte(CP_UTF8, 0, d.szName, -1, n, sizeof n, NULL, NULL); say("found %s %d %s", t, d.fAuthenticated ? 1 : 0, n); d.dwSize = sizeof d; } while (BluetoothFindNextDevice(f, &d)); BluetoothFindDeviceClose(f); }
  }
  say("scanned"); return 0;
}
static RET dial(void *p) {
  char *addr = p; unsigned char m[6]; SOCKADDR_BTH a; sock s; int i; memset(&a, 0, sizeof a); a.addressFamily = AF_BTH; a.serviceClassId = guid();
  if (!parse(addr, m)) { say("fail %s", addr); free(addr); return 0; } for (i = 0; i < 6; i++) a.btAddr = a.btAddr << 8 | m[i];
  s = socket(AF_BTH, SOCK_STREAM, BTHPROTO_RFCOMM); if (s != BAD && !connect(s, (SOCKADDR *)&a, sizeof a)) take(s, addr, 1);
  else { a.serviceClassId = (GUID){0}; a.port = CHANNEL; if (s != BAD) closesocket(s); s = socket(AF_BTH, SOCK_STREAM, BTHPROTO_RFCOMM); if (s != BAD && !connect(s, (SOCKADDR *)&a, sizeof a)) take(s, addr, 1); else { if (s != BAD) closesocket(s); say("fail %s", addr); } }
  free(addr); return 0;
}
#else
static void rev(const unsigned char *a, unsigned char *b) { int i; for (i = 0; i < 6; i++) b[i] = a[5 - i]; }
static RET listener(void *p) {
  (void)p;
  for (;; sleep(8)) {
    struct rc_addr a; sock s = socket(AF_BTH, SOCK_STREAM, 3); memset(&a, 0, sizeof a); a.fam = AF_BTH; a.ch = CHANNEL;
    if (s == BAD) { say("state off"); continue; } if (bind(s, (struct sockaddr *)&a, sizeof a) || listen(s, 8)) { say("state off"); close(s); continue; }
    say("state on");
    for (;;) { struct rc_addr r; socklen_t n = sizeof r; unsigned char m[6]; char t[20]; sock k = accept(s, (struct sockaddr *)&r, &n); if (k == BAD) { if (errno == EINTR) continue; break; } rev(r.b, m); snprintf(t, sizeof t, "%02X:%02X:%02X:%02X:%02X:%02X", m[0], m[1], m[2], m[3], m[4], m[5]); take(k, t, 0); }
    close(s); say("state off");
  }
  return 0;
}
// Asks the other device (service discovery) which channel Blue Cench listens on.
static int channel(const unsigned char *m) {
  struct l2_addr a; unsigned char q[64], r[2048]; int n = 0, i, ch = 0; struct timeval tv = {6, 0}; sock s = socket(AF_BTH, SOCK_SEQPACKET, 0); if (s == BAD) return 0;
  memset(&a, 0, sizeof a); a.fam = AF_BTH; a.psm = 1; rev(m, a.b); setsockopt(s, SOL_SOCKET, SO_RCVTIMEO, &tv, sizeof tv); setsockopt(s, SOL_SOCKET, SO_SNDTIMEO, &tv, sizeof tv);
  if (!connect(s, (struct sockaddr *)&a, sizeof a)) {
    unsigned char *w = q; *w++ = 6; *w++ = 0; *w++ = 1; w += 2; *w++ = 0x35; *w++ = 17; *w++ = 0x1c; memcpy(w, UUID, 16); w += 16; *w++ = 4; *w++ = 0; *w++ = 0x35; *w++ = 3; *w++ = 0x09; *w++ = 0; *w++ = 4; *w++ = 0; n = (int)(w - q) - 5; q[3] = 0; q[4] = (unsigned char)n;
    if (send(s, q, n + 5, 0) > 0 && (n = recv(s, r, sizeof r, 0)) > 0) for (i = 0; i + 4 < n; i++) if (r[i] == 0x19 && r[i + 1] == 0 && r[i + 2] == 3 && r[i + 3] == 0x08) { ch = r[i + 4]; break; }
  }
  close(s); return ch;
}
static RET scan(void *p) { (void)p; say("scanned"); return 0; } // the app lists devices with bluetoothctl on Linux
static RET dial(void *p) {
  char *addr = p; unsigned char m[6]; struct rc_addr a; sock s; struct timeval tv = {12, 0}, zero = {0, 0}; int ch;
  if (!parse(addr, m)) { say("fail %s", addr); free(addr); return 0; } ch = channel(m); memset(&a, 0, sizeof a); a.fam = AF_BTH; rev(m, a.b); a.ch = ch ? ch : CHANNEL;
  s = socket(AF_BTH, SOCK_STREAM, 3); if (s != BAD) setsockopt(s, SOL_SOCKET, SO_SNDTIMEO, &tv, sizeof tv);
  if (s != BAD && !connect(s, (struct sockaddr *)&a, sizeof a)) { setsockopt(s, SOL_SOCKET, SO_SNDTIMEO, &zero, sizeof zero); take(s, addr, 1); } else { if (s != BAD) close(s); say("fail %s", addr); }
  free(addr); return 0;
}
#endif
struct out { int id; int n; unsigned char *d; };
static char *line(void) { size_t cap = 1 << 16, n = 0; char *b = malloc(cap); int c; while ((c = getchar()) != EOF && c != '\n') { if (n + 1 >= cap) { if (cap > (1u << 23)) { free(b); return NULL; } b = realloc(b, cap *= 2); } b[n++] = (char)c; } if (c == EOF && !n) { free(b); return NULL; } if (n && b[n - 1] == '\r') n--; b[n] = 0; return b; }
int main(void) {
  char *b;
#ifdef _WIN32
  WSADATA w; WSAStartup(MAKEWORD(2, 2), &w); InitializeCriticalSection(&L); InitializeCriticalSection(&O);
#else
  signal(SIGPIPE, SIG_IGN);
#endif
  THREAD(listener, NULL);
  while ((b = line())) {
    if (!strcmp(b, "scan")) THREAD(scan, NULL);
    else if (!strncmp(b, "connect ", 8)) THREAD(dial, strdup(b + 8));
    else if (!strncmp(b, "close ", 6)) { int id = atoi(b + 6), i; LOCK(L); for (i = 0; i < MAXC; i++) if (id && serial[i] == id) { serial[i] = 0; shut(conns[i]); } UNLOCK(L); }
    else if (!strncmp(b, "send ", 5)) { // one line at a time, so bytes keep their order
      int id = atoi(b + 5), i, n, o = 0; char *t = strchr(b + 5, ' '); sock s = BAD; unsigned char *d = malloc(strlen(b)); n = t ? dec64(t + 1, d) : 0;
      LOCK(L); for (i = 0; i < MAXC; i++) if (id && serial[i] == id) s = conns[i]; UNLOCK(L);
      while (s != BAD && o < n) { int k = send(s, (char *)d + o, n - o > 990 ? 990 : n - o, 0); if (k <= 0) { s = BAD; break; } o += k; }
      say(s == BAD ? "lost %d" : "sent %d", id); free(d);
    }
    free(b);
  }
  return 0;
}
