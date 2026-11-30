#!/usr/bin/env bash
# remove-unused-files.sh — بيحذف الملفات الـ3 اللي مبقاش ليها استخدام من الريبو:
#   manifest.json  ·  sw-register.js  ·  layer-manager.js
# شغّله من جوه مجلد الريبو (أو من أي مكان جواه):   bash remove-unused-files.sh
# بيبحث عن الملفات في الريبو كله (من غير ما نفترض مكانها)، وبيقولك لو لسه حاجة بتشاور عليها قبل ما يمسح.
set -u

cd "$(git rev-parse --show-toplevel 2>/dev/null)" || { echo "❌ مش جوه ريبو git"; exit 1; }

PATTERN='(^|/)(manifest\.json|sw-register\.js|layer-manager\.js)$'
FILES=$(git ls-files | grep -E "$PATTERN" || true)

if [ -z "$FILES" ]; then
  echo "✅ الملفات الـ3 مش موجودة في الريبو (اتحذفت قبل كده)."
  exit 0
fi

echo "📄 الملفات اللي هتتحذف:"
echo "$FILES" | sed 's/^/   - /'
echo

# أي ملف تاني لسه بيشاور عليهم؟ (من غير الملفات نفسها وسجلات node_modules / android)
REFS=$(git grep -nE "manifest\.json|sw-register|layer-manager" -- . ':!node_modules' ':!android' ':!README-APK.md' ':!remove-unused-files.sh' 2>/dev/null \
       | grep -vE "$PATTERN" || true)
if [ -n "$REFS" ]; then
  echo "⚠️ لسه فيه إشارات ليهم في ملفات تانية (راجعها، خصوصًا .github/workflows):"
  echo "$REFS" | sed 's/^/   /'
  echo
  read -r -p "أكمل الحذف برضه؟ [y/N] " ANS
  case "$ANS" in y|Y) ;; *) echo "تم الإلغاء."; exit 1 ;; esac
fi

echo "$FILES" | while IFS= read -r f; do git rm -q -- "$f" && echo "🗑️  اتحذف: $f"; done

echo
echo "✅ خلاص. ارفعها:"
echo "   git commit -m \"حذف ملفات غير مستخدمة (manifest.json, sw-register.js, layer-manager.js)\" && git push"
