#!/bin/sh
# Reconstrói o "Monitor Agenda.app" (Apple Silicon + Intel) com assinatura ad-hoc.
# O macOS pede permissão de Lembretes/Calendários na primeira vez (e de novo após recompilar).
set -e
cd "$(dirname "$0")/.."
APP="bin/Monitor Agenda.app"
TMP="$(mktemp -d)"
for A in arm64 x86_64; do
  swiftc -O -target $A-apple-macos14 tools/agenda.swift -o "$TMP/agenda-$A" \
    -Xlinker -sectcreate -Xlinker __TEXT -Xlinker __info_plist -Xlinker tools/agenda-Info.plist
done
mkdir -p "$APP/Contents/MacOS"
lipo -create "$TMP/agenda-arm64" "$TMP/agenda-x86_64" -output "$APP/Contents/MacOS/agenda"
cp tools/bundle-Info.plist "$APP/Contents/Info.plist"
codesign --force --deep -s - "$APP"   # ad-hoc; sem --options runtime (o runtime endurecido bloqueia o EventKit)
echo "ok: $APP"
