package pl.matangel.alterai;

import android.accounts.Account;
import android.app.Activity;
import android.app.PendingIntent;

import androidx.activity.result.ActivityResult;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.IntentSenderRequest;
import androidx.activity.result.contract.ActivityResultContracts;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.android.gms.auth.api.identity.AuthorizationRequest;
import com.google.android.gms.auth.api.identity.AuthorizationResult;
import com.google.android.gms.auth.api.identity.Identity;
import com.google.android.gms.common.api.ApiException;
import com.google.android.gms.common.api.Scope;

import java.util.ArrayList;
import java.util.List;

/**
 * Autoryzacja kont Google (Gmail, Drive) przez systemowe okno Google — bez hasła w aplikacji, bez sekretu klienta.
 * Wymaga klienta OAuth typu „Android” w projekcie Google Cloud (pakiet pl.matangel.alterai + SHA-1 certyfikatu podpisu).
 * Zwraca krótkotrwały token dostępu; ponowne wywołanie po wygaśnięciu działa bez okna, jeśli zgoda już istnieje.
 */
@CapacitorPlugin(name = "GoogleAuthz")
public class GoogleAuthzPlugin extends Plugin {
    private ActivityResultLauncher<IntentSenderRequest> launcher;
    private PluginCall waiting;

    @Override
    public void load() {
        launcher = getActivity().registerForActivityResult(new ActivityResultContracts.StartIntentSenderForResult(), this::onResult);
    }

    private void onResult(ActivityResult res) {
        PluginCall call = waiting; waiting = null;
        if (call == null) return;
        if (res.getResultCode() != Activity.RESULT_OK) { call.reject("Nie udzielono zgody Google.", "denied"); return; }
        try {
            AuthorizationResult ar = Identity.getAuthorizationClient(getActivity()).getAuthorizationResultFromIntent(res.getData());
            resolve(call, ar);
        } catch (ApiException e) { call.reject("Google: " + e.getStatusCode() + " " + e.getMessage(), "api_" + e.getStatusCode()); }
    }

    private void resolve(PluginCall call, AuthorizationResult ar) {
        JSObject r = new JSObject();
        r.put("accessToken", ar.getAccessToken());
        JSArray granted = new JSArray(); for (String s : ar.getGrantedScopes()) granted.put(s);
        r.put("grantedScopes", granted);
        r.put("expiresInSec", 3300);
        call.resolve(r);
    }

    @PluginMethod
    public void authorize(PluginCall call) {
        JSArray arr = call.getArray("scopes");
        List<Scope> scopes = new ArrayList<>();
        try { for (int i = 0; i < arr.length(); i++) scopes.add(new Scope(arr.getString(i))); } catch (Exception e) { call.reject("Błędne zakresy.", "bad_request"); return; }
        if (scopes.isEmpty()) { call.reject("Brak zakresów.", "bad_request"); return; }
        AuthorizationRequest.Builder b = AuthorizationRequest.builder().setRequestedScopes(scopes);
        String account = call.getString("account");
        if (account != null && !account.isEmpty()) b.setAccount(new Account(account, "com.google"));
        Identity.getAuthorizationClient(getActivity()).authorize(b.build())
            .addOnSuccessListener((AuthorizationResult ar) -> {
                if (ar.hasResolution()) {
                    PendingIntent pi = ar.getPendingIntent();
                    if (pi == null) { call.reject("Google nie zwrócił okna zgody.", "no_resolution"); return; }
                    waiting = call;
                    launcher.launch(new IntentSenderRequest.Builder(pi.getIntentSender()).build());
                } else resolve(call, ar);
            })
            .addOnFailureListener((Exception e) -> call.reject("Google: " + e.getMessage() + " — sprawdź klienta OAuth (pakiet + SHA-1).", "authorize_failed"));
    }
}
