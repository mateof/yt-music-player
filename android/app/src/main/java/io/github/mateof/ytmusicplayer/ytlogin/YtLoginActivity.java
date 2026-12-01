package io.github.mateof.ytmusicplayer.ytlogin;

import android.annotation.SuppressLint;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.util.Log;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.CookieManager;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebStorage;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.ImageButton;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;
import androidx.activity.OnBackPressedCallback;
import androidx.appcompat.app.AppCompatActivity;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.webkit.UserAgentMetadata;
import androidx.webkit.WebSettingsCompat;
import androidx.webkit.WebViewFeature;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * WebView de login separada de la WebView de la app: corre en el proceso ":ytlogin" con su propio
 * directorio de datos (no carga código de la app ni expone el puente de Capacitor). Cuando music.youtube.com tiene cookie SAPISID / __Secure-3PAPISID devuelve las
 * cookies y, opcionalmente, borra el almacén de cookies para no dejar la sesión en el móvil.
 */
public class YtLoginActivity extends AppCompatActivity {

    static final String EXTRA_URL = "url";
    static final String EXTRA_CLEAR_AFTER = "clearAfter";
    static final String EXTRA_FRESH = "fresh";
    static final String RESULT_COOKIES = "cookies";
    static final String RESULT_USER_AGENT = "userAgent";
    static final String RESULT_ERROR = "error";
    /** Google rechazó el inicio de sesión en este navegador («puede no ser seguro»). */
    static final String ERROR_BLOCKED = "BLOCKED";

    private static final String TAG = "YtLogin";
    private static final String MUSIC_URL = "https://music.youtube.com";
    private static final long POLL_MS = 1500;
    private static boolean dataDirConfigured;

    private final Handler handler = new Handler(Looper.getMainLooper());
    private WebView webView;
    private ProgressBar progress;
    private boolean clearAfter;
    private boolean finished;
    private String userAgent;

    private final Runnable poll = new Runnable() {
        @Override
        public void run() {
            checkSession();
            if (!finished) handler.postDelayed(this, POLL_MS);
        }
    };

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        // Android 9+ exige un directorio de datos distinto por proceso que use WebView
        if (!dataDirConfigured && Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            try {
                WebView.setDataDirectorySuffix("ytlogin");
            } catch (IllegalStateException ignored) {
                // WebView ya inicializado en este proceso
            }
            dataDirConfigured = true;
        }
        super.onCreate(savedInstanceState);
        Intent intent = getIntent();
        String url = intent.getStringExtra(EXTRA_URL);
        final String startUrl = url != null ? url : YtLoginPlugin.DEFAULT_URL;
        clearAfter = intent.getBooleanExtra(EXTRA_CLEAR_AFTER, true);
        boolean fresh = intent.getBooleanExtra(EXTRA_FRESH, true);

        buildUi();

        CookieManager cookies = CookieManager.getInstance();
        cookies.setAcceptCookie(true);
        cookies.setAcceptThirdPartyCookies(webView, true);

        WebSettings s = webView.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setSupportMultipleWindows(false);
        s.setJavaScriptCanOpenWindowsAutomatically(false);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        userAgent = chromeUserAgent(WebSettings.getDefaultUserAgent(this));
        s.setUserAgentString(userAgent);
        applyAntiEmbeddedTweaks(s);

        webView.setWebViewClient(new LoginClient());
        webView.setWebChromeClient(
            new WebChromeClient() {
                @Override
                public void onProgressChanged(WebView view, int newProgress) {
                    progress.setProgress(newProgress);
                    progress.setVisibility(newProgress >= 100 ? View.INVISIBLE : View.VISIBLE);
                }
            }
        );

        getOnBackPressedDispatcher()
            .addCallback(
                this,
                new OnBackPressedCallback(true) {
                    @Override
                    public void handleOnBackPressed() {
                        if (webView != null && webView.canGoBack()) webView.goBack();
                        else cancel();
                    }
                }
            );

