#!/bin/bash
# فرانت‌اند را از public به docs کپی می‌کند (برای GitHub Pages) — config.js دست نمی‌خورد
cd "$(dirname "$0")/.." || exit 1
cp public/index.html public/app.js public/style.css docs/
echo "✅ docs/ synced with public/"
