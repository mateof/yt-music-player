package io.github.mateof.ytmusicplayer.lan;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.net.Inet4Address;
import java.net.InterfaceAddress;
import java.net.NetworkInterface;
import java.util.Collections;

/**
 * Direcciones IPv4 privadas del móvil (wifi, ethernet) con su prefijo, para buscar el servidor
 * en la red local. El WebView no puede saber su IP. No necesita permisos.
 */
@CapacitorPlugin(name = "LanInfo")
public class LanInfoPlugin extends Plugin {

    @PluginMethod
    public void getAddresses(PluginCall call) {
        JSArray out = new JSArray();
        try {
            for (NetworkInterface nif : Collections.list(NetworkInterface.getNetworkInterfaces())) {
                if (!nif.isUp() || nif.isLoopback()) continue;
                for (InterfaceAddress a : nif.getInterfaceAddresses()) {
                    if (!(a.getAddress() instanceof Inet4Address) || !a.getAddress().isSiteLocalAddress()) continue;
                    JSObject o = new JSObject();
                    o.put("ip", a.getAddress().getHostAddress());
                    o.put("prefix", a.getNetworkPrefixLength());
                    o.put("name", nif.getName());
                    out.put(o);
                }
            }
        } catch (Exception e) {
            // Sin direcciones: la app prueba las redes domésticas habituales
        }
        JSObject ret = new JSObject();
        ret.put("addresses", out);
        call.resolve(ret);
    }
}
