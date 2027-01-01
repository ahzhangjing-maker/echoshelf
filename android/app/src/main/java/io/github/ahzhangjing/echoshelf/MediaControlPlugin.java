package io.github.ahzhangjing.echoshelf;

import android.Manifest;
import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Build;
import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "MediaControl")
public class MediaControlPlugin extends Plugin {

    private static MediaControlPlugin activeInstance;
    private static boolean notificationPermissionRequested = false;

    @Override
    public void load() {
        super.load();
        activeInstance = this;
    }

    @Override
    protected void handleOnDestroy() {
        if (activeInstance == this) {
            activeInstance = null;
        }
        super.handleOnDestroy();
    }

    public static void dispatchAction(String action) {
        if (activeInstance != null) {
            JSObject data = new JSObject();
            data.put("action", action);
            activeInstance.notifyListeners("mediaAction", data);
        }
    }

    private void requestNotificationPermissionIfNeeded() {
        if (notificationPermissionRequested) return;
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) return;
        Activity activity = getActivity();
        if (activity == null) return;
        if (ContextCompat.checkSelfPermission(activity, Manifest.permission.POST_NOTIFICATIONS)
                == PackageManager.PERMISSION_GRANTED) {
            notificationPermissionRequested = true;
            return;
        }
        notificationPermissionRequested = true;
        ActivityCompat.requestPermissions(
                activity, new String[]{Manifest.permission.POST_NOTIFICATIONS}, 2102);
    }

    @PluginMethod
    public void updateNotification(PluginCall call) {
        String title = call.getString("title", "EchoShelf");
        String subtitle = call.getString("subtitle", "");
        boolean isPlaying = Boolean.TRUE.equals(call.getBoolean("isPlaying", false));

        if (isPlaying) {
            requestNotificationPermissionIfNeeded();
        }

        Intent intent = new Intent(getContext(), MediaPlaybackService.class);
        intent.setAction(MediaPlaybackService.ACTION_UPDATE);
        intent.putExtra(MediaPlaybackService.EXTRA_TITLE, title);
        intent.putExtra(MediaPlaybackService.EXTRA_SUBTITLE, subtitle);
        intent.putExtra(MediaPlaybackService.EXTRA_PLAYING, isPlaying);

        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                getContext().startForegroundService(intent);
            } else {
                getContext().startService(intent);
            }
        } catch (Exception ignored) {
            // Avoid crashing if background start restriction triggers
        }
        call.resolve();
    }

    @PluginMethod
    public void stopNotification(PluginCall call) {
        Intent intent = new Intent(getContext(), MediaPlaybackService.class);
        intent.setAction(MediaPlaybackService.ACTION_STOP);
        try {
            getContext().startService(intent);
        } catch (Exception ignored) {
            // ignore
        }
        call.resolve();
    }
}
