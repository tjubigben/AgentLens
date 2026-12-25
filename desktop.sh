#!/bin/sh
set -eu
cd "$(dirname "$0")"
if [ -x .local/cargo/bin/cargo ]; then
  export CARGO_HOME="$PWD/.local/cargo" RUSTUP_HOME="$PWD/.local/rustup" PATH="$PWD/.local/cargo/bin:$PATH"
fi
if [ "${1:-}" = test ]; then
  cargo test --release --locked --manifest-path src-tauri/Cargo.toml
else
  exec node_modules/.bin/tauri "$@"
fi
