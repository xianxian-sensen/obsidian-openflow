#!/usr/bin/env bash
# Deploy OpenFlow into an Obsidian vault and enable it.
# Usage: scripts/deploy.sh [vault-path]
# Default vault: /sdcard/Documents/测试版
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
VAULT="${1:-/sdcard/Documents/测试版}"

[ -d "$VAULT/.obsidian" ] || { echo "not an Obsidian vault: $VAULT" >&2; exit 1; }
PLUGIN_DIR="$VAULT/.obsidian/plugins/openflow"

node "$ROOT/scripts/build.js" >/dev/null
mkdir -p "$PLUGIN_DIR"
cp "$ROOT/main.js" "$ROOT/manifest.json" "$ROOT/styles.css" "$PLUGIN_DIR/"

ENABLED="$VAULT/.obsidian/community-plugins.json"
node -e '
const fs=require("fs");
const file=process.argv[1];
let list=[];
try{list=JSON.parse(fs.readFileSync(file,"utf8"));}catch(e){list=[];}
if(!Array.isArray(list))list=[];
if(!list.includes("openflow"))list.push("openflow");
fs.writeFileSync(file,JSON.stringify(list));
' "$ENABLED"

echo "deployed to $PLUGIN_DIR"
echo "restart Obsidian or run 'Reload app without saving' to load it"
