package pl.matangel.alterai;

import android.accessibilityservice.AccessibilityService;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageManager;
import android.view.accessibility.AccessibilityEvent;
import android.view.accessibility.AccessibilityNodeInfo;

import java.util.Locale;

/**
 * ALTER widzi ekran (Android).
 * Odczytuje TEKST widoczny w bieżącej aplikacji tylko po włączeniu przez właściciela w ustawieniach dostępności.
 * - pola haseł są pomijane, aplikacje bankowe/płatnicze/uwierzytelniające — wykluczone,
 * - odczyt trzymany wyłącznie w pamięci RAM (nigdy na dysku), nadpisywany kolejnym,
 * - do modelu AI trafia tylko wtedy, gdy właściciel zapyta (np. „co widzisz na ekranie?”).
 */
public class ScreenAwarenessService extends AccessibilityService {
    static volatile ScreenAwarenessService self;
    static volatile String lastPackage = "";
    static volatile String lastApp = "";
    static volatile String lastText = "";
    static volatile long lastAt = 0;
    private long lastSnap = 0;

    private static final String[] EXCLUDED = {
        "bank", "pko", "mbank", "ing.", "santander", "millennium", "pekao", "aliorbank", "revolut", "wise", "paypal",
        "blik", "wallet", "pay", "authenticator", "authy", "keepass", "bitwarden", "1password", "lastpass", "binance",
        "metamask", "trustwallet", "coinbase", "zonda", "kraken", "ledger"
    };

    static boolean isExcluded(String pkg) {
        if (pkg == null) return true;
        String p = pkg.toLowerCase(Locale.ROOT);
        for (String e : EXCLUDED) if (p.contains(e)) return true;
        return false;
    }

    @Override
    protected void onServiceConnected() {
        super.onServiceConnected();
        self = this;
    }

    @Override
    public void onAccessibilityEvent(AccessibilityEvent event) {
        CharSequence pkgCs = event.getPackageName();
        if (pkgCs == null) return;
        String pkg = pkgCs.toString();
        if (pkg.equals(getPackageName()) || pkg.startsWith("com.android.systemui")) return;
        long now = System.currentTimeMillis();
        if (now - lastSnap < 1200 && pkg.equals(lastPackage)) return;
        lastSnap = now;
        snapshot();
    }

    private void snapshot() {
        AccessibilityNodeInfo root = getRootInActiveWindow();
        if (root == null) return;
        CharSequence pcs = root.getPackageName();
        String pkg = pcs != null ? pcs.toString() : "";
        if (pkg.isEmpty() || pkg.equals(getPackageName()) || pkg.startsWith("com.android.systemui")) return;
        lastPackage = pkg;
        lastApp = label(pkg);
        lastAt = System.currentTimeMillis();
        if (isExcluded(pkg)) {
            lastText = "";
            return;
        }
        StringBuilder sb = new StringBuilder();
        walk(root, sb, 0);
        lastText = sb.length() > 8000 ? sb.substring(0, 8000) : sb.toString();
    }

    private void walk(AccessibilityNodeInfo n, StringBuilder sb, int depth) {
        if (n == null || depth > 40 || sb.length() > 8000) return;
        if (n.isPassword()) return;
        if (n.isVisibleToUser()) {
            CharSequence t = n.getText();
            CharSequence d = n.getContentDescription();
            if (t != null && t.length() > 0) sb.append(t).append('\n');
            else if (d != null && d.length() > 0 && d.length() < 200) sb.append('[').append(d).append("]\n");
        }
        for (int i = 0; i < n.getChildCount(); i++) walk(n.getChild(i), sb, depth + 1);
    }

    private String label(String pkg) {
        try {
            PackageManager pm = getPackageManager();
            ApplicationInfo ai = pm.getApplicationInfo(pkg, 0);
            return pm.getApplicationLabel(ai).toString();
        } catch (Exception e) {
            return pkg;
        }
    }

    @Override
    public void onInterrupt() { }

    @Override
    public void onDestroy() {
        self = null;
        lastText = "";
        super.onDestroy();
    }
}
