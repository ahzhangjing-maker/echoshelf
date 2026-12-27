package io.github.ahzhangjing.echoshelf;

import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.content.pm.Signature;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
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
import java.security.MessageDigest;
import java.util.HashSet;
import java.util.Locale;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Native Android in-app APK updater for EchoShelf.
 * Downloads the latest signed APK with real-time progress events and opens
 * Android's system package installer for seamless in-place upgrades.
 *
 * Security hardening:
 * - Every hop (initial URL + redirects) must be HTTPS on an allow-listed GitHub host.
 * - The downloaded APK must match the installed package name AND signing certificate.
 * - Optional SHA-256 (from the GitHub release asset digest) is verified before install.
 * - Requires the user to allow "install unknown apps" (Android 8+).
 */
@CapacitorPlugin(name = "AppUpdater")
public class AppUpdaterPlugin extends Plugin {

    private static final int MAX_REDIRECTS = 6;
    private static final long MAX_APK_BYTES = 512L * 1024 * 1024; // 512 MB sanity cap
    private static final String REPO_RELEASES_PREFIX = "/ahzhangjing-maker/echoshelf/releases/";

    private final ExecutorService executor = Executors.newSingleThreadExecutor();

    private static boolean isAllowedDownloadUrl(URL url) {
        if (url == null || !"https".equalsIgnoreCase(url.getProtocol())) {
            return false;
        }
        String host = url.getHost() == null ? "" : url.getHost().toLowerCase(Locale.ROOT);
        if ("github.com".equals(host)) {
            String path = url.getPath() == null ? "" : url.getPath();
            return path.startsWith(REPO_RELEASES_PREFIX);
        }
        return "objects.githubusercontent.com".equals(host)
            || "release-assets.githubusercontent.com".equals(host)
            || "github-releases.githubusercontent.com".equals(host);
    }

    private static String hex(byte[] bytes) {
        StringBuilder sb = new StringBuilder(bytes.length * 2);
        for (byte b : bytes) {
            sb.append(String.format(Locale.ROOT, "%02x", b));
        }
        return sb.toString();
    }

