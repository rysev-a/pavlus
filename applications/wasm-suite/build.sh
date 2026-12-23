#!/bin/sh
set -eu
cd "$(dirname "$0")"
mkdir -p dist
for app in feed ask thread preview orbit forge crm; do
  cargo build --locked --release --target wasm32-unknown-unknown --no-default-features --features "$app" -p views
  cp target/wasm32-unknown-unknown/release/views.wasm "dist/$app.wasm"
done
cargo build --locked -p pavlus-suite
