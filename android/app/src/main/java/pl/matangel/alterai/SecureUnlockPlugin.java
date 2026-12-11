package pl.matangel.alterai;

import android.content.Context;
import android.content.SharedPreferences;
import android.hardware.biometrics.BiometricManager;
import android.hardware.biometrics.BiometricPrompt;
import android.os.Build;
import android.os.CancellationSignal;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyPermanentlyInvalidatedException;
import android.security.keystore.KeyProperties;
import android.util.Base64;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import java.util.concurrent.Executor;

import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

/**
 * Odblokowanie ALTER biometrią z kluczem w Android Keystore.
 *
 * Sekret (PIN, z którego powstaje klucz szyfrujący bazę) jest szyfrowany kluczem AES-256-GCM przechowywanym sprzętowo
 * w Android Keystore. Klucza nie da się wyeksportować; każde użycie wymaga silnej biometrii (BiometricPrompt + CryptoObject),
 * a dodanie nowego odcisku/twarzy w systemie trwale unieważnia klucz (wtedy tylko PIN). W pamięci aplikacji leży wyłącznie
 * szyfrogram i IV. PIN zawsze pozostaje awaryjną metodą odblokowania.
 */
@CapacitorPlugin(name = "SecureUnlock")
public class SecureUnlockPlugin extends Plugin {
    private static final String KEY_ALIAS = "alter_unlock_v1";
    private static final String PREFS = "alter_secure_unlock";
    private static final String KS = "AndroidKeyStore";
    private CancellationSignal pending;

