// يُشغَّل بعد `npx cap add android`
// يمنع لقطات الشاشة وتسجيلها في التطبيق كله (FLAG_SECURE)،
// ويخفي محتوى التطبيق في قائمة التطبيقات الأخيرة.
import { readFileSync, writeFileSync, existsSync, cpSync, copyFileSync, mkdirSync } from 'node:fs';

const cfg = JSON.parse(readFileSync('capacitor.config.json', 'utf8'));
const pkg = cfg.appId;
const file = `android/app/src/main/java/${pkg.replace(/\./g, '/')}/MainActivity.java`;

if (!existsSync(file)) {
  console.error('MainActivity.java not found at ' + file);
  process.exit(1);
}

writeFileSync(file, `package ${pkg};

import android.os.Bundle;
import android.view.WindowManager;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        // سرّ الجهاز في Android Keystore (يحمي تشفير المحفظة مع رمز PIN)
        registerPlugin(DeviceKeyPlugin.class);
        super.onCreate(savedInstanceState);
        // محفظة أموال: منع لقطات الشاشة وتسجيلها
        getWindow().setFlags(
            WindowManager.LayoutParams.FLAG_SECURE,
            WindowManager.LayoutParams.FLAG_SECURE
        );
    }

    // حجم الخط من إعدادات الهاتف: نتبعه حتى 115% فقط. الأكبر منه يكسر تخطيط المحفظة والأزرار
    // (مثل «الخط الكبير جداً» في سامسونج وشاومي)، والنص يبقى أكبر قليلاً لمن يحتاجه
    @Override
    public void onResume() {
        super.onResume();
        try {
            float scale = getResources().getConfiguration().fontScale;
            int zoom = Math.max(85, Math.min(115, Math.round(scale * 100)));
            if (getBridge() != null && getBridge().getWebView() != null) getBridge().getWebView().getSettings().setTextZoom(zoom);
        } catch (Exception e) { /* لا يمنع فتح التطبيق */ }
    }
}
`);
console.log('FLAG_SECURE + text zoom cap (115%) applied to ' + file);
copyFileSync('android-src/DeviceKeyPlugin.java', file.replace('MainActivity.java', 'DeviceKeyPlugin.java'));
console.log('DeviceKeyPlugin (Android Keystore) added');

// ماسح QR من Google: تنزيل الوحدة تلقائياً عند التثبيت + إذن البصمة
const manifest = 'android/app/src/main/AndroidManifest.xml';
let xml = readFileSync(manifest, 'utf8');
if (!xml.includes('com.google.mlkit.vision.DEPENDENCIES')) {
  xml = xml.replace(/(<application\b[^>]*>)/, '$1\n        <meta-data android:name="com.google.mlkit.vision.DEPENDENCIES" android:value="barcode_ui" />');
}
// الكاميرا للماسح الداخلي (بديل ماسح Google)
if (!xml.includes('android.permission.CAMERA')) {
  xml = xml.replace(/(<manifest\b[^>]*>)/, '$1\n    <uses-permission android:name="android.permission.CAMERA" />\n    <uses-feature android:name="android.hardware.camera" android:required="false" />');
}
if (!xml.includes('android.permission.USE_BIOMETRIC')) {
  xml = xml.replace(/(<manifest\b[^>]*>)/, '$1\n    <uses-permission android:name="android.permission.USE_BIOMETRIC" />');
}
// إشعارات المعاملات: إذن الإشعارات (أندرويد 13+) و"المنبّهات والتذكيرات" (أندرويد 12+) حتى تظهر فوراً
if (!xml.includes('android.permission.POST_NOTIFICATIONS')) xml = xml.replace(/(<manifest\b[^>]*>)/, '$1\n    <uses-permission android:name="android.permission.POST_NOTIFICATIONS" />');
if (!xml.includes('android.permission.SCHEDULE_EXACT_ALARM')) xml = xml.replace(/(<manifest\b[^>]*>)/, '$1\n    <uses-permission android:name="android.permission.SCHEDULE_EXACT_ALARM" />');
// منع النسخ الاحتياطي التلقائي إلى Google Drive: لا تخرج بيانات المحفظة المشفّرة من الجهاز
xml = xml.replace(/android:allowBackup="true"/, 'android:allowBackup="false"');
if (!xml.includes('android:allowBackup')) xml = xml.replace(/<application\b/, '<application android:allowBackup="false"');
if (!xml.includes('android:fullBackupContent')) xml = xml.replace(/<application\b/, '<application android:fullBackupContent="false"');
// أندرويد 12+: يتجاهل allowBackup لنقل الجهاز إلى جهاز، فنمنع النسخ السحابي والنقل صراحة
if (!xml.includes('android:dataExtractionRules')) xml = xml.replace(/<application\b/, '<application android:dataExtractionRules="@xml/data_extraction_rules"');
mkdirSync('android/app/src/main/res/xml', { recursive: true });
writeFileSync('android/app/src/main/res/xml/data_extraction_rules.xml', '<?xml version="1.0" encoding="utf-8"?>\n<data-extraction-rules>\n  <cloud-backup>\n    <exclude domain="root" path="." />\n    <exclude domain="file" path="." />\n    <exclude domain="database" path="." />\n    <exclude domain="sharedpref" path="." />\n    <exclude domain="external" path="." />\n  </cloud-backup>\n  <device-transfer>\n    <exclude domain="root" path="." />\n    <exclude domain="file" path="." />\n    <exclude domain="database" path="." />\n    <exclude domain="sharedpref" path="." />\n    <exclude domain="external" path="." />\n  </device-transfer>\n</data-extraction-rules>\n');
writeFileSync(manifest, xml);
console.log('AndroidManifest patched (ML Kit barcode_ui, CAMERA, USE_BIOMETRIC, allowBackup=false)');

// أيقونة التطبيق: نسخ الأيقونات من resources/android إلى مشروع Android، ولون خلفية الأيقونة التكيّفية
cpSync('resources/android', 'android/app/src/main/res', { recursive: true });
writeFileSync('android/app/src/main/res/values/ic_launcher_background.xml',
  '<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">#0D3029</color>\n</resources>\n');
console.log('App icon copied (mipmap-*), adaptive background #0D3029');

// إشعارات المعاملات: صوت عملة + أيقونة عملة للشريط
cpSync('android-src/res', 'android/app/src/main/res', { recursive: true });
console.log('notification sound (raw/coin.wav) and icon (drawable/ic_stat_coin) added');
