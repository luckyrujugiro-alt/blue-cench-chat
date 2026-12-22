// Test only: runs the iPhone app's network code on a normal computer. Lines in: ID METHOD A B
#include "../ios/net.h"
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <pthread.h>
static pthread_mutex_t O = PTHREAD_MUTEX_INITIALIZER; static void ev(const char *j) { pthread_mutex_lock(&O); puts(j); fflush(stdout); pthread_mutex_unlock(&O); }
static size_t un(const char *s, char *o) { static const char B[] = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/"; size_t n = 0; int b = 0; unsigned v = 0; for (; *s && *s != '='; s++) { const char *p = strchr(B, *s); if (!p) break; v = v << 6 | (unsigned)(p - B); b += 6; if (b >= 8) { b -= 8; o[n++] = (char)(v >> b & 255); } } return n; }
int main(int c, char **v) { char *l = NULL; size_t z = 0; (void)c; while (getline(&l, &z, stdin) > 0) { char *id = strtok(l, " \n"), *m = strtok(NULL, " \n"), *a = strtok(NULL, " \n"), *b = strtok(NULL, " \n"), r[80]; int x = 1; if (!m) continue;
  if (!strcmp(m, "start")) x = bc_start(ev, atoi(v[1]), v[2], v[3]); else if (!strcmp(m, "beacon")) { char *d = malloc(strlen(a)); bc_beacon(d, un(a, d)); free(d); } else if (!strcmp(m, "scan")) bc_ask(); else if (!strcmp(m, "connect")) { char *q = strrchr(a, ':'); *q = 0; x = bc_connect(a, atoi(q + 1)); } else if (!strcmp(m, "send")) { char *d = malloc(strlen(b)); x = bc_send(atoi(a + 1), d, un(b, d)); free(d); } else if (!strcmp(m, "close")) bc_close(atoi(a + 1)); else if (!strcmp(m, "stop")) bc_stop();
  snprintf(r, sizeof r, "{\"r\":%s,\"v\":%d}", id, x); ev(r); } return 0; }
