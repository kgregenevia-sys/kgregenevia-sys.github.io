package pl.matangel.alterai;

import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(FloatingHumanPlugin.class);
        registerPlugin(SecureUnlockPlugin.class);
        registerPlugin(GoogleAuthzPlugin.class);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
    }
}
