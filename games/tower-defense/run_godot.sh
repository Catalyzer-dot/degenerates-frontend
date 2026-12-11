#!/usr/bin/env bash
# 启动 Godot 4.3 并运行塔防项目
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
GODOT_BIN="${GODOT_BIN:-godot}"

if ! command -v "$GODOT_BIN" >/dev/null 2>&1 && [ ! -x "$GODOT_BIN" ]; then
  echo "未找到 Godot 可执行文件：$GODOT_BIN"
  echo "请将 Godot 4.3 加入 PATH，或通过 GODOT_BIN=/path/to/godot 指定路径。"
  exit 1
fi

exec "$GODOT_BIN" --path "$SCRIPT_DIR" "$@"
