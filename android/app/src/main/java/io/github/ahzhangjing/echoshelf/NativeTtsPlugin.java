package io.github.ahzhangjing.echoshelf;

import android.content.Context;
import android.media.AudioAttributes;
import android.media.AudioManager;
import android.os.Bundle;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import android.speech.tts.Voice;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.ArrayDeque;
import java.util.Locale;
import java.util.Set;

/**
 * Native Android TextToSpeech bridge for EchoShelf.
 * Android System WebView does not expose browser window.speechSynthesis, so this
 * lightweight Capacitor plugin routes TTS playback directly to Android's system TTS engine.
 */
@CapacitorPlugin(name = "NativeTts")
public class NativeTtsPlugin extends Plugin {

    private volatile TextToSpeech tts;
    private volatile boolean isReady = false;
    private volatile boolean initFailed = false;
    private AudioManager audioManager;
    private boolean hasAudioFocus = false;
    private final AudioManager.OnAudioFocusChangeListener focusListener = focusChange -> {
        if (focusChange == AudioManager.AUDIOFOCUS_LOSS
                || focusChange == AudioManager.AUDIOFOCUS_LOSS_TRANSIENT) {
            hasAudioFocus = false;
            if (tts != null) {
                try {
                    tts.stop();
                } catch (Exception ignored) {
                    // ignore
                }
            }
            JSObject data = new JSObject();
            data.put("error", "audio_focus_lost");
            notifyListeners("utteranceError", data);
        }
    };
    private final ArrayDeque<Runnable> pendingSpeaks = new ArrayDeque<>();

    @Override
    public void load() {
        audioManager = (AudioManager) getContext().getSystemService(Context.AUDIO_SERVICE);
        initEngine();
    }

    private synchronized void initEngine() {
        if (tts != null) return;
        initFailed = false;
        AudioAttributes attrs = new AudioAttributes.Builder()
                .setUsage(AudioAttributes.USAGE_MEDIA)
                .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
                .build();
        tts = new TextToSpeech(getContext(), status -> {
            if (status == TextToSpeech.SUCCESS) {
                // TextToSpeech's 3-arg constructor takes an engine package name (String),
                // so apply AudioAttributes after initialization instead.
                tts.setAudioAttributes(attrs);
                isReady = true;
                attachProgressListener();
                ArrayDeque<Runnable> tasks;
                synchronized (NativeTtsPlugin.this) {
                    tasks = new ArrayDeque<>(pendingSpeaks);
                    pendingSpeaks.clear();
                }
                for (Runnable task : tasks) {
                    task.run();
                }
                notifyListeners("ttsReady", new JSObject());
            } else {
                initFailed = true;
                JSObject err = new JSObject();
                err.put("error", "init_failed");
                notifyListeners("utteranceError", err);
            }
        });
    }

    private boolean requestAudioFocus() {
        if (audioManager == null || hasAudioFocus) return true;
        int res = audioManager.requestAudioFocus(
                focusListener, AudioManager.STREAM_MUSIC, AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK);
        hasAudioFocus = res == AudioManager.AUDIOFOCUS_REQUEST_GRANTED;
        return hasAudioFocus;
    }

    private void releaseAudioFocus() {
        if (audioManager != null && hasAudioFocus) {
            audioManager.abandonAudioFocus(focusListener);
            hasAudioFocus = false;
        }
    }

    private void attachProgressListener() {
        if (tts == null) return;
        tts.setOnUtteranceProgressListener(new UtteranceProgressListener() {
            @Override
            public void onStart(String utteranceId) {
                // no-op
            }

            @Override
            public void onDone(String utteranceId) {
                JSObject data = new JSObject();
                data.put("utteranceId", utteranceId != null ? utteranceId : "");
                notifyListeners("utteranceDone", data);
            }

            @Override
            @Deprecated
            public void onError(String utteranceId) {
                emitError(utteranceId, "tts_error");
            }

            @Override
            public void onError(String utteranceId, int errorCode) {
                emitError(utteranceId, "tts_error_" + errorCode);
            }
        });
    }

    private void emitError(String utteranceId, String message) {
        JSObject data = new JSObject();
        data.put("utteranceId", utteranceId != null ? utteranceId : "");
        data.put("error", message);
        notifyListeners("utteranceError", data);
    }

