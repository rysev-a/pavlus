#!/bin/sh
set -eu
cd "$(dirname "$0")"
./build.sh
exec ./target/debug/pavlus-suite
