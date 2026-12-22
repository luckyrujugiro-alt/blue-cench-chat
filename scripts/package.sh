#!/bin/bash
# Turns the folders made by desktop.sh into BlueCenchChat-Setup.exe and BlueCenchChat.deb. Needs: makensis, dpkg-deb.
set -e; cd "$(dirname "$0")/.."; ROOT=$PWD; OUT=${OUT:-$ROOT/release}; V=$(node -p "require('./package.json').version"); D=$(mktemp -d)
mkdir -p $D/DEBIAN $D/opt $D/usr/bin $D/usr/share/applications $D/usr/share/icons/hicolor/512x512/apps
cp -a "$OUT/Blue Cench-linux-x64" $D/opt/blue-cench; ln -s /opt/blue-cench/blue-cench $D/usr/bin/blue-cench; cp client/icon-512.png $D/usr/share/icons/hicolor/512x512/apps/blue-cench.png; cp scripts/deb/blue-cench.desktop $D/usr/share/applications/
sed "s/^Version:.*/Version: $V/; s/^Installed-Size:.*/Installed-Size: $(du -sk $D/opt | cut -f1)/" scripts/deb/control > $D/DEBIAN/control; install -m755 scripts/deb/postinst $D/DEBIAN/postinst; chmod 755 $D $D/opt/blue-cench; chmod -R go+rX $D/opt
dpkg-deb --root-owner-group -Zxz -b $D "$OUT/BlueCenchChat.deb"
makensis -V2 -DVERSION=$V -DOUT="$OUT" -DROOT="$ROOT" "-DAPP=$OUT/Blue Cench-win32-x64" scripts/installer.nsi
(cd "$OUT" && sha256sum BlueCenchChat-Setup.exe | cut -d' ' -f1 > BlueCenchChat-Setup.exe.sha256)
