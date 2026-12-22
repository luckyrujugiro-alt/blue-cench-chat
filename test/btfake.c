// Test only: makes the Bluetooth helper's radio sockets land on local TCP ports, so its whole byte path can be checked without a radio.
#define _GNU_SOURCE
#include <arpa/inet.h>
#include <dlfcn.h>
#include <errno.h>
#include <netinet/in.h>
#include <stdlib.h>
#include <string.h>
#include <sys/socket.h>
#define R(n) __typeof__(&n) real = (__typeof__(&n))dlsym(RTLD_NEXT, #n)
static struct sockaddr_in at(int p) { struct sockaddr_in a = {0}; a.sin_family = AF_INET; a.sin_port = htons(p); a.sin_addr.s_addr = htonl(INADDR_LOOPBACK); return a; }
int socket(int d, int t, int p) { R(socket); if (d != 31) return real(d, t, p); if (t == SOCK_SEQPACKET) { errno = EAFNOSUPPORT; return -1; } return real(AF_INET, SOCK_STREAM, 0); }
int bind(int s, const struct sockaddr *a, socklen_t n) { R(bind); if (a->sa_family != 31) return real(s, a, n); int y = 1; setsockopt(s, SOL_SOCKET, SO_REUSEADDR, &y, sizeof y); struct sockaddr_in b = at(atoi(getenv("BTPORT"))); return real(s, (void *)&b, sizeof b); }
int connect(int s, const struct sockaddr *a, socklen_t n) { R(connect); if (a->sa_family != 31) return real(s, a, n); const unsigned char *b = (const unsigned char *)a + 2; struct sockaddr_in c = at(b[1] << 8 | b[0]); return real(s, (void *)&c, sizeof c); }
int accept(int s, struct sockaddr *a, socklen_t *n) { R(accept); int k = real(s, 0, 0); (void)n; memset(a, 0, 10); a->sa_family = 31; return k; }
