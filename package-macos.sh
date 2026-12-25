#!/bin/sh
set -eu
cd "$(dirname "$0")"
export RUSTFLAGS="--remap-path-prefix=$HOME=/home --remap-path-prefix=$PWD=/src/agentlens"
export MACOSX_DEPLOYMENT_TARGET=12.0
export PYTHONPATH="$PWD/.local/dmgtools${PYTHONPATH:+:$PYTHONPATH}"
version=$(node -p "require('./package.json').version")
app=src-tauri/target/universal-apple-darwin/release/bundle/macos/AgentLens.app
out="release/AgentLens-$version-universal.dmg"
mkdir -p release .local
if [ "${1:-}" != "--image-only" ]; then
  ./desktop.sh build --target universal-apple-darwin --bundles app --no-sign
fi
bin="$app/Contents/MacOS/agentlens"
lipo "$bin" -verify_arch arm64 x86_64
test "$(plutil -extract CFBundleShortVersionString raw "$app/Contents/Info.plist")" = "$version"
test "$(plutil -extract CFBundleIdentifier raw "$app/Contents/Info.plist")" = app.agentlens.desktop
if LC_ALL=C grep -aqF "$HOME/" "$bin"; then
  echo "Home directory path found in the executable" >&2
  exit 1
fi
if [ -n "${AGENTLENS_SIGN_IDENTITY:-}" ]; then
  codesign --force --options runtime --timestamp --sign "$AGENTLENS_SIGN_IDENTITY" "$app"
else
  codesign --force --sign - --timestamp=none "$app"
fi
codesign --verify --strict --deep --verbose=2 "$app"
rsvg-convert -w 640 -h 400 packaging/install.svg -o .local/install.png
rsvg-convert -w 1280 -h 800 packaging/install.svg -o .local/install@2x.png
staging=$(mktemp -d "$PWD/.local/image.XXXXXX")
image="$staging/AgentLens.dmg"
python3 -m dmgbuild -s packaging/settings.py -D app="$app" "AgentLens $version" "$image"
(
  mountpoint="$staging/volume"
  mkdir "$mountpoint"
  hdiutil attach -nobrowse -readonly -mountpoint "$mountpoint" "$image"
  trap 'hdiutil detach "$mountpoint"' EXIT
  test "$(readlink "$mountpoint/Applications")" = /Applications
  codesign --verify --deep --strict --verbose=2 "$mountpoint/AgentLens.app"
  cmp "$bin" "$mountpoint/AgentLens.app/Contents/MacOS/agentlens"
)
if [ -n "${AGENTLENS_SIGN_IDENTITY:-}" ]; then
  codesign --force --timestamp --sign "$AGENTLENS_SIGN_IDENTITY" "$image"
  if [ -n "${AGENTLENS_NOTARY_PROFILE:-}" ]; then
    xcrun notarytool submit "$image" --keychain-profile "$AGENTLENS_NOTARY_PROFILE" --wait
    xcrun stapler staple "$image"
    xcrun stapler validate "$image"
  fi
fi
hdiutil verify "$image"
mv "$image" "$out"
(cd release && shasum -a 256 "$(basename "$out")" > "$(basename "$out").sha256")
echo "$out"
