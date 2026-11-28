package io.github.mateof.ytmusicplayer.audio;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.media.AudioManager;
import androidx.core.content.ContextCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Avisa al JS ("becomingNoisy") cuando el audio va a pasar al altavoz del móvil: se desconectan
 * unos auriculares Bluetooth o con cable. El WebView no pausa solo, así que sin esto la música
 * seguiría sonando por el altavoz.
 */
@CapacitorPlugin(name = "AudioRoute")
public class AudioRoutePlugin extends Plugin {

    private final BroadcastReceiver receiver = new BroadcastReceiver() {
        @Override
        public void onReceive(Context context, Intent intent) {
            if (AudioManager.ACTION_AUDIO_BECOMING_NOISY.equals(intent.getAction())) {
                notifyListeners("becomingNoisy", new JSObject());
            }
        }
    };
    private boolean registered = false;

    @Override
    public void load() {
        // Difusión protegida del sistema: llega aunque el receptor no esté exportado
        ContextCompat.registerReceiver(getContext(), receiver, new IntentFilter(AudioManager.ACTION_AUDIO_BECOMING_NOISY), ContextCompat.RECEIVER_NOT_EXPORTED);
        registered = true;
    }

    @Override
    protected void handleOnDestroy() {
        if (registered) {
            getContext().unregisterReceiver(receiver);
            registered = false;
        }
    }
}
