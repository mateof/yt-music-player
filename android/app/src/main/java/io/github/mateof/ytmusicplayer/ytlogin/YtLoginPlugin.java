package io.github.mateof.ytmusicplayer.ytlogin;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Inicio de sesión de YouTube Music en un WebView nativo propio (YtLoginActivity).
 * Devuelve al JS la cadena de cookies de https://music.youtube.com (incluidas las HttpOnly).
 *
 * Seguridad: las cookies nunca se escriben en logcat; solo viajan en el Intent de resultado
 * (del proceso ":ytlogin" a la app) y en la respuesta al JS.
 */
@CapacitorPlugin(name = "YtLogin")
public class YtLoginPlugin extends Plugin {

    static final String DEFAULT_URL = "https://accounts.google.com/ServiceLogin?continue=https%3A%2F%2Fmusic.youtube.com%2F";

    @PluginMethod
    public void login(PluginCall call) {
        String url = call.getString("url", DEFAULT_URL);
        Uri uri = Uri.parse(url);
        String host = uri.getHost() == null ? "" : uri.getHost();
        boolean allowedHost = host.equals("google.com") || host.endsWith(".google.com") || host.equals("youtube.com") || host.endsWith(".youtube.com");
        if (!"https".equals(uri.getScheme()) || !allowedHost) {
            call.reject("URL de inicio no permitida", "INVALID_URL");
            return;
        }
        boolean defaultClear = getConfig().getBoolean("clearCookiesAfterLogin", true);
        boolean clear = call.getBoolean("clearCookies", defaultClear);
        Intent intent = new Intent(getContext(), YtLoginActivity.class);
        intent.putExtra(YtLoginActivity.EXTRA_URL, url);
        intent.putExtra(YtLoginActivity.EXTRA_CLEAR_AFTER, clear);
        // Si no se guardan cookies entre logins, empezar siempre desde cero
        intent.putExtra(YtLoginActivity.EXTRA_FRESH, call.getBoolean("freshSession", clear));
        startActivityForResult(call, intent, "onLoginResult");
    }

    @ActivityCallback
    private void onLoginResult(PluginCall call, ActivityResult result) {
        if (call == null) return;
        Intent data = result.getData();
        if (result.getResultCode() == Activity.RESULT_OK && data != null) {
            String cookies = data.getStringExtra(YtLoginActivity.RESULT_COOKIES);
            if (cookies != null && !cookies.isEmpty()) {
                JSObject ret = new JSObject();
                ret.put("cookies", cookies);
                ret.put("userAgent", data.getStringExtra(YtLoginActivity.RESULT_USER_AGENT));
                call.resolve(ret);
                return;
            }
        }
        String error = data != null ? data.getStringExtra(YtLoginActivity.RESULT_ERROR) : null;
        if (YtLoginActivity.ERROR_BLOCKED.equals(error)) call.reject("Google no permite iniciar sesión desde aquí", YtLoginActivity.ERROR_BLOCKED);
        else if (error != null) call.reject(error, "ERROR");
        else call.reject("Inicio de sesión cancelado", "CANCELLED");
    }
}
