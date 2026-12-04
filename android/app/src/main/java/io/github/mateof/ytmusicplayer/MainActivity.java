package io.github.mateof.ytmusicplayer;

import android.os.Bundle;
import android.view.View;
import android.webkit.WebView;
import androidx.activity.OnBackPressedCallback;
import com.getcapacitor.BridgeActivity;
import io.github.mateof.ytmusicplayer.audio.AudioRoutePlugin;
import io.github.mateof.ytmusicplayer.lan.LanInfoPlugin;
import io.github.mateof.ytmusicplayer.settings.AppSettingsPlugin;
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
        registerPlugin(AppSettingsPlugin.class);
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

    /**
     * Al pasar a segundo plano (Inicio o pantalla apagada) el sistema marca la WebView como oculta y, si
     * no suena nada, Chromium congela la página al poco más de un minuto: con la música en pausa, el «play»
     * de los auriculares, la notificación o la pantalla de bloqueo llega al plugin pero el JS no lo atiende
     * hasta abrir la app. Se mantiene la página como visible: no dibuja nada (no hay ventana), pero sigue
     * respondiendo. Sin reproducción el servicio en primer plano no está activo y Android congela el
     * proceso entero igualmente, así que no gasta batería de más.
     */
    @Override
    public void onStop() {
        super.onStop();
        WebView webView = getBridge() != null ? getBridge().getWebView() : null;
        if (webView != null) webView.post(() -> webView.dispatchWindowVisibilityChanged(View.VISIBLE));
    }
}
