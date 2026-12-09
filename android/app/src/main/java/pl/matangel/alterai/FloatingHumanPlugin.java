package pl.matangel.alterai;

import android.content.Intent;
import android.net.Uri;
import android.provider.Settings;
import android.util.Base64;

import androidx.core.content.ContextCompat;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.File;
import java.io.FileOutputStream;

/**
 * ALTER AI — Floating Human.
 * Pływająca głowa właściciela jako prawdziwe okno systemowe nad innymi aplikacjami
 * (TYPE_APPLICATION_OVERLAY) utrzymywane przez usługę pierwszoplanową z widocznym powiadomieniem.
 * Wymaga zgody użytkownika „Wyświetlanie nad innymi aplikacjami”.
 */
@CapacitorPlugin(name = "FloatingHuman")
public class FloatingHumanPlugin extends Plugin {
    static FloatingHumanPlugin instance;

    @Override
    public void load() {
        instance = this;
        if (getActivity() != null) checkTalkIntent(getActivity().getIntent());
    }

    @PluginMethod
    public void canDrawOverlays(PluginCall call) {
        JSObject r = new JSObject();
        r.put("granted", Settings.canDrawOverlays(getContext()));
        call.resolve(r);
    }

    @PluginMethod
    public void requestPermission(PluginCall call) {
        Intent i = new Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, Uri.parse("package:" + getContext().getPackageName()));
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        getContext().startActivity(i);
        call.resolve();
    }

    @PluginMethod
    public void show(PluginCall call) {
        if (!Settings.canDrawOverlays(getContext())) {
            call.reject("Brak zgody na wyświetlanie nad innymi aplikacjami", "NO_OVERLAY_PERMISSION");
            return;
        }
        Intent s = new Intent(getContext(), FloatingHumanService.class);
        s.setAction(FloatingHumanService.ACTION_SHOW);
        s.putExtra("size", call.getInt("size", 150));
        String img = call.getString("imageBase64", "");
        if (img != null && !img.isEmpty()) {
            try {
                File f = new File(getContext().getCacheDir(), "alter_bubble.jpg");
                FileOutputStream out = new FileOutputStream(f);
                out.write(Base64.decode(img, Base64.DEFAULT));
                out.close();
                s.putExtra("image", f.getAbsolutePath());
            } catch (Exception e) {
                // brak zdjęcia — okno pokaże znak ALTER
            }
        }
        ContextCompat.startForegroundService(getContext(), s);
        call.resolve();
    }

    @PluginMethod
    public void hide(PluginCall call) {
        getContext().stopService(new Intent(getContext(), FloatingHumanService.class));
        call.resolve();
    }

    @PluginMethod
    public void isShowing(PluginCall call) {
        JSObject r = new JSObject();
        r.put("showing", FloatingHumanService.running);
        call.resolve(r);
    }

    @PluginMethod
    public void setState(PluginCall call) {
        FloatingHumanService.applyState(call.getString("state", "idle"));
        call.resolve();
    }

    // ---------- ALTER widzi ekran ----------
    private boolean screenServiceEnabled() {
        String enabled = Settings.Secure.getString(getContext().getContentResolver(), Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES);
        return enabled != null && enabled.contains(getContext().getPackageName() + "/");
    }

    @PluginMethod
    public void screenStatus(PluginCall call) {
        JSObject r = new JSObject();
        r.put("enabled", screenServiceEnabled());
        r.put("connected", ScreenAwarenessService.self != null);
        call.resolve(r);
    }

    @PluginMethod
    public void openAccessibilitySettings(PluginCall call) {
        Intent i = new Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS);
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        getContext().startActivity(i);
        call.resolve();
    }

    @PluginMethod
    public void openAppDetails(PluginCall call) {
        Intent i = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + getContext().getPackageName()));
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        getContext().startActivity(i);
        call.resolve();
    }

    @PluginMethod
    public void getScreen(PluginCall call) {
        JSObject r = new JSObject();
        boolean on = screenServiceEnabled() && ScreenAwarenessService.self != null;
        r.put("enabled", on);
        r.put("package", ScreenAwarenessService.lastPackage);
        r.put("app", ScreenAwarenessService.lastApp);
        r.put("excluded", ScreenAwarenessService.isExcluded(ScreenAwarenessService.lastPackage));
        r.put("text", on ? ScreenAwarenessService.lastText : "");
        r.put("ageMs", ScreenAwarenessService.lastAt == 0 ? -1 : System.currentTimeMillis() - ScreenAwarenessService.lastAt);
        call.resolve(r);
    }

    @Override
    protected void handleOnNewIntent(Intent intent) {
        super.handleOnNewIntent(intent);
        checkTalkIntent(intent);
    }

    private void checkTalkIntent(Intent intent) {
        if (intent != null && "talk".equals(intent.getStringExtra("alter_action"))) {
            intent.removeExtra("alter_action");
            notifyListeners("bubbleTap", new JSObject(), true);
        }
    }

    static void emit(String event, JSObject data) {
        if (instance != null) instance.notifyListeners(event, data == null ? new JSObject() : data, true);
    }
}
