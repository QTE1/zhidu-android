package com.henanzsb.sprint120;

import android.graphics.Color;
import android.os.Build;
import android.os.Bundle;
import android.view.Window;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

public class MainActivity extends BridgeActivity {
    @Override
    protected void onCreate(Bundle state) {
        registerPlugin(StudyBars.class);
        registerPlugin(StudyServices.class);
        super.onCreate(state);
    }

    @CapacitorPlugin(name = "StudyBars")
    public static class StudyBars extends Plugin {
        @PluginMethod
        public void update(PluginCall call) {
            boolean dark = Boolean.TRUE.equals(call.getBoolean("dark", false));
            getActivity().runOnUiThread(() -> {
                Window window = getActivity().getWindow();
                WindowInsetsControllerCompat bars = WindowCompat.getInsetsController(window, window.getDecorView());
                int surface = dark ? Color.rgb(23,23,23) : Color.WHITE;
                window.setStatusBarColor(Build.VERSION.SDK_INT >= 23 ? surface : Color.BLACK);
                window.setNavigationBarColor(Build.VERSION.SDK_INT >= 26 ? surface : Color.BLACK);
                bars.setAppearanceLightStatusBars(!dark);
                bars.setAppearanceLightNavigationBars(!dark);
                call.resolve();
            });
        }
    }
}
