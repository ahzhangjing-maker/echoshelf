package io.github.ahzhangjing.echoshelf;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.ServiceInfo;
import android.media.AudioManager;
import android.os.Build;
import android.os.IBinder;
import android.util.Log;
import android.support.v4.media.MediaMetadataCompat;
import android.support.v4.media.session.MediaSessionCompat;
import android.support.v4.media.session.PlaybackStateCompat;
import androidx.annotation.Nullable;
import androidx.core.app.NotificationCompat;
import androidx.core.app.ServiceCompat;
import androidx.media.app.NotificationCompat.MediaStyle;

/**
 * Foreground Media Playback Service for Android with native MediaSessionCompat:
 * - Keeps audiobook & TTS playback alive in background / screen-off.
 * - Exposes native Bluetooth earbuds, car steering wheel, and Android lock-screen media controls.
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

    private static final String TAG = "EchoShelfMedia";

    private MediaSessionCompat mediaSession;
    private AudioManager audioManager;
    private boolean hasAudioFocus = false;
    private BroadcastReceiver noisyReceiver;

    private final AudioManager.OnAudioFocusChangeListener focusListener = focusChange -> {
        if (focusChange == AudioManager.AUDIOFOCUS_LOSS
                || focusChange == AudioManager.AUDIOFOCUS_LOSS_TRANSIENT) {
            hasAudioFocus = false;
            MediaControlPlugin.dispatchAction("pause");
        }
    };

    @Override
    public void onCreate() {
        super.onCreate();
        createNotificationChannel();
        initMediaSession();
        audioManager = (AudioManager) getSystemService(Context.AUDIO_SERVICE);
        noisyReceiver = new BroadcastReceiver() {
            @Override
            public void onReceive(Context context, Intent intent) {
                // Headphones unplugged: pause instead of blasting audio from the speaker
                MediaControlPlugin.dispatchAction("pause");
            }
        };
        IntentFilter filter = new IntentFilter(AudioManager.ACTION_AUDIO_BECOMING_NOISY);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            registerReceiver(noisyReceiver, filter, Context.RECEIVER_NOT_EXPORTED);
        } else {
            registerReceiver(noisyReceiver, filter);
        }
    }

    private void initMediaSession() {
        mediaSession = new MediaSessionCompat(this, "EchoShelfMediaSession");
        mediaSession.setCallback(new MediaSessionCompat.Callback() {
            @Override
            public void onPlay() {
                MediaControlPlugin.dispatchAction("play");
            }

            @Override
            public void onPause() {
                MediaControlPlugin.dispatchAction("pause");
            }

            @Override
            public void onSkipToPrevious() {
                MediaControlPlugin.dispatchAction("prev-chapter");
            }

            @Override
            public void onSkipToNext() {
                MediaControlPlugin.dispatchAction("next-chapter");
            }

            @Override
            public void onStop() {
                MediaControlPlugin.dispatchAction("stop");
                ServiceCompat.stopForeground(MediaPlaybackService.this, ServiceCompat.STOP_FOREGROUND_REMOVE);
                stopSelf();
            }
        });
        mediaSession.setActive(true);
    }

    @Override
    public void onDestroy() {
        if (noisyReceiver != null) {
            try {
                unregisterReceiver(noisyReceiver);
            } catch (Exception ignored) {
                // receiver may not be registered
            }
            noisyReceiver = null;
        }
        if (audioManager != null && hasAudioFocus) {
            audioManager.abandonAudioFocus(focusListener);
            hasAudioFocus = false;
        }
        if (mediaSession != null) {
            mediaSession.setActive(false);
            mediaSession.release();
            mediaSession = null;
        }
        super.onDestroy();
    }

    private void createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel channel = new NotificationChannel(
                CHANNEL_ID,
                "EchoShelf 后台听书播控",
                NotificationManager.IMPORTANCE_LOW
            );
            channel.setDescription("保持有声书与 TTS 朗读在息屏、蓝牙耳机与车载场景下稳定运行");
            channel.setShowBadge(false);
            NotificationManager nm = getSystemService(NotificationManager.class);
            if (nm != null) {
                nm.createNotificationChannel(channel);
            }
        }
    }

    private void updateSessionState(String title, String subtitle, boolean isPlaying) {
        if (mediaSession == null) return;

        MediaMetadataCompat metadata = new MediaMetadataCompat.Builder()
            .putString(MediaMetadataCompat.METADATA_KEY_TITLE, title)
            .putString(MediaMetadataCompat.METADATA_KEY_ARTIST, subtitle)
            .putString(MediaMetadataCompat.METADATA_KEY_ALBUM, "EchoShelf")
            .build();
        mediaSession.setMetadata(metadata);

        long actions = PlaybackStateCompat.ACTION_PLAY
            | PlaybackStateCompat.ACTION_PAUSE
            | PlaybackStateCompat.ACTION_PLAY_PAUSE
            | PlaybackStateCompat.ACTION_SKIP_TO_PREVIOUS
            | PlaybackStateCompat.ACTION_SKIP_TO_NEXT
            | PlaybackStateCompat.ACTION_STOP;

        int state = isPlaying ? PlaybackStateCompat.STATE_PLAYING : PlaybackStateCompat.STATE_PAUSED;
        PlaybackStateCompat playbackState = new PlaybackStateCompat.Builder()
            .setActions(actions)
            .setState(state, PlaybackStateCompat.PLAYBACK_POSITION_UNKNOWN, isPlaying ? 1.0f : 0.0f)
            .build();
        mediaSession.setPlaybackState(playbackState);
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
            ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_REMOVE);
            stopSelf();
            return START_NOT_STICKY;
        }

        String title = intent.getStringExtra(EXTRA_TITLE);
        String subtitle = intent.getStringExtra(EXTRA_SUBTITLE);
        boolean isPlaying = intent.getBooleanExtra(EXTRA_PLAYING, true);
        if (title == null || title.isEmpty()) title = "EchoShelf · 回音";
        if (subtitle == null) subtitle = "正在听书";

        updateSessionState(title, subtitle, isPlaying);

        if (isPlaying && audioManager != null && !hasAudioFocus) {
            int res = audioManager.requestAudioFocus(
                focusListener, AudioManager.STREAM_MUSIC, AudioManager.AUDIOFOCUS_GAIN);
            hasAudioFocus = res == AudioManager.AUDIOFOCUS_REQUEST_GRANTED;
        }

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
        } catch (Exception e) {
            // Never leave a foreground service running without a valid notification:
            // Android 13+ will kill the process and discard playback state.
            Log.w(TAG, "startForeground failed, stopping service: " + e.getMessage());
            ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_REMOVE);
            stopSelf();
            return START_NOT_STICKY;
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

        MediaStyle style = new MediaStyle().setShowActionsInCompactView(0, 1, 2);
        if (mediaSession != null) {
            style.setMediaSession(mediaSession.getSessionToken());
        }

        return new NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(R.mipmap.ic_launcher)
            .setContentTitle(title)
            .setContentText(subtitle)
            .setContentIntent(contentPi)
            .setOngoing(isPlaying)
            .setOnlyAlertOnce(true)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setStyle(style)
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
