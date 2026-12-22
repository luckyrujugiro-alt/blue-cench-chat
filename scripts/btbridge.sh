#!/bin/bash
# Builds the Bluetooth helper for Linux and Windows. Needs: gcc, gcc-mingw-w64-x86-64.
set -e; cd "$(dirname "$0")/../desktop"; mkdir -p bin
gcc -O2 -s -static -o bin/btbridge btbridge.c -lpthread
x86_64-w64-mingw32-gcc -O2 -s -o bin/btbridge.exe btbridge.c -lws2_32 -lbthprops -static
