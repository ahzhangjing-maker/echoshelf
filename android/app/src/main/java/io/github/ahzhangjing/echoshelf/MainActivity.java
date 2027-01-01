package io.github.ahzhangjing.echoshelf;

import android.content.Intent;
import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import androidx.activity.OnBackPressedCallback;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(NativeTtsPlugin.class);
        registerPlugin(AppUpdaterPlugin.class);
        registerPlugin(MediaControlPlugin.class);
        registerPlugin(EchoShelfNativePlugin.class);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);

        // Handle cold-start "Open With" / Share Sheet intents
        EchoShelfNativePlugin.handleIncomingIntent(this, getIntent());

        // Route Android back gestures to Web UI first (close modals -> collapse player -> shelf),
        // then move task to background on root screen so audiobook playback keeps running.
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                if (getBridge() != null && getBridge().getWebView() != null) {
                    getBridge().getWebView().evaluateJavascript(
                        "(function(){ return window.__echoShelfHandleBack ? window.__echoShelfHandleBack() : false; })()",
                        value -> {
                            if (!"true".equals(value)) {
                                moveTaskToBack(true);
                            }
                        }
                    );
                } else {
                    moveTaskToBack(true);
                }
            }
        });
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        EchoShelfNativePlugin.handleIncomingIntent(this, intent);
    }
}