        if (fresh) {
            // Empezar sin sesión previa (p. ej. restos de un intento anterior)
            WebStorage.getInstance().deleteAllData();
            cookies.removeAllCookies((removed) -> {
                if (webView != null) webView.loadUrl(startUrl);
            });
        } else {
            webView.loadUrl(startUrl);
        }
    }

    private void buildUi() {
        int pad = dp(8);
        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(Color.parseColor("#141012"));

        LinearLayout bar = new LinearLayout(this);
        bar.setOrientation(LinearLayout.HORIZONTAL);
        bar.setGravity(Gravity.CENTER_VERTICAL);
        bar.setPadding(pad, pad, pad, pad);

        ImageButton close = new ImageButton(this);
        close.setImageResource(android.R.drawable.ic_menu_close_clear_cancel);
        close.setBackgroundColor(Color.TRANSPARENT);
        close.setContentDescription("Cancelar");
        close.setOnClickListener((v) -> cancel());
        bar.addView(close, new LinearLayout.LayoutParams(dp(48), dp(48)));

        TextView title = new TextView(this);
        title.setText("Iniciar sesión en YouTube Music");
        title.setTextColor(Color.WHITE);
        title.setTextSize(TypedValue.COMPLEX_UNIT_SP, 17);
        title.setPadding(pad, 0, pad, 0);
        bar.addView(title, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
        root.addView(bar, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));

        progress = new ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal);
        progress.setMax(100);
        root.addView(progress, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(3)));

        webView = new WebView(this);
        root.addView(webView, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f));

        // Android 15+ fuerza edge-to-edge: respetar barras del sistema y teclado
        ViewCompat.setOnApplyWindowInsetsListener(root, (v, insets) -> {
            Insets i = insets.getInsets(WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.ime());
            v.setPadding(i.left, i.top, i.right, i.bottom);
            return WindowInsetsCompat.CONSUMED;
        });
        setContentView(root);
    }

    /**
     * Google bloquea el login en WebViews embebidos ("Este navegador o esta aplicación pueden no ser
     * seguros"). Se usa el user-agent reducido de Chrome para Android, sin "; wv" ni "Version/4.0".
     */
    static String chromeUserAgent(String webViewUa) {
        String major = "130";
        Matcher m = Pattern.compile("Chrome/(\\d+)").matcher(webViewUa == null ? "" : webViewUa);
        if (m.find()) major = m.group(1);
        return "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/" + major + ".0.0.0 Mobile Safari/537.36";
    }

    private void applyAntiEmbeddedTweaks(WebSettings s) {
        // Sin cabecera X-Requested-With (delata el WebView con el applicationId)
        try {
            if (WebViewFeature.isFeatureSupported(WebViewFeature.REQUESTED_WITH_HEADER_ALLOW_LIST)) {
                WebSettingsCompat.setRequestedWithHeaderOriginAllowList(s, Collections.emptySet());
            }
        } catch (Throwable t) {
            Log.w(TAG, "No se pudo desactivar X-Requested-With");
        }
        // Client Hints (Sec-CH-UA) como Chrome en vez de "Android WebView"
        try {
            if (WebViewFeature.isFeatureSupported(WebViewFeature.USER_AGENT_METADATA)) {
                String major = userAgent.replaceAll(".*Chrome/(\\d+).*", "$1");
                String full = major + ".0.0.0";
                List<UserAgentMetadata.BrandVersion> brands = new ArrayList<>();
                brands.add(new UserAgentMetadata.BrandVersion.Builder().setBrand("Chromium").setMajorVersion(major).setFullVersion(full).build());
                brands.add(new UserAgentMetadata.BrandVersion.Builder().setBrand("Google Chrome").setMajorVersion(major).setFullVersion(full).build());
                brands.add(new UserAgentMetadata.BrandVersion.Builder().setBrand("Not_A Brand").setMajorVersion("24").setFullVersion("24.0.0.0").build());
                UserAgentMetadata meta = new UserAgentMetadata.Builder(WebSettingsCompat.getUserAgentMetadata(s))
                    .setBrandVersionList(brands)
                    .setFullVersion(full)
                    .setMobile(true)
                    .build();
                WebSettingsCompat.setUserAgentMetadata(s, meta);
            }
        } catch (Throwable t) {
            Log.w(TAG, "No se pudieron ajustar los Client Hints");
        }
    }

    private final class LoginClient extends WebViewClient {

        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            String scheme = request.getUrl().getScheme();
            // Solo navegación web dentro del login; intent://, market://, etc. se ignoran
            return !("https".equals(scheme) || "http".equals(scheme));
        }

        @Override
        public void onPageStarted(WebView view, String url, Bitmap favicon) {
            if (isBlockedUrl(url)) { fail(ERROR_BLOCKED); return; }
            startPolling(url);
        }

        @Override
        public void onPageFinished(WebView view, String url) {
            startPolling(url);
            checkSession();
        }

        @Override
        public void doUpdateVisitedHistory(WebView view, String url, boolean isReload) {
            if (isBlockedUrl(url)) { fail(ERROR_BLOCKED); return; }
            startPolling(url);
        }
    }

    private void startPolling(String url) {
        handler.removeCallbacks(poll);
        if (isMusicUrl(url) && !finished) handler.postDelayed(poll, POLL_MS);
    }

    /**
     * Página de Google «Este navegador o esta aplicación pueden no ser seguros» (/signin/rejected) o
     * error de OAuth disallowed_useragent: no se puede seguir aquí.
     */
    static boolean isBlockedUrl(String url) {
        if (url == null) return false;
        Uri u = Uri.parse(url);
        String host = u.getHost() == null ? "" : u.getHost();
        String path = u.getPath() == null ? "" : u.getPath();
        return host.equals("accounts.google.com") && (path.contains("/signin/rejected") || url.contains("disallowed_useragent"));
    }

    private void fail(String code) {
        if (finished) return;
        finished = true;
        handler.removeCallbacks(poll);
        Log.i(TAG, "Inicio de sesión rechazado por Google: " + code);
        Intent data = new Intent();
        data.putExtra(RESULT_ERROR, code);
        setResult(RESULT_CANCELED, data);
        finishAndMaybeClear();
    }

    private static boolean isMusicUrl(String url) {
        if (url == null) return false;
        String host = Uri.parse(url).getHost();
        return "music.youtube.com".equals(host);
    }

    private void checkSession() {
        if (finished || webView == null || !isMusicUrl(webView.getUrl())) return;
        String cookies = CookieManager.getInstance().getCookie(MUSIC_URL);
        if (cookies == null) return;
        boolean hasAuth = false;
        for (String part : cookies.split(";")) {
            String name = part.trim().split("=", 2)[0];
            if (name.equals("SAPISID") || name.equals("__Secure-3PAPISID")) {
                hasAuth = true;
                break;
            }
        }
        if (!hasAuth) return;
        finished = true;
        handler.removeCallbacks(poll);
        Log.i(TAG, "Sesión de YouTube Music detectada"); // nunca registrar el valor de las cookies
        Intent data = new Intent();
        data.putExtra(RESULT_COOKIES, cookies);
        data.putExtra(RESULT_USER_AGENT, userAgent);
        setResult(RESULT_OK, data);
        finishAndMaybeClear();
    }

    private void cancel() {
        if (finished) return;
        finished = true;
        setResult(RESULT_CANCELED);
        finishAndMaybeClear();
    }

    private void finishAndMaybeClear() {
        if (webView != null) webView.stopLoading();
        CookieManager cm = CookieManager.getInstance();
        if (!clearAfter) {
            cm.flush();
            finish();
            return;
        }
        // Borrar todo el estado del WebView de login (proceso propio, no afecta a la app). Sin cerrar
        // sesión en Google: así las cookies enviadas al servidor siguen siendo válidas.
        if (webView != null) {
            webView.clearHistory();
            webView.clearFormData();
            webView.clearCache(true);
        }
        WebStorage.getInstance().deleteAllData();
        cm.removeAllCookies((removed) -> {
            cm.flush();
            finish();
        });
    }

    @Override
    protected void onDestroy() {
        handler.removeCallbacksAndMessages(null);
        if (webView != null) {
            webView.stopLoading();
            ViewGroup parent = (ViewGroup) webView.getParent();
            if (parent != null) parent.removeView(webView);
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }

    private int dp(int v) {
        return Math.round(TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, v, getResources().getDisplayMetrics()));
    }
}
