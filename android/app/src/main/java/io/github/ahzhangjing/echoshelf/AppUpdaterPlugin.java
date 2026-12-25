package io.github.ahzhangjing.echoshelf;

import android.content.Intent;
import android.net.Uri;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Native Android in-app APK updater for EchoShelf.
 * Downloads the latest signed APK with real-time progress events and opens
 * Android's system package installer for seamless in-place upgrades.
 */
@CapacitorPlugin(name = "AppUpdater")
public class AppUpdaterPlugin extends Plugin {

    private final ExecutorService executor = Executors.newSingleThreadExecutor();

    @PluginMethod
    public void downloadAndInstall(PluginCall call) {
        String downloadUrl = call.getString("url", "");
        String version = call.getString("version", "latest");

        if (downloadUrl == null || !downloadUrl.startsWith("https://")) {
            call.reject("仅支持从受信任的 HTTPS 链接下载更新包");
            return;
        }

        executor.execute(() -> {
            HttpURLConnection conn = null;
            try {
                File updatesDir = new File(getContext().getCacheDir(), "updates");
                if (!updatesDir.exists() && !updatesDir.mkdirs()) {
                    call.reject("无法创建临时更新目录");
                    return;
                }

                // Clean up older cached APKs
                File[] existing = updatesDir.listFiles();
                if (existing != null) {
                    for (File old : existing) {
                        //noinspection ResultOfMethodCallIgnored
                        old.delete();
                    }
                }

                String safeVersion = version.replaceAll("[^0-9A-Za-z._-]", "");
                File outFile = new File(updatesDir, "echoshelf-" + safeVersion + ".apk");

                // Follow redirects explicitly (GitHub releases redirect to CDN)
                String currentUrl = downloadUrl;
                int redirects = 0;
                while (redirects < 6) {
                    conn = (HttpURLConnection) new URL(currentUrl).openConnection();
                    conn.setInstanceFollowRedirects(false);
                    conn.setConnectTimeout(15000);
                    conn.setReadTimeout(30000);
                    conn.setRequestProperty("User-Agent", "EchoShelf-Android-Updater");
                    int status = conn.getResponseCode();
                    if (status == HttpURLConnection.HTTP_MOVED_PERM
                        || status == HttpURLConnection.HTTP_MOVED_TEMP
                        || status == HttpURLConnection.HTTP_SEE_OTHER
                        || status == 307
                        || status == 308) {
                        String location = conn.getHeaderField("Location");
                        conn.disconnect();
                        if (location == null || location.isEmpty()) {
                            throw new IllegalStateException("重定向地址为空");
                        }
                        currentUrl = location;
                        redirects++;
                    } else if (status == HttpURLConnection.HTTP_OK) {
                        break;
                    } else {
                        throw new IllegalStateException("下载失败（HTTP " + status + "）");
                    }
                }

                if (conn == null) {
                    throw new IllegalStateException("无法建立更新下载连接");
                }

                long totalBytes = conn.getContentLengthLong();
                long downloaded = 0;
                int lastPercent = -1;

                try (InputStream in = conn.getInputStream();
                     FileOutputStream out = new FileOutputStream(outFile)) {
                    byte[] buffer = new byte[16384];
                    int read;
                    while ((read = in.read(buffer)) != -1) {
                        out.write(buffer, 0, read);
                        downloaded += read;
                        int percent = totalBytes > 0
                            ? (int) Math.min(100, (downloaded * 100L) / totalBytes)
                            : -1;
                        if (percent != lastPercent) {
                            lastPercent = percent;
                            JSObject progress = new JSObject();
                            progress.put("percent", percent);
                            progress.put("downloadedBytes", downloaded);
                            progress.put("totalBytes", totalBytes);
                            notifyListeners("downloadProgress", progress);
                        }
                    }
                    out.flush();
                }

                Uri apkUri = FileProvider.getUriForFile(
                    getContext(),
                    getContext().getPackageName() + ".fileprovider",
                    outFile
                );

                Intent installIntent = new Intent(Intent.ACTION_VIEW);
                installIntent.setDataAndType(apkUri, "application/vnd.android.package-archive");
                installIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
                getContext().startActivity(installIntent);

                JSObject result = new JSObject();
                result.put("startedInstall", true);
                call.resolve(result);
            } catch (Exception e) {
                call.reject("下载或启动安装失败：" + (e.getMessage() != null ? e.getMessage() : "未知错误"));
            } finally {
                if (conn != null) {
                    conn.disconnect();
                }
            }
        });
    }

    @Override
    protected void handleOnDestroy() {
        executor.shutdownNow();
        super.handleOnDestroy();
    }
}
