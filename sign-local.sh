#!/bin/sh
set -eu
cd "$(dirname "$0")"
app="src-tauri/target/release/bundle/macos/AgentLens.app"
codesign --force --sign - --timestamp=none "$app"
codesign --verify --deep --strict --verbose=2 "$app"
