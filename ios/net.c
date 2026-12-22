// iOS does not let an app shout to the whole network without a special permission from Apple. Asking one address at a time is allowed,
// so this asks every address of the network, and Blue Cench on the other side answers.
#include "net.h"
#include <arpa/inet.h>
#include <errno.h>
#include <fcntl.h>
#include <ifaddrs.h>
#include <net/if.h>
#include <netinet/in.h>
#include <netinet/tcp.h>
#include <poll.h>
#include <pthread.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/socket.h>
#include <sys/time.h>
#include <unistd.h>
#define MAXC 64
static pthread_mutex_t L = PTHREAD_MUTEX_INITIALIZER;
static struct { int fd, id; } conns[MAXC];
static int next_id = 1, udp = -1, tcp = -1, port, gen; // gen changes at every start and stop, so old threads end by themselves
static bc_event out; static char say[900]; static size_t say_n; static char only_ip[64], me_ip[64];
static struct in_addr known[64]; static int known_n;

char *bc_b64(const void *v, size_t n) {
  static const char B[] = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/"; const unsigned char *d = v; char *s = malloc((n + 2) / 3 * 4 + 1), *o = s; size_t i;
  for (i = 0; i < n; i += 3) { unsigned x = (unsigned)d[i] << 16 | (i + 1 < n ? (unsigned)d[i + 1] << 8 : 0) | (i + 2 < n ? d[i + 2] : 0); *o++ = B[x >> 18]; *o++ = B[x >> 12 & 63]; *o++ = i + 1 < n ? B[x >> 6 & 63] : '='; *o++ = i + 2 < n ? B[x & 63] : '='; }
  *o = 0; return s;
}
static void go(void *(*f)(void *), void *a) { pthread_t t; if (!pthread_create(&t, NULL, f, a)) pthread_detach(t); else free(a); }
static void quiet(int s) { int y = 1; setsockopt(s, IPPROTO_TCP, TCP_NODELAY, &y, sizeof y); setsockopt(s, SOL_SOCKET, SO_KEEPALIVE, &y, sizeof y);
#ifdef SO_NOSIGPIPE
  setsockopt(s, SOL_SOCKET, SO_NOSIGPIPE, &y, sizeof y);
#endif
}
struct rd { int fd, id, slot; };
static void *reader(void *p) {
  struct rd r = *(struct rd *)p; free(p); unsigned char *b = malloc(16384); char *j = malloc(24000), e[64]; ssize_t n;
  while ((n = recv(r.fd, b, 16384, 0)) > 0 || (n < 0 && errno == EINTR)) { if (n < 0) continue; char *t = bc_b64(b, (size_t)n); snprintf(j, 24000, "{\"t\":\"data\",\"conn\":\"w%d\",\"data\":\"%s\"}", r.id, t); free(t); out(j); }
  pthread_mutex_lock(&L); if (conns[r.slot].id == r.id) conns[r.slot].id = 0; pthread_mutex_unlock(&L); close(r.fd);
  snprintf(e, sizeof e, "{\"t\":\"closed\",\"conn\":\"w%d\"}", r.id); out(e); free(b); free(j); return NULL;
}
static int take(int fd, const char *addr, int mine) {
  int i, id; char e[200]; struct rd *r = malloc(sizeof *r); quiet(fd); pthread_mutex_lock(&L); for (i = 0; i < MAXC && conns[i].id; i++) { } if (i == MAXC) { pthread_mutex_unlock(&L); close(fd); free(r); return 0; }
  id = next_id++; conns[i].fd = fd; conns[i].id = id; pthread_mutex_unlock(&L); r->fd = fd; r->id = id; r->slot = i;
  snprintf(e, sizeof e, "{\"t\":\"open\",\"conn\":\"w%d\",\"addr\":\"%s\",\"via\":\"wifi\",\"out\":%s}", id, addr, mine ? "true" : "false"); out(e); go(reader, r); return id;
}
static void *accepter(void *p) {
  int g = *(int *)p, s = tcp; free(p);
  while (g == gen) { struct sockaddr_in a; socklen_t n = sizeof a; int k = accept(s, (struct sockaddr *)&a, &n); if (k < 0) { if (errno == EINTR || errno == ECONNABORTED) continue; break; } if (g != gen) { close(k); break; } char ip[64]; inet_ntop(AF_INET, &a.sin_addr, ip, sizeof ip); take(k, ip, 0); }
  return NULL;
}
static void *listener(void *p) {
  int g = *(int *)p, s = udp, i; free(p); char b[1024], ip[64], e[1700];
  while (g == gen) {
    struct sockaddr_in a; socklen_t n = sizeof a; ssize_t k = recvfrom(s, b, sizeof b, 0, (struct sockaddr *)&a, &n); if (k < 0) { if (errno == EINTR || errno == EAGAIN) continue; break; } if (g != gen) break; if (k < 8 || b[0] != '{') continue;
    inet_ntop(AF_INET, &a.sin_addr, ip, sizeof ip); if (!strcmp(ip, me_ip)) continue;
    pthread_mutex_lock(&L); for (i = 0; i < known_n && known[i].s_addr != a.sin_addr.s_addr; i++) { } if (i == known_n && known_n < 64) known[known_n++] = a.sin_addr; pthread_mutex_unlock(&L);
    char *t = bc_b64(b, (size_t)k); snprintf(e, sizeof e, "{\"t\":\"beacon\",\"from\":\"%s\",\"data\":\"%s\"}", ip, t); free(t); out(e);
  }
  return NULL;
}
static void tell(struct in_addr to) { struct sockaddr_in a; memset(&a, 0, sizeof a); a.sin_family = AF_INET; a.sin_port = htons((uint16_t)port); a.sin_addr = to; if (udp >= 0 && say_n) sendto(udp, say, say_n, 0, (struct sockaddr *)&a, sizeof a); }
static void *sweep(void *p) {
  struct ifaddrs *all = NULL, *f; int n = 0; free(p); if (only_ip[0]) { struct in_addr a; inet_pton(AF_INET, only_ip, &a); tell(a); return NULL; }
  if (getifaddrs(&all)) return NULL;
  for (f = all; f; f = f->ifa_next) {
    if (!f->ifa_addr || f->ifa_addr->sa_family != AF_INET || !(f->ifa_flags & IFF_UP) || (f->ifa_flags & IFF_LOOPBACK) || !(f->ifa_flags & IFF_BROADCAST) || !f->ifa_netmask) continue; // skips mobile data
    uint32_t ip = ntohl(((struct sockaddr_in *)f->ifa_addr)->sin_addr.s_addr), m = ntohl(((struct sockaddr_in *)f->ifa_netmask)->sin_addr.s_addr), h; if (m < 0xffffff00u) m = 0xffffff00u;
    for (h = (ip & m) + 1; h < (ip | ~m); h++) if (h != ip) { struct in_addr a; a.s_addr = htonl(h); tell(a); if (++n % 8 == 0) usleep(4000); }
  }
  freeifaddrs(all); return NULL;
}
static void *talker(void *p) { int g = *(int *)p, i, n, k = 0; free(p); while (g == gen) { struct in_addr c[64]; if (k++ % 7 == 0) sweep(NULL); pthread_mutex_lock(&L); n = known_n; memcpy(c, known, sizeof c); pthread_mutex_unlock(&L); for (i = 0; i < n; i++) tell(c[i]); for (i = 0; i < 30 && g == gen; i++) usleep(100000); } return NULL; }
static int *num(int g) { int *p = malloc(sizeof *p); *p = g; return p; }
int bc_start(bc_event cb, int p, const char *ip, const char *only) {
  struct sockaddr_in a; socklen_t n = sizeof a; int y = 1; bc_stop(); out = cb; port = p; say_n = 0; known_n = 0; snprintf(only_ip, sizeof only_ip, "%s", only ? only : ""); snprintf(me_ip, sizeof me_ip, "%s", ip ? ip : "");
  memset(&a, 0, sizeof a); a.sin_family = AF_INET; if (ip) inet_pton(AF_INET, ip, &a.sin_addr);
  tcp = socket(AF_INET, SOCK_STREAM, 0); if (tcp < 0 || bind(tcp, (struct sockaddr *)&a, sizeof a) || listen(tcp, 16) || getsockname(tcp, (struct sockaddr *)&a, &n)) { bc_stop(); return 0; } int got = ntohs(a.sin_port);
  udp = socket(AF_INET, SOCK_DGRAM, 0); setsockopt(udp, SOL_SOCKET, SO_REUSEADDR, &y, sizeof y); a.sin_port = htons((uint16_t)p);
#ifdef SO_REUSEPORT
#ifdef __APPLE__
  setsockopt(udp, SOL_SOCKET, SO_REUSEPORT, &y, sizeof y);
#endif
#endif
  if (udp < 0 || bind(udp, (struct sockaddr *)&a, sizeof a)) { bc_stop(); return 0; }
  go(accepter, num(gen)); go(listener, num(gen)); return got;
}
void bc_beacon(const void *m, size_t n) { if (n > sizeof say) return; memcpy(say, m, n); say_n = n; go(talker, num(gen)); }
void bc_ask(void) { go(sweep, NULL); }
int bc_connect(const char *ip, int p) {
  struct sockaddr_in a; int s = socket(AF_INET, SOCK_STREAM, 0), fl, e = 0; socklen_t n = sizeof e; char t[80]; struct pollfd q; memset(&a, 0, sizeof a); a.sin_family = AF_INET; a.sin_port = htons((uint16_t)p); if (s < 0) return 0; if (inet_pton(AF_INET, ip, &a.sin_addr) != 1) { close(s); return 0; }
  fl = fcntl(s, F_GETFL, 0); fcntl(s, F_SETFL, fl | O_NONBLOCK); if (connect(s, (struct sockaddr *)&a, sizeof a) && errno != EINPROGRESS) { close(s); return 0; } q.fd = s; q.events = POLLOUT; q.revents = 0;
  if (poll(&q, 1, 6000) != 1 || getsockopt(s, SOL_SOCKET, SO_ERROR, &e, &n) || e) { close(s); return 0; } fcntl(s, F_SETFL, fl); snprintf(t, sizeof t, "%s:%d", ip, p); return take(s, t, 1);
}
#ifndef MSG_NOSIGNAL
#define MSG_NOSIGNAL 0
#endif
int bc_send(int id, const void *v, size_t n) { const char *d = v; int i, fd = -1; pthread_mutex_lock(&L); for (i = 0; i < MAXC; i++) if (id && conns[i].id == id) fd = conns[i].fd; pthread_mutex_unlock(&L); if (fd < 0) return 0; while (n) { ssize_t k = send(fd, d, n, MSG_NOSIGNAL); if (k < 0 && errno == EINTR) continue; if (k <= 0) return 0; d += k; n -= (size_t)k; } return 1; }
void bc_close(int id) { int i; pthread_mutex_lock(&L); for (i = 0; i < MAXC; i++) if (id && conns[i].id == id) shutdown(conns[i].fd, SHUT_RDWR); pthread_mutex_unlock(&L); }
void bc_stop(void) { int i; gen++; pthread_mutex_lock(&L); for (i = 0; i < MAXC; i++) if (conns[i].id) shutdown(conns[i].fd, SHUT_RDWR); pthread_mutex_unlock(&L); if (tcp >= 0) { shutdown(tcp, SHUT_RDWR); close(tcp); } if (udp >= 0) { shutdown(udp, SHUT_RDWR); close(udp); } tcp = udp = -1; }
