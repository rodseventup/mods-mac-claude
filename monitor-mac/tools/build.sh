#!/bin/sh
# Reconstrói bin/temperatura (Apple Silicon + Intel).
set -e
cd "$(dirname "$0")/.."
TMP="$(mktemp -d)"
for A in arm64 x86_64; do swiftc -O -target $A-apple-macos13 tools/temperatura.swift -o "$TMP/t-$A"; done
lipo -create "$TMP/t-arm64" "$TMP/t-x86_64" -output bin/temperatura
codesign --force -s - bin/temperatura
echo "ok: bin/temperatura"
