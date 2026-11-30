package io.github.mateof.ytmusicplayer;

import android.os.Bundle;
import android.webkit.WebView;
import androidx.activity.OnBackPressedCallback;
import com.getcapacitor.BridgeActivity;
import io.github.mateof.ytmusicplayer.audio.AudioRoutePlugin;
import io.github.mateof.ytmusicplayer.lan.LanInfoPlugin;
import io.github.mateof.ytmusicplayer.updater.AppUpdaterPlugin;
import io.github.mateof.ytmusicplayer.ytlogin.YtLoginPlugin;

public class MainActivity extends BridgeActivity {

    /** Pregunta a la web si gestiona el botón Atrás (diálogo, menú o pantalla anterior). */
    private static final String BACK_JS =
        "(function(){try{return !!(window.__ytmpBack && window.__ytmpBack());}catch(e){return false;}})()";

    @Override
    public void onCreate(Bundle savedInstanceState) {
        // Plugins locales (los de npm se registran solos con `cap sync`)
        registerPlugin(YtLoginPlugin.class);
        registerPlugin(AppUpdaterPlugin.class);
        registerPlugin(AudioRoutePlugin.class);
        registerPlugin(LanInfoPlugin.class);
        super.onCreate(savedInstanceState);

        // Sin esto, Atrás cierra la actividad: ahora cierra diálogos y vuelve de pantalla, y en
        // la pantalla principal manda la app a segundo plano (la música sigue sonando).
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                WebView webView = getBridge() != null ? getBridge().getWebView() : null;
                if (webView == null) {
                    moveTaskToBack(true);
                    return;
                }
                webView.evaluateJavascript(BACK_JS, value -> {
                    if ("true".equals(value)) return;
                    if (webView.canGoBack()) webView.goBack();
                    else moveTaskToBack(true);
                });
            }
        });
    }
}
