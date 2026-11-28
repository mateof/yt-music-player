package io.github.mateof.ytmusicplayer.updater;

import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.content.pm.Signature;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import androidx.activity.result.ActivityResult;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.HashSet;
import java.util.Set;

/**
 * Actualizaciones de la app fuera de Google Play: descarga el APK de la GitHub Release y abre el
 * instalador del sistema (Android siempre pide confirmación al usuario).
 *
 * Antes de instalar comprueba que el APK es de esta app, más nuevo y firmado con la misma clave:
 * si la firma no coincide Android rechazaría la actualización con un error poco claro.
 */
@CapacitorPlugin(name = "AppUpdater")
public class AppUpdaterPlugin extends Plugin {

    private static final String DIR = "updates";
    private static final int MAX_REDIRECTS = 5;

    @PluginMethod
    public void canInstall(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("allowed", canRequestInstalls());
        call.resolve(ret);
    }

    /** Abre el ajuste "Instalar apps desconocidas" de esta app y resuelve al volver. */
    @PluginMethod
    public void openInstallSettings(PluginCall call) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
            JSObject ret = new JSObject();
            ret.put("allowed", true);
            call.resolve(ret);
            return;
        }
        Intent intent = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + getContext().getPackageName()));
        startActivityForResult(call, intent, "onInstallSettingsResult");
    }

    @ActivityCallback
    private void onInstallSettingsResult(PluginCall call, ActivityResult result) {
        if (call == null) return;
        JSObject ret = new JSObject();
        ret.put("allowed", canRequestInstalls());
        call.resolve(ret);
    }

    /** Descarga el APK (https) a la caché, emitiendo "downloadProgress", y lo valida. */
    @PluginMethod
    public void download(PluginCall call) {
        String url = call.getString("url");
        if (url == null || !url.startsWith("https://")) {
            call.reject("URL de descarga no válida", "INVALID_URL");
            return;
        }
        new Thread(() -> {
            File dir = new File(getContext().getCacheDir(), DIR);
            File part = new File(dir, "update.apk.part");
            File apk = new File(dir, "update.apk");
            try {
                if (!dir.exists() && !dir.mkdirs()) throw new Exception("No se pudo crear la carpeta de descargas");
                downloadTo(url, part);
                if (apk.exists()) apk.delete();
                if (!part.renameTo(apk)) throw new Exception("No se pudo guardar la descarga");
                String problem = validate(apk);
                if (problem != null) {
                    apk.delete();
                    call.reject(problem.substring(problem.indexOf(':') + 1), problem.substring(0, problem.indexOf(':')));
                    return;
                }
                JSObject ret = new JSObject();
                ret.put("path", apk.getAbsolutePath());
                call.resolve(ret);
            } catch (Exception e) {
                part.delete();
                call.reject(e.getMessage() != null ? e.getMessage() : "Error de descarga", "DOWNLOAD_FAILED");
            }
        }, "app-updater").start();
    }

    /** Abre el instalador del sistema con el APK descargado. */
    @PluginMethod
    public void install(PluginCall call) {
        File apk = new File(new File(getContext().getCacheDir(), DIR), "update.apk");
        if (!apk.exists()) {
            call.reject("No hay ninguna actualización descargada", "NOT_DOWNLOADED");
            return;
        }
        if (!canRequestInstalls()) {
            call.reject("Falta el permiso para instalar apps", "NEEDS_PERMISSION");
            return;
        }
        Uri uri = FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", apk);
        Intent intent = new Intent(Intent.ACTION_VIEW);
        intent.setDataAndType(uri, "application/vnd.android.package-archive");
        intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
        getContext().startActivity(intent);
        call.resolve();
    }

    private boolean canRequestInstalls() {
        return Build.VERSION.SDK_INT < Build.VERSION_CODES.O || getContext().getPackageManager().canRequestPackageInstalls();
    }

    private void downloadTo(String url, File out) throws Exception {
        HttpURLConnection conn = null;
        String current = url;
        // Las descargas de GitHub redirigen a otro host (objects.githubusercontent.com)
        for (int i = 0; i <= MAX_REDIRECTS; i++) {
            conn = (HttpURLConnection) new URL(current).openConnection();
            conn.setInstanceFollowRedirects(false);
            conn.setConnectTimeout(15000);
            conn.setReadTimeout(30000);
            conn.setRequestProperty("Accept", "application/octet-stream");
            int code = conn.getResponseCode();
            if (code >= 300 && code < 400) {
                String location = conn.getHeaderField("Location");
                conn.disconnect();
                if (location == null) throw new Exception("Redirección sin destino");
                current = new URL(new URL(current), location).toString();
                if (!current.startsWith("https://")) throw new Exception("Redirección insegura");
                continue;
            }
            if (code != 200) throw new Exception("HTTP " + code);
            break;
        }
        if (conn == null) throw new Exception("Demasiadas redirecciones");
        long total = conn.getContentLengthLong();
        long done = 0;
        long lastEmit = 0;
        try (InputStream in = conn.getInputStream(); OutputStream os = new FileOutputStream(out)) {
            byte[] buf = new byte[64 * 1024];
            int n;
            while ((n = in.read(buf)) != -1) {
                os.write(buf, 0, n);
                done += n;
                long now = System.currentTimeMillis();
                if (now - lastEmit > 250) {
                    lastEmit = now;
                    emitProgress(done, total);
                }
            }
        } finally {
            conn.disconnect();
        }
        emitProgress(done, total);
    }

    private void emitProgress(long done, long total) {
        JSObject p = new JSObject();
        p.put("downloaded", done);
        p.put("total", total);
        notifyListeners("downloadProgress", p);
    }

    /** null si se puede instalar; si no, "CODIGO:mensaje". */
    @SuppressWarnings("deprecation")
    private String validate(File apk) throws Exception {
        PackageManager pm = getContext().getPackageManager();
        int flags = Build.VERSION.SDK_INT >= Build.VERSION_CODES.P ? PackageManager.GET_SIGNING_CERTIFICATES : PackageManager.GET_SIGNATURES;
        PackageInfo update = pm.getPackageArchiveInfo(apk.getAbsolutePath(), flags);
        if (update == null) return "INVALID_APK:El fichero descargado no es un APK válido";
        PackageInfo installed = pm.getPackageInfo(getContext().getPackageName(), flags);
        if (!getContext().getPackageName().equals(update.packageName)) return "INVALID_APK:El APK no corresponde a esta app";
        if (versionCode(update) <= versionCode(installed)) return "NOT_NEWER:La versión descargada no es más nueva que la instalada";
        if (!signatures(update).equals(signatures(installed))) {
            return "SIGNATURE_MISMATCH:La actualización está firmada con otra clave: hay que desinstalar la app e instalar la nueva versión";
        }
        return null;
    }

    @SuppressWarnings("deprecation")
    private static long versionCode(PackageInfo info) {
        return Build.VERSION.SDK_INT >= Build.VERSION_CODES.P ? info.getLongVersionCode() : info.versionCode;
    }

    @SuppressWarnings("deprecation")
    private static Set<String> signatures(PackageInfo info) {
        Signature[] sigs;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            sigs = info.signingInfo == null ? null
                : info.signingInfo.hasMultipleSigners() ? info.signingInfo.getApkContentsSigners() : info.signingInfo.getSigningCertificateHistory();
        } else {
            sigs = info.signatures;
        }
        Set<String> out = new HashSet<>();
        if (sigs != null) for (Signature s : sigs) out.add(s.toCharsString());
        return out;
    }
}
