package io.github.tr33k.smartlgremote;

import android.content.res.Configuration;
import android.os.Bundle;
import android.view.KeyEvent;

import androidx.activity.OnBackPressedCallback;
import androidx.core.content.ContextCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsControllerCompat;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    /** Set by the web app (TrustSocket.setVolumeKeys) while it is connected to a TV. */
    static volatile boolean volumeKeys = false;

    // The phone's volume buttons control the TV while the app is connected to one.
    @Override
    public boolean dispatchKeyEvent(KeyEvent event) {
        int code = event.getKeyCode();
        boolean volume = code == KeyEvent.KEYCODE_VOLUME_UP || code == KeyEvent.KEYCODE_VOLUME_DOWN;
        if (volume && volumeKeys && getBridge() != null && getBridge().getWebView() != null) {
            if (event.getAction() == KeyEvent.ACTION_DOWN) {
                String direction = code == KeyEvent.KEYCODE_VOLUME_UP ? "up" : "down";
                getBridge().getWebView().evaluateJavascript("window.__tvVolume && window.__tvVolume('" + direction + "')", null);
            }
            return true; // consumed: the phone's own volume stays as it is
        }
        return super.dispatchKeyEvent(event);
    }

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(TrustSocketPlugin.class);
        super.onCreate(savedInstanceState);
        // Back closes a sheet or goes back one screen; on the first screen it sends the app to the background.
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                if (getBridge() == null || getBridge().getWebView() == null) { moveTaskToBack(true); return; }
                getBridge().getWebView().evaluateJavascript("window.__tvBack ? window.__tvBack() : false", value -> {
                    if (!"true".equals(value)) moveTaskToBack(true);
                });
            }
        });
    }

    // This activity handles uiMode itself (so a theme switch does not reload the page), which means the theme's
    // status/navigation bar colours are not re-applied. Do it here so the bars follow light/dark while the app is open.
    @Override
    public void onConfigurationChanged(Configuration newConfig) {
        super.onConfigurationChanged(newConfig);
        applySystemBars();
    }

    private void applySystemBars() {
        boolean night = (getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES;
        int bg = ContextCompat.getColor(this, R.color.tv_bg);
        getWindow().setStatusBarColor(bg);
        getWindow().setNavigationBarColor(bg);
        WindowInsetsControllerCompat c = WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
        c.setAppearanceLightStatusBars(!night);
        c.setAppearanceLightNavigationBars(!night);
    }
}
