package io.github.ahzhangjing.echoshelf;

import android.app.Activity;
import android.content.ContentResolver;
import android.content.Context;
import android.content.Intent;
import android.database.Cursor;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.provider.OpenableColumns;
import android.util.Base64;
import android.view.View;
import android.view.Window;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

@CapacitorPlugin(name = "EchoShelfNative")
public class EchoShelfNativePlugin extends Plugin {

    private static final int MAX_FILE_BYTES = 80 * 1024 * 1024; // 80 MB safety cap
    private static final ExecutorService IO_EXECUTOR = Executors.newSingleThreadExecutor();
    private static final List<JSObject> PENDING_FILES = new ArrayList<>();
    private static volatile EchoShelfNativePlugin activeInstance;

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

    @PluginMethod
    public void setThemeStyle(PluginCall call) {
        String theme = call.getString("theme", "paper");
        Activity activity = getActivity();
        if (activity == null) {
            call.resolve();
            return;
        }
        activity.runOnUiThread(() -> {
            int bgColor;
            boolean isLightBar;
            if ("vinyl".equals(theme)) {
                bgColor = Color.parseColor("#141518");
                isLightBar = false;
            } else if ("sepia".equals(theme)) {
                bgColor = Color.parseColor("#EFF4EE");
                isLightBar = true;
            } else {
                bgColor = Color.parseColor("#F7F3EB");
                isLightBar = true;
            }
            Window window = activity.getWindow();
            if (window != null) {
                window.getDecorView().setBackgroundColor(bgColor);
                View decorView = window.getDecorView();
                WindowInsetsControllerCompat controller =
                        WindowCompat.getInsetsController(window, decorView);
                if (controller != null) {
                    controller.setAppearanceLightStatusBars(isLightBar);
                    controller.setAppearanceLightNavigationBars(isLightBar);
                }
            }
            if (getBridge() != null && getBridge().getWebView() != null) {
                getBridge().getWebView().setBackgroundColor(bgColor);
            }
            call.resolve();
        });
    }

    @PluginMethod
    public void consumePendingOpenFiles(PluginCall call) {
        JSArray arr = new JSArray();
        synchronized (PENDING_FILES) {
            for (JSObject item : PENDING_FILES) {
                arr.put(item);
            }
            PENDING_FILES.clear();
        }
        JSObject ret = new JSObject();
        ret.put("files", arr);
        call.resolve(ret);
    }

    public static void handleIncomingIntent(Context context, Intent intent) {
        if (context == null || intent == null) return;
        String action = intent.getAction();
        List<Uri> uris = new ArrayList<>();

        if (Intent.ACTION_VIEW.equals(action)) {
            Uri data = intent.getData();
            if (data != null) uris.add(data);
        } else if (Intent.ACTION_SEND.equals(action)) {
            Uri stream = getParcelableExtraCompat(intent, Intent.EXTRA_STREAM);
            if (stream != null) uris.add(stream);
        } else if (Intent.ACTION_SEND_MULTIPLE.equals(action)) {
            ArrayList<Uri> list = getParcelableArrayListExtraCompat(intent, Intent.EXTRA_STREAM);
            if (list != null) uris.addAll(list);
        }

        if (uris.isEmpty()) return;

        final Context appContext = context.getApplicationContext();
        final String fallbackMime = intent.getType();

        IO_EXECUTOR.execute(() -> {
            for (Uri uri : uris) {
                JSObject payload = readUriAsPayload(appContext, uri, fallbackMime);
                if (payload == null) continue;
                EchoShelfNativePlugin instance = activeInstance;
                if (instance != null && instance.hasListeners("openFile")) {
                    instance.notifyListeners("openFile", payload);
                } else {
                    synchronized (PENDING_FILES) {
                        PENDING_FILES.add(payload);
                    }
                }
            }
        });
    }

    @SuppressWarnings("deprecation")
    private static Uri getParcelableExtraCompat(Intent intent, String key) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            return intent.getParcelableExtra(key, Uri.class);
        }
        return intent.getParcelableExtra(key);
    }

    @SuppressWarnings("deprecation")
    private static ArrayList<Uri> getParcelableArrayListExtraCompat(Intent intent, String key) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            return intent.getParcelableArrayListExtra(key, Uri.class);
        }
        return intent.getParcelableArrayListExtra(key);
    }

    private static JSObject readUriAsPayload(Context context, Uri uri, String fallbackMime) {
        ContentResolver resolver = context.getContentResolver();
        String name = queryDisplayName(resolver, uri);
        if (name == null || name.trim().isEmpty()) {
            String last = uri.getLastPathSegment();
            name = (last != null && !last.trim().isEmpty()) ? last : "imported-file";
        }
        String mimeType = resolver.getType(uri);
        if (mimeType == null || mimeType.trim().isEmpty()) {
            mimeType = (fallbackMime != null && !fallbackMime.trim().isEmpty())
                    ? fallbackMime
                    : "application/octet-stream";
        }

        try (InputStream is = resolver.openInputStream(uri)) {
            if (is == null) return null;
            ByteArrayOutputStream baos = new ByteArrayOutputStream();
            byte[] buffer = new byte[16384];
            int total = 0;
            int read;
            while ((read = is.read(buffer)) != -1) {
                total += read;
                if (total > MAX_FILE_BYTES) {
                    return null;
                }
                baos.write(buffer, 0, read);
            }
            String b64 = Base64.encodeToString(baos.toByteArray(), Base64.NO_WRAP);
            JSObject obj = new JSObject();
            obj.put("name", name);
            obj.put("mimeType", mimeType);
            obj.put("base64", b64);
            return obj;
        } catch (Exception ignored) {
            return null;
        }
    }

    private static String queryDisplayName(ContentResolver resolver, Uri uri) {
        try (Cursor cursor = resolver.query(uri, new String[]{OpenableColumns.DISPLAY_NAME}, null, null, null)) {
            if (cursor != null && cursor.moveToFirst()) {
                int idx = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME);
                if (idx >= 0) return cursor.getString(idx);
            }
        } catch (Exception ignored) {
            // ignore
        }
        return null;
    }
}
