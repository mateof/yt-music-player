package io.github.mateof.ytmusicplayer;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;
import io.github.mateof.ytmusicplayer.audio.AudioRoutePlugin;
import io.github.mateof.ytmusicplayer.updater.AppUpdaterPlugin;
import io.github.mateof.ytmusicplayer.ytlogin.YtLoginPlugin;

public class MainActivity extends BridgeActivity {

    @Override
    public void onCreate(Bundle savedInstanceState) {
        // Plugins locales (los de npm se registran solos con `cap sync`)
        registerPlugin(YtLoginPlugin.class);
        registerPlugin(AppUpdaterPlugin.class);
        registerPlugin(AudioRoutePlugin.class);
        super.onCreate(savedInstanceState);
    }
}
