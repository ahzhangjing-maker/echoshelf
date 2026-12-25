package io.github.ahzhangjing.echoshelf;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.IBinder;
import androidx.annotation.Nullable;
import androidx.core.app.NotificationCompat;

/**
 * Foreground Media Playback Service for Android:
 * Keeps audiobook & TTS playback alive in background / screen-off and provides notification shade controls.
 */
public class MediaPlaybackService extends Service {

    public static final String CHANNEL_ID = "echoshelf_media_playback";
    public static final int NOTIFICATION_ID = 2101;

    public static final String ACTION_UPDATE = "io.github.ahzhangjing.echoshelf.MEDIA_UPDATE";
    public static final String ACTION_TOGGLE = "io.github.ahzhangjing.echoshelf.MEDIA_TOGGLE";
    public static final String ACTION_PREV = "io.github.ahzhangjing.echoshelf.MEDIA_PREV";
    public static final String ACTION_NEXT = "io.github.ahzhangjing.echoshelf.MEDIA_NEXT";
    public static final String ACTION_STOP = "io.github.ahzhangjing.echoshelf.MEDIA_STOP";

    public static final String EXTRA_TITLE = "title";
    public static final String EXTRA_SUBTITLE = "subtitle";
    public static final String EXTRA_PLAYING = "isPlaying";

    @Override
    public void onCreate() {
        super.onCreate();
        createNotificationChannel();
    }

    private void createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel channel = new NotificationChannel(
                CHANNEL_ID,
                "EchoShelf 后台听书播控",
                NotificationManager.IMPORTANCE_LOW
            );
            channel.setDescription("保持有声书与 TTS 朗读在息屏和后台稳定运行，并提供快捷播控");
            channel.setShowBadge(false);
            NotificationManager nm = getSystemService(NotificationManager.class);
            if (nm != null) {
                nm.createNotificationChannel(channel);
            }
        }
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent == null) {
            return START_NOT_STICKY;
        }
        String action = intent.getAction();
        if (ACTION_TOGGLE.equals(action)) {
            MediaControlPlugin.dispatchAction("toggle-play");
            return START_STICKY;
        } else if (ACTION_PREV.equals(action)) {
            MediaControlPlugin.dispatchAction("prev-chapter");
            return START_STICKY;
        } else if (ACTION_NEXT.equals(action)) {
            MediaControlPlugin.dispatchAction("next-chapter");
            return START_STICKY;
        } else if (ACTION_STOP.equals(action)) {
            MediaControlPlugin.dispatchAction("stop");
            stopForeground(STOP_FOREGROUND_REMOVE);
            stopSelf();
            return START_NOT_STICKY;
        }

        String title = intent.getStringExtra(EXTRA_TITLE);
        String subtitle = intent.getStringExtra(EXTRA_SUBTITLE);
        boolean isPlaying = intent.getBooleanExtra(EXTRA_PLAYING, true);
        if (title == null || title.isEmpty()) title = "EchoShelf 回声书架";
        if (subtitle == null) subtitle = "正在听书";

        Notification notification = buildNotification(title, subtitle, isPlaying);
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                startForeground(
                    NOTIFICATION_ID,
                    notification,
                    ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK
                );
            } else {
                startForeground(NOTIFICATION_ID, notification);
            }
        } catch (Exception ignored) {
            // Gracefully ignore if notification permission is denied on Android 13+
        }
        return START_STICKY;
    }

    private PendingIntent actionPendingIntent(String action, int reqCode) {
        Intent i = new Intent(this, MediaPlaybackService.class);
        i.setAction(action);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE;
        return PendingIntent.getService(this, reqCode, i, flags);
    }

    private Notification buildNotification(String title, String subtitle, boolean isPlaying) {
        Intent openIntent = new Intent(this, MainActivity.class);
        openIntent.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent contentPi = PendingIntent.getActivity(
            this,
            0,
            openIntent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        return new NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(R.mipmap.ic_launcher)
            .setContentTitle(title)
            .setContentText(subtitle)
            .setContentIntent(contentPi)
            .setOngoing(isPlaying)
            .setOnlyAlertOnce(true)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .addAction(android.R.drawable.ic_media_previous, "上一章", actionPendingIntent(ACTION_PREV, 1))
            .addAction(
                isPlaying ? android.R.drawable.ic_media_pause : android.R.drawable.ic_media_play,
                isPlaying ? "暂停" : "播放",
                actionPendingIntent(ACTION_TOGGLE, 2)
            )
            .addAction(android.R.drawable.ic_media_next, "下一章", actionPendingIntent(ACTION_NEXT, 3))
            .build();
    }

    @Nullable
    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
