#!/usr/bin/env bash
# يشغّل سيناريوهين: شبكة الاختبار (التدفق الكامل) والشبكة الرئيسية (تبديل وعمولة وفشل)
set -e
node scripts/build-app.mjs --check >/dev/null
ONLY=${ONLY:-}
run() {
  DIR=$(mktemp -d); mkdir -p "$DIR/vendor"
  cp -r src/index.html src/wallet-core.js src/app.js src/assets src/css src/logic "$DIR/"
  cp "test/ui/stubs/$2" "$DIR/vendor/tronweb.js"; cp test/ui/stubs/qrcode.js test/ui/stubs/jsqr.js "$DIR/vendor/"
  [ -f node_modules/ethers/dist/ethers.umd.min.js ] && cp node_modules/ethers/dist/ethers.umd.min.js "$DIR/vendor/ethers.js"
  [ -f node_modules/lightweight-charts/dist/lightweight-charts.standalone.production.js ] && cp node_modules/lightweight-charts/dist/lightweight-charts.standalone.production.js "$DIR/vendor/lightweight-charts.js"
  echo "window.SARRA_CONFIG = $3;" > "$DIR/config.js"
  [ -n "$ONLY" ] && [ "$4" != "$ONLY" ] && return 0
  echo "== $1 =="; PYTHONUNBUFFERED=1 timeout 240 python3 "test/ui/$4" "$DIR" $SHOTS || { echo "✗ فشل أو تعلّق (> 240 ثانية): $1"; exit 1; }
}
run "Nile: التدفق الكامل" tronweb.js '{"network":"nile","trongridApiKey":""}' run.py
run "Mainnet: التبديل والعمولة" tronweb-mainnet.js '{"network":"mainnet","feeAddress":"TFeeZ4bR8xLkP2vN9cW3jH5sD6fGa19xKf","feeBps":50}' run_mainnet.py
run "P2P: السوق والطلبات" tronweb-mainnet.js '{"network":"mainnet","p2pUrl":"https://mock.supabase.co/functions/v1/p2p"}' run_p2p.py
run "P2P: طرق الدفع (بنكك وبرافو)" tronweb-mainnet.js '{"network":"mainnet","p2pUrl":"https://mock.supabase.co/functions/v1/p2p"}' run_paymethods.py
run "التنقل بين الأقسام وحد الطلبات" tronweb-mainnet.js '{"network":"mainnet","p2pUrl":"https://mock.supabase.co/functions/v1/p2p"}' run_tabs.py
run "التوسع بتكلفة صفر" tronweb-mainnet.js '{"network":"mainnet","p2pUrl":"https://mock.supabase.co/functions/v1/p2p","p2pRest":"https://mock.supabase.co/rest/v1/rpc/","p2pKey":"sb_publishable_test"}' run_free.py
run "حذف المحفظة ثم إنشاء جديدة" tronweb-mainnet.js '{"network":"mainnet","p2pUrl":"https://mock.supabase.co/functions/v1/p2p"}' run_wipe.py
run "بوابة الدفع للتجار" tronweb-mainnet.js '{"network":"mainnet","p2pUrl":"https://mock.supabase.co/functions/v1/p2p"}' run_merchant.py
run "القائمة الجانبية" tronweb-mainnet.js '{"network":"mainnet","version":"0.1.0","feeAddress":"TFeeZ4bR8xLkP2vN9cW3jH5sD6fGa19xKf","feeBps":50}' run_menu.py
run "التحديث: تنبيه فقط ولا يمنع شيئاً" tronweb-mainnet.js '{"network":"mainnet","version":"0.1.0"}' run_update.py
run "إلغاء الإرسال برقم الهاتف" tronweb-mainnet.js '{"network":"mainnet","p2pUrl":"https://mock.supabase.co/functions/v1/p2p"}' run_phone.py
run "الشبكات المتعددة (BNB Chain وEthereum وPolygon)" tronweb-mainnet.js '{"network":"mainnet","evm":true,"p2pUrl":"https://mock.supabase.co/functions/v1/p2p"}' run_evm.py
run "نقل بين الشبكات (LI.FI)" tronweb-mainnet.js '{"network":"mainnet","evm":true,"lifiTron":"TApprZ4bR8xLkP2vN9cW3jH5sD6fGa19xKf"}' run_bridge.py
run "النقل من ترون بلا عقد LI.FI مثبّت يُرفض" tronweb-mainnet.js '{"network":"mainnet","evm":true}' run_bridge_off.py
run "التداول الفوري (شموع، تحليل، شراء، ربح/خسارة)" tronweb-mainnet.js '{"network":"mainnet","evm":true}' run_trade.py
run "Android Keystore" tronweb-mainnet.js '{"network":"mainnet"}' run_keystore.py
run "إيصالات بنكك" tronweb-mainnet.js '{"network":"mainnet","p2pUrl":"https://mock.supabase.co/functions/v1/p2p","p2pRest":"https://mock.supabase.co/rest/v1/rpc/","p2pKey":"sb_publishable_test"}' run_receipt.py
run "الإشعارات من الإعدادات" tronweb-mainnet.js '{"network":"mainnet","p2pUrl":"https://mock.supabase.co/functions/v1/p2p"}' run_notif.py
run "رسائل المشرف (شريط ونافذة وإشعار الهاتف)" tronweb-mainnet.js '{"network":"mainnet","p2pUrl":"https://mock.supabase.co/functions/v1/p2p"}' run_announce.py
run "الدعم والخصوصية وحذف البيانات" tronweb-mainnet.js '{"network":"mainnet","p2pUrl":"https://mock.supabase.co/functions/v1/p2p","p2pRest":"https://mock.supabase.co/rest/v1/rpc/","p2pKey":"sb_publishable_test"}' run_support.py
run "معرّف صُرّة والتوثيق" tronweb-mainnet.js '{"network":"mainnet","evm":true,"p2pUrl":"https://mock.supabase.co/functions/v1/p2p","p2pRest":"https://mock.supabase.co/rest/v1/rpc/","p2pKey":"sb_publishable_test"}' run_sid.py
run "المحفظة المقفلة أثناء الاستخدام" tronweb-mainnet.js '{"network":"mainnet","p2pUrl":"https://mock.supabase.co/functions/v1/p2p","p2pRest":"https://mock.supabase.co/rest/v1/rpc/","p2pKey":"sb_publishable_test"}' run_lock.py
run "إشعار الاستلام وشاشة النجاح" tronweb-mainnet.js '{"network":"mainnet","feeAddress":"TFee4bR8xLkP2vN9cW3jH5sD6fGa19xKz"}' run_rx.py
run "الزاحف الشامل لكل الشاشات" tronweb-mainnet.js '{"network":"mainnet","evm":true,"p2pUrl":"https://mock.supabase.co/functions/v1/p2p","p2pRest":"https://mock.supabase.co/rest/v1/rpc/","p2pKey":"sb_publishable_test"}' run_crawl.py