    @PluginMethod
    public void speak(PluginCall call) {
        String text = call.getString("text", "");
        String lang = call.getString("lang", "zh-CN");
        float rate = call.getFloat("rate", 1.0f);
        float pitch = call.getFloat("pitch", 1.0f);
        float volume = call.getFloat("volume", 1.0f);
        String voiceURI = call.getString("voiceURI", "");
        String utteranceId = call.getString("utteranceId", "utt_" + System.currentTimeMillis());

        if (text == null || text.trim().isEmpty()) {
            call.resolve();
            return;
        }

        Runnable speakTask = () -> {
            if (tts == null || !isReady) {
                emitError(utteranceId, "engine_not_ready");
                return;
            }
            try {
                boolean voiceApplied = false;
                if (voiceURI != null && !voiceURI.isEmpty()) {
                    Set<Voice> voices = tts.getVoices();
                    if (voices != null) {
                        for (Voice v : voices) {
                            if (voiceURI.equals(v.getName())) {
                                tts.setVoice(v);
                                voiceApplied = true;
                                break;
                            }
                        }
                    }
                }
                if (!voiceApplied) {
                    Locale locale = Locale.forLanguageTag(lang != null && !lang.isEmpty() ? lang : "zh-CN");
                    int res = tts.setLanguage(locale);
                    if (res == TextToSpeech.LANG_MISSING_DATA || res == TextToSpeech.LANG_NOT_SUPPORTED) {
                        tts.setLanguage(Locale.getDefault());
                    }
                }
                tts.setSpeechRate(Math.max(0.5f, Math.min(2.5f, rate)));
                tts.setPitch(Math.max(0.5f, Math.min(1.8f, pitch)));

                Bundle params = new Bundle();
                params.putFloat(TextToSpeech.Engine.KEY_PARAM_VOLUME, Math.max(0.0f, Math.min(1.0f, volume)));
                if (!requestAudioFocus()) {
                    emitError(utteranceId, "audio_focus_denied");
                    return;
                }
                int maxLen = tts.getMaxSpeechInputLength();
                if (maxLen > 0 && text.length() > maxLen) {
                    int offset = 0;
                    int part = 0;
                    while (offset < text.length()) {
                        int end = Math.min(offset + maxLen, text.length());
                        boolean last = end >= text.length();
                        String piece = text.substring(offset, end);
                        String id = last ? utteranceId : utteranceId + "_p" + part;
                        int queueMode = part == 0 ? TextToSpeech.QUEUE_FLUSH : TextToSpeech.QUEUE_ADD;
                        int res = tts.speak(piece, queueMode, params, id);
                        if (res != TextToSpeech.SUCCESS) {
                            emitError(id, "speak_failed_" + res);
                            return;
                        }
                        offset = end;
                        part++;
                    }
                } else {
                    int res = tts.speak(text, TextToSpeech.QUEUE_FLUSH, params, utteranceId);
                    if (res != TextToSpeech.SUCCESS) {
                        emitError(utteranceId, "speak_failed_" + res);
                        return;
                    }
                }
            } catch (Exception e) {
                emitError(utteranceId, e.getMessage() != null ? e.getMessage() : "speak_exception");
            }
        };

        if (initFailed) {
            tts = null;
            isReady = false;
            initEngine();
        }

        synchronized (this) {
            if (isReady) {
                speakTask.run();
            } else {
                pendingSpeaks.addLast(speakTask);
            }
        }
        call.resolve();
    }

    @PluginMethod
    public void stop(PluginCall call) {
        synchronized (this) {
            pendingSpeaks.clear();
        }
        if (tts != null && isReady) {
            try {
                tts.stop();
            } catch (Exception ignored) {
                // ignore stop errors
            }
        }
        releaseAudioFocus();
        call.resolve();
    }

    @PluginMethod
    public void getVoices(PluginCall call) {
        JSArray arr = new JSArray();
        if (tts != null && isReady) {
            try {
                Set<Voice> voices = tts.getVoices();
                if (voices != null) {
                    for (Voice v : voices) {
                        if (v == null || v.getLocale() == null) continue;
                        JSObject item = new JSObject();
                        item.put("voiceURI", v.getName());
                        item.put("name", v.getLocale().getDisplayName() + " · " + v.getName());
                        item.put("lang", v.getLocale().toLanguageTag());
                        item.put("localService", !v.isNetworkConnectionRequired());
                        arr.put(item);
                    }
                }
            } catch (Exception ignored) {
                // fallback to empty voice list
            }
        }
        JSObject ret = new JSObject();
        ret.put("voices", arr);
        call.resolve(ret);
    }

    @Override
    protected void handleOnDestroy() {
        synchronized (this) {
            pendingSpeaks.clear();
            isReady = false;
        }
        releaseAudioFocus();
        TextToSpeech engine = tts;
        tts = null;
        if (engine != null) {
            try {
                engine.stop();
                engine.shutdown();
            } catch (Exception ignored) {
                // ignore
            }
        }
        super.handleOnDestroy();
    }
}
