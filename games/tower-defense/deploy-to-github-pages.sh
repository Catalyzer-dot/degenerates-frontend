#!/usr/bin/env bash
# Godot 4.3 塔防游戏 - 单线程 Web 导出脚本（跨平台相对路径）
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/../.." && pwd)"
PROJECT_DIR="$SCRIPT_DIR"
EXPORT_DIR="$REPO_ROOT/apps/game-gallery/public/godot-tower-defense"
GODOT_BIN="${GODOT_BIN:-godot}"

echo "=== Godot 塔防游戏 Web 导出脚本 ==="
echo "项目目录: $PROJECT_DIR"
echo "导出目录: $EXPORT_DIR"
echo "Godot 命令: $GODOT_BIN"
echo ""

if ! command -v "$GODOT_BIN" >/dev/null 2>&1 && [ ! -x "$GODOT_BIN" ]; then
  echo "❌ 未找到 Godot 4.3 可执行文件：$GODOT_BIN"
  echo "请安装 Godot 4.3 并加入 PATH，或设置 GODOT_BIN=/path/to/godot"
  exit 1
fi

# 1. 检测导出模板目录（兼容 macOS / Linux / Windows Git Bash）
TEMPLATE_DIR="${GODOT_TEMPLATE_DIR:-}"
if [ -z "$TEMPLATE_DIR" ]; then
  case "$(uname -s)" in
    Darwin)
      TEMPLATE_DIR="$HOME/Library/Application Support/Godot/export_templates/4.3.stable"
      ;;
    MINGW*|MSYS*|CYGWIN*)
      TEMPLATE_DIR="${APPDATA:-$HOME/AppData/Roaming}/Godot/export_templates/4.3.stable"
      ;;
    *)
      TEMPLATE_DIR="${XDG_DATA_HOME:-$HOME/.local/share}/godot/export_templates/4.3.stable"
      ;;
  esac
fi

echo "1. 检查导出模板 ($TEMPLATE_DIR)..."
if [ ! -f "$TEMPLATE_DIR/web_nothreads_release.zip" ]; then
  echo "❌ 缺少单线程 Web 导出模板：$TEMPLATE_DIR/web_nothreads_release.zip"
  echo "请在 Godot 4.3 编辑器安装 4.3.stable 导出模板，或设置 GODOT_TEMPLATE_DIR。"
  exit 1
fi
echo "✓ 导出模板已就绪"

# 2. 备份自定义宿主桥接 index.html（如果存在）并清理旧产物
echo "2. 准备导出目录..."
mkdir -p "$EXPORT_DIR"
BACKUP_HTML=""
if [ -f "$EXPORT_DIR/index.html" ]; then
  BACKUP_HTML="$(mktemp)"
  cp "$EXPORT_DIR/index.html" "$BACKUP_HTML"
fi

# 3. 执行单线程 Web 导出
echo "3. 执行 Godot --headless --export-release Web..."
(
  cd "$PROJECT_DIR"
  "$GODOT_BIN" --headless --export-release "Web" "$EXPORT_DIR/index.html"
)

# 4. 验证导出文件
echo "4. 验证导出产物..."
if [ ! -f "$EXPORT_DIR/index.html" ] || [ ! -f "$EXPORT_DIR/index.wasm" ] || [ ! -f "$EXPORT_DIR/index.pck" ]; then
  echo "❌ 导出产物不完整"
  [ -n "$BACKUP_HTML" ] && rm -f "$BACKUP_HTML"
  exit 1
fi

if [ -n "$BACKUP_HTML" ]; then
  PCK_SIZE="$(wc -c < "$EXPORT_DIR/index.pck" | tr -d ' ')"
  WASM_SIZE="$(wc -c < "$EXPORT_DIR/index.wasm" | tr -d ' ')"
  if grep -q "godot-td:ready" "$BACKUP_HTML"; then
    cp "$BACKUP_HTML" "$EXPORT_DIR/index.html"
    node -e "
      const fs = require('fs');
      const p = process.argv[1];
      let html = fs.readFileSync(p, 'utf8');
      html = html.replace(/\"index\\.pck\":\\d+/, '\"index.pck\":' + process.argv[2]);
      html = html.replace(/\"index\\.wasm\":\\d+/, '\"index.wasm\":' + process.argv[3]);
      fs.writeFileSync(p, html);
    " "$EXPORT_DIR/index.html" "$PCK_SIZE" "$WASM_SIZE"
    echo "✓ 已保留宿主桥接 index.html 并同步 fileSizes (pck=$PCK_SIZE, wasm=$WASM_SIZE)"
  fi
  rm -f "$BACKUP_HTML"
fi

ls -lh "$EXPORT_DIR"
echo ""
echo "=== 导出完成 ==="