    @SuppressWarnings("deprecation")
    private static Set<String> extractCertSha256(PackageInfo info) throws Exception {
        Signature[] signatures = null;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P && info.signingInfo != null) {
            signatures = info.signingInfo.getApkContentsSigners();
        }
        if (signatures == null) {
            signatures = info.signatures;
        }
        Set<String> out = new HashSet<>();
        if (signatures == null) {
            return out;
        }
        MessageDigest sha256 = MessageDigest.getInstance("SHA-256");
        for (Signature sig : signatures) {
            if (sig != null) {
                out.add(hex(sha256.digest(sig.toByteArray())));
            }
        }
        return out;
    }

    private void openUnknownSourcesSettings() {
        try {
            Intent settingsIntent = new Intent(
                Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                Uri.parse("package:" + getContext().getPackageName())
            );
            settingsIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(settingsIntent);
        } catch (Exception ignored) {
            // Best-effort: the caller still rejects with an actionable message.
        }
    }

    /**
     * Follow redirects manually while re-validating scheme + host on every hop.
     * Returns a connected HttpURLConnection that has responded with HTTP 200.
     */
    private HttpURLConnection openFollowingRedirects(String initialUrl) throws Exception {
        URL current = new URL(initialUrl);
        if (!isAllowedDownloadUrl(current)) {
            throw new IllegalStateException("更新下载地址不在受信任的 GitHub HTTPS 域名范围内");
        }

        for (int redirects = 0; redirects <= MAX_REDIRECTS; redirects++) {
            HttpURLConnection conn = (HttpURLConnection) current.openConnection();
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
                URL next = new URL(current, location);
                if (!isAllowedDownloadUrl(next)) {
                    throw new IllegalStateException("重定向后的下载地址不是受信任的 HTTPS 地址，已中止");
                }
                current = next;
                continue;
            }
            if (status != HttpURLConnection.HTTP_OK) {
                conn.disconnect();
                throw new IllegalStateException("下载失败（HTTP " + status + "）");
            }
            return conn;
        }
        throw new IllegalStateException("更新下载重定向次数过多");
    }

    /**
     * Verify the downloaded APK targets this package and is signed by the same certificate
     * as the currently installed app (prevents tampered/replaced installers).
     */
    private void verifyApkPackageAndSignature(File apkFile) throws Exception {
        PackageManager pm = getContext().getPackageManager();
        String expectedPackage = getContext().getPackageName();
        int flags = PackageManager.GET_SIGNATURES;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            flags |= PackageManager.GET_SIGNING_CERTIFICATES;
        }

        PackageInfo archiveInfo = pm.getPackageArchiveInfo(apkFile.getAbsolutePath(), flags);
        if (archiveInfo == null) {
            throw new IllegalStateException("下载的文件不是有效的 APK 安装包");
        }
        if (!expectedPackage.equals(archiveInfo.packageName)) {
            throw new IllegalStateException("更新包包名不匹配（应为 " + expectedPackage + "）");
        }

        PackageInfo installedInfo = pm.getPackageInfo(expectedPackage, flags);
        Set<String> installedCerts = extractCertSha256(installedInfo);
        Set<String> archiveCerts = extractCertSha256(archiveInfo);
        if (installedCerts.isEmpty() || archiveCerts.isEmpty()) {
            throw new IllegalStateException("无法读取应用签名证书，已中止安装");
        }
        if (!installedCerts.equals(archiveCerts)) {
            throw new IllegalStateException("更新包签名与已安装版本不一致，已拒绝安装");
        }
    }

    @PluginMethod
    public void downloadAndInstall(PluginCall call) {
        String downloadUrl = call.getString("url", "");
        String version = call.getString("version", "latest");
        String expectedSha256 = call.getString("sha256", "");

        if (downloadUrl == null || !downloadUrl.startsWith("https://")) {
            call.reject("仅支持从受信任的 HTTPS 链接下载更新包");
            return;
        }
        try {
            if (!isAllowedDownloadUrl(new URL(downloadUrl))) {
                call.reject("更新下载地址不在受信任的 GitHub HTTPS 域名范围内");
                return;
            }
        } catch (Exception e) {
            call.reject("更新下载地址无效");
            return;
        }

        // Android 8+: installing from unknown sources must be explicitly allowed for this app.
        if (!getContext().getPackageManager().canRequestPackageInstalls()) {
            openUnknownSourcesSettings();
            call.reject("请先允许 EchoShelf 安装未知来源应用（已打开系统设置），授权后返回重试更新。");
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

                conn = openFollowingRedirects(downloadUrl);

                long totalBytes = conn.getContentLengthLong();
                if (totalBytes > MAX_APK_BYTES) {
                    throw new IllegalStateException("更新包大小异常（" + totalBytes + " 字节）");
                }
                long downloaded = 0;
                int lastPercent = -1;
                MessageDigest digest = MessageDigest.getInstance("SHA-256");

                try (InputStream in = conn.getInputStream();
                     FileOutputStream out = new FileOutputStream(outFile)) {
                    byte[] buffer = new byte[16384];
                    int read;
                    while ((read = in.read(buffer)) != -1) {
                        downloaded += read;
                        if (downloaded > MAX_APK_BYTES) {
                            throw new IllegalStateException("更新包大小超过上限，已中止下载");
                        }
                        out.write(buffer, 0, read);
                        digest.update(buffer, 0, read);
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

                // Integrity: verify SHA-256 when provided, then package name + signing certificate.
                String actualSha256 = hex(digest.digest());
                if (expectedSha256 != null && !expectedSha256.isEmpty()) {
                    if (!expectedSha256.matches("(?i)^[a-f0-9]{64}$")) {
                        throw new IllegalStateException("更新包 SHA-256 校验值格式无效");
                    }
                    if (!actualSha256.equalsIgnoreCase(expectedSha256)) {
                        //noinspection ResultOfMethodCallIgnored
                        outFile.delete();
                        throw new IllegalStateException("更新包 SHA-256 校验失败，文件可能被篡改，已中止安装");
                    }
                }

                verifyApkPackageAndSignature(outFile);

                if (!getContext().getPackageManager().canRequestPackageInstalls()) {
                    throw new IllegalStateException("请先允许 EchoShelf 安装未知来源应用后重试");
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