    private SharedPreferences prefs() { return getContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE); }

    @PluginMethod
    public void isAvailable(PluginCall call) {
        JSObject r = new JSObject();
        r.put("enrolled", prefs().contains("ct"));
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.P) { r.put("available", false); r.put("reason", "android_too_old"); call.resolve(r); return; }
        String reason = "ok"; boolean ok = true;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            BiometricManager bm = getContext().getSystemService(BiometricManager.class);
            int s = bm == null ? BiometricManager.BIOMETRIC_ERROR_HW_UNAVAILABLE : bm.canAuthenticate(BiometricManager.Authenticators.BIOMETRIC_STRONG);
            if (s == BiometricManager.BIOMETRIC_ERROR_NONE_ENROLLED) { ok = false; reason = "not_enrolled"; }
            else if (s == BiometricManager.BIOMETRIC_ERROR_NO_HARDWARE) { ok = false; reason = "no_hardware"; }
            else if (s != BiometricManager.BIOMETRIC_SUCCESS) { ok = false; reason = "unavailable_" + s; }
        } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            BiometricManager bm = getContext().getSystemService(BiometricManager.class);
            int s = bm == null ? BiometricManager.BIOMETRIC_ERROR_HW_UNAVAILABLE : bm.canAuthenticate();
            if (s != BiometricManager.BIOMETRIC_SUCCESS) { ok = false; reason = s == BiometricManager.BIOMETRIC_ERROR_NONE_ENROLLED ? "not_enrolled" : "unavailable_" + s; }
        }
        r.put("available", ok); r.put("reason", reason);
        call.resolve(r);
    }

    private SecretKey createKey() throws Exception {
        KeyStore ks = KeyStore.getInstance(KS); ks.load(null);
        if (ks.containsAlias(KEY_ALIAS)) ks.deleteEntry(KEY_ALIAS);
        KeyGenParameterSpec.Builder b = new KeyGenParameterSpec.Builder(KEY_ALIAS, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .setKeySize(256)
            .setUserAuthenticationRequired(true)
            .setInvalidatedByBiometricEnrollment(true);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) b.setUserAuthenticationParameters(0, KeyProperties.AUTH_BIOMETRIC_STRONG);
        KeyGenerator kg = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, KS);
        kg.init(b.build());
        return kg.generateKey();
    }

    private SecretKey loadKey() throws Exception {
        KeyStore ks = KeyStore.getInstance(KS); ks.load(null);
        return (SecretKey) ks.getKey(KEY_ALIAS, null);
    }

    private void wipe() {
        try { KeyStore ks = KeyStore.getInstance(KS); ks.load(null); if (ks.containsAlias(KEY_ALIAS)) ks.deleteEntry(KEY_ALIAS); } catch (Exception ignored) {}
        prefs().edit().clear().apply();
    }

    private void prompt(PluginCall call, Cipher cipher, String title, String subtitle, PromptResult onOk) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.P) { call.reject("Biometria wymaga Androida 9 lub nowszego.", "android_too_old"); return; }
        Executor ex = getContext().getMainExecutor();
        getActivity().runOnUiThread(() -> {
            BiometricPrompt bp = new BiometricPrompt.Builder(getActivity())
                .setTitle(title).setSubtitle(subtitle)
                .setNegativeButton("Użyj PIN-u", ex, (d, w) -> call.reject("Wybrano PIN.", "pin_fallback"))
                .build();
            pending = new CancellationSignal();
            bp.authenticate(new BiometricPrompt.CryptoObject(cipher), pending, ex, new BiometricPrompt.AuthenticationCallback() {
                @Override public void onAuthenticationSucceeded(BiometricPrompt.AuthenticationResult result) {
                    try { onOk.run(result.getCryptoObject().getCipher()); } catch (Exception e) { call.reject("Błąd szyfrowania: " + e.getMessage(), "crypto_error"); }
                }
                @Override public void onAuthenticationError(int code, CharSequence msg) { call.reject(String.valueOf(msg), "auth_error_" + code); }
                // onAuthenticationFailed: pojedyncze nierozpoznanie — systemowe okno pozwala spróbować ponownie, nic nie zwracamy
            });
        });
    }

    interface PromptResult { void run(Cipher c) throws Exception; }

    /** Włączenie: szyfruje sekret kluczem Keystore po potwierdzeniu biometrią. */
    @PluginMethod
    public void enroll(PluginCall call) {
        String secret = call.getString("secret");
        if (secret == null || secret.isEmpty()) { call.reject("Brak sekretu.", "bad_request"); return; }
        try {
            SecretKey key = createKey();
            Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
            c.init(Cipher.ENCRYPT_MODE, key);
            prompt(call, c, "Włącz odblokowanie biometrią", "Potwierdź odciskiem palca lub twarzą", (cipher) -> {
                byte[] ct = cipher.doFinal(secret.getBytes(StandardCharsets.UTF_8));
                prefs().edit().putString("ct", Base64.encodeToString(ct, Base64.NO_WRAP)).putString("iv", Base64.encodeToString(cipher.getIV(), Base64.NO_WRAP)).apply();
                JSObject r = new JSObject(); r.put("enrolled", true); call.resolve(r);
            });
        } catch (Exception e) { wipe(); call.reject("Nie udało się utworzyć klucza w Android Keystore: " + e.getMessage(), "keystore_error"); }
    }

    /** Odblokowanie: biometria → odszyfrowanie sekretu kluczem Keystore. */
    @PluginMethod
    public void unlock(PluginCall call) {
        String ct = prefs().getString("ct", null), iv = prefs().getString("iv", null);
        if (ct == null || iv == null) { call.reject("Biometria nie jest włączona.", "not_enrolled"); return; }
        try {
            SecretKey key = loadKey();
            if (key == null) { wipe(); call.reject("Klucz biometrii nie istnieje — użyj PIN-u i włącz biometrię ponownie.", "invalidated"); return; }
            Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
            c.init(Cipher.DECRYPT_MODE, key, new GCMParameterSpec(128, Base64.decode(iv, Base64.NO_WRAP)));
            prompt(call, c, "Odblokuj ALTER", "Odcisk palca lub twarz", (cipher) -> {
                byte[] pt = cipher.doFinal(Base64.decode(ct, Base64.NO_WRAP));
                JSObject r = new JSObject(); r.put("secret", new String(pt, StandardCharsets.UTF_8)); call.resolve(r);
            });
        } catch (KeyPermanentlyInvalidatedException e) {
            wipe(); call.reject("W systemie zmieniono odciski lub twarz — biometria wyłączona ze względów bezpieczeństwa. Odblokuj PIN-em i włącz ją ponownie.", "invalidated");
        } catch (Exception e) { call.reject("Błąd Android Keystore: " + e.getMessage(), "keystore_error"); }
    }

    @PluginMethod
    public void disable(PluginCall call) { wipe(); JSObject r = new JSObject(); r.put("enrolled", false); call.resolve(r); }

    @PluginMethod
    public void cancel(PluginCall call) { if (pending != null) pending.cancel(); call.resolve(); }
}
