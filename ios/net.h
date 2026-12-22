// Links to other Blue Cench devices on the same Wi-Fi or hotspot. Moves bytes only. Plain C, so it is tested on a normal computer too.
#include <stddef.h>
typedef void (*bc_event)(const char *json);
int bc_start(bc_event cb, int udp_port, const char *bind_ip, const char *only); // gives the TCP port, or 0
void bc_beacon(const void *msg, size_t n);  // what we say about ourselves; asks every address on this network
void bc_ask(void);                          // ask again now
int bc_connect(const char *ip, int port);
int bc_send(int conn, const void *d, size_t n);
void bc_close(int conn);
void bc_stop(void);
char *bc_b64(const void *d, size_t n);
