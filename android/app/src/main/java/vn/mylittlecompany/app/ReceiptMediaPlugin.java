package vn.mylittlecompany.app;

import android.Manifest;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ContentResolver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Matrix;
import android.media.ExifInterface;
import android.net.Uri;
import android.os.Build;
import android.provider.MediaStore;
import android.provider.Settings;
import android.util.Base64;

import androidx.activity.result.ActivityResult;
import androidx.core.app.ActivityCompat;
import androidx.core.content.FileProvider;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.SocketTimeoutException;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.zip.GZIPInputStream;

import javax.net.ssl.HttpsURLConnection;

@CapacitorPlugin(
    name = "ReceiptMedia",
    permissions = {
        @Permission(
            alias = "camera",
            strings = { Manifest.permission.CAMERA }
        )
    }
)
public class ReceiptMediaPlugin extends Plugin {
    private static final String RECEIPTS_DIR = "receipts";
    private static final String PREFS_NAME = "mlc_receipt_camera_state";
    private static final String PREF_TEMP_PATH = "pending_temp_path";
    private static final String PREF_QUALITY = "pending_quality";
    private static final long STALE_TMP_MAX_AGE_MS = 24L * 60L * 60L * 1000L;
    private static final int MAX_HTTP_RESPONSE_BYTES = 2 * 1024 * 1024;
    private static final String GEMINI_URL_PREFIX = "https://generativelanguage.googleapis.com/";
    private static final String DEEPSEEK_URL_PREFIX = "https://api.deepseek.com/";
    private static final int AI_MAX_DIM = 960;
    private static final int AI_JPEG_QUALITY = 68;

    private final ExecutorService ioExecutor = Executors.newFixedThreadPool(4);
    private final ConcurrentHashMap<String, HttpURLConnection> activeRequests = new ConcurrentHashMap<>();
    private final ConcurrentHashMap<String, Boolean> cancelledRequests = new ConcurrentHashMap<>();

    private String pendingCameraTempPath;
    private String pendingCameraQuality = "compact";

    @Override
    public void load() {
        super.load();
        ioExecutor.execute(this::cleanupStaleTempFiles);
    }

    private SharedPreferences getCameraPrefs() {
        return getContext().getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
    }

    private void savePendingCameraState(String tempPath, String quality) {
        getCameraPrefs()
            .edit()
            .putString(PREF_TEMP_PATH, tempPath)
            .putString(PREF_QUALITY, quality != null ? quality : "compact")
            .apply();
    }

    private void clearPendingCameraState() {
        getCameraPrefs().edit().remove(PREF_TEMP_PATH).remove(PREF_QUALITY).apply();
    }

    private void cleanupStaleTempFiles() {
        File cacheDir = getContext().getCacheDir();
        if (cacheDir == null || !cacheDir.exists()) return;
        File[] files = cacheDir.listFiles();
        if (files == null) return;
        long cutoff = System.currentTimeMillis() - STALE_TMP_MAX_AGE_MS;
        for (File f : files) {
            if (!f.isFile()) continue;
            String name = f.getName();
            if ((name.startsWith("receipt_tmp_") || name.startsWith("receipt_gal_tmp_"))
                && f.lastModified() < cutoff) {
                deleteQuietly(f);
            }
        }
    }

    @Override
    protected void handleOnDestroy() {
        List<HttpURLConnection> toDisconnect = new ArrayList<>(activeRequests.values());
        activeRequests.clear();
        cancelledRequests.clear();
        if (!toDisconnect.isEmpty()) {
            Thread cleanup = new Thread(() -> {
                for (HttpURLConnection conn : toDisconnect) {
                    try {
                        conn.disconnect();
                    } catch (Exception ignored) {
                        // ignore disconnect cleanup failure
                    }
                }
            });
            cleanup.start();
        }
        ioExecutor.shutdownNow();
        super.handleOnDestroy();
    }

    @PluginMethod
    public void checkCameraPermission(PluginCall call) {
        PermissionState state = getPermissionState("camera");
        JSObject ret = new JSObject();
        ret.put("state", state != null ? state.toString() : "prompt");
        call.resolve(ret);
    }

    @PluginMethod
    public void openAppSettings(PluginCall call) {
        Intent intent = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
        intent.setData(Uri.fromParts("package", getContext().getPackageName(), null));
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        getContext().startActivity(intent);
        call.resolve();
    }

    @PluginMethod
    public void openExternalUrl(PluginCall call) {
        String url = call.getString("url", "");
        if (url == null || !url.startsWith("https://")) {
            call.reject("Invalid HTTPS URL");
            return;
        }
        try {
            Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(intent);
            call.resolve();
        } catch (ActivityNotFoundException e) {
            call.reject("No browser available to open URL", e);
        }
    }

    @PluginMethod
    public void geminiHttpRequest(PluginCall call) {
        String requestId = call.getString("requestId", UUID.randomUUID().toString());
        String urlStr = call.getString("url", "");
        String method = call.getString("method", "POST");
        String apiKey = call.getString("apiKey", "");
        String authMode = call.getString("authMode", "gemini");
        String body = call.getString("body", null);
        int connectTimeoutMs = call.getInt("connectTimeoutMs", 10_000);
        int readTimeoutMs = call.getInt("readTimeoutMs", 25_000);

        if (urlStr == null
            || (!urlStr.startsWith(GEMINI_URL_PREFIX) && !urlStr.startsWith(DEEPSEEK_URL_PREFIX))) {
            call.reject("Unsupported host URL");
            return;
        }
        if (apiKey == null || apiKey.trim().isEmpty()) {
            call.reject("Missing API key");
            return;
        }

        final String reqId = requestId != null ? requestId : UUID.randomUUID().toString();
        final String httpMethod = "GET".equalsIgnoreCase(method) ? "GET" : "POST";
        final boolean useBearer = "bearer".equalsIgnoreCase(authMode) || urlStr.startsWith(DEEPSEEK_URL_PREFIX);

        ioExecutor.execute(() -> {
            long startedAt = System.currentTimeMillis();
            HttpURLConnection conn = null;
            try {
                if (cancelledRequests.remove(reqId) != null) {
                    JSObject aborted = new JSObject();
                    aborted.put("aborted", true);
                    aborted.put("latencyMs", 1L);
                    call.resolve(aborted);
                    return;
                }

                conn = (HttpURLConnection) URI.create(urlStr).toURL().openConnection();
                if (conn instanceof HttpsURLConnection) {
                    conn.setInstanceFollowRedirects(false);
                }
                conn.setRequestMethod(httpMethod);
                conn.setConnectTimeout(Math.max(2000, connectTimeoutMs));
                conn.setReadTimeout(Math.max(3000, readTimeoutMs));
                conn.setUseCaches(false);
                if (useBearer) {
                    conn.setRequestProperty("Authorization", "Bearer " + apiKey.trim());
                } else {
                    conn.setRequestProperty("x-goog-api-key", apiKey.trim());
                }
                conn.setRequestProperty("Accept", "application/json");
                conn.setRequestProperty("Accept-Encoding", "gzip");
                conn.setRequestProperty("Connection", "close");

                activeRequests.put(reqId, conn);

                if ("POST".equals(httpMethod) && body != null) {
                    byte[] payload = body.getBytes(StandardCharsets.UTF_8);
                    conn.setDoOutput(true);
                    conn.setRequestProperty("Content-Type", "application/json; charset=utf-8");
                    conn.setFixedLengthStreamingMode(payload.length);
                    try (OutputStream os = conn.getOutputStream()) {
                        os.write(payload);
                        os.flush();
                    }
                }

                int status = conn.getResponseCode();
                InputStream rawStream = status >= 200 && status < 400
                    ? conn.getInputStream()
                    : conn.getErrorStream();
                String respBody = "";
                if (rawStream != null) {
                    String encoding = conn.getContentEncoding();
                    if ("gzip".equalsIgnoreCase(encoding)) {
                        try (GZIPInputStream gzis = new GZIPInputStream(rawStream)) {
                            respBody = readUtf8Stream(gzis);
                        }
                    } else {
                        try (InputStream is = rawStream) {
                            respBody = readUtf8Stream(is);
                        }
                    }
                }

                long latencyMs = Math.max(1L, System.currentTimeMillis() - startedAt);
                if (cancelledRequests.remove(reqId) != null) {
                    JSObject aborted = new JSObject();
                    aborted.put("aborted", true);
                    aborted.put("latencyMs", latencyMs);
                    call.resolve(aborted);
                    return;
                }

                JSObject ret = new JSObject();
                ret.put("status", status);
                ret.put("ok", status >= 200 && status < 300);
                ret.put("body", respBody);
                ret.put("latencyMs", latencyMs);
                call.resolve(ret);
            } catch (SocketTimeoutException e) {
                long latencyMs = Math.max(1L, System.currentTimeMillis() - startedAt);
                if (cancelledRequests.remove(reqId) != null) {
                    JSObject aborted = new JSObject();
                    aborted.put("aborted", true);
                    aborted.put("latencyMs", latencyMs);
                    call.resolve(aborted);
                } else {
                    JSObject timedOut = new JSObject();
                    timedOut.put("timedOut", true);
                    timedOut.put("latencyMs", latencyMs);
                    call.resolve(timedOut);
                }
            } catch (IOException e) {
                long latencyMs = Math.max(1L, System.currentTimeMillis() - startedAt);
                if (cancelledRequests.remove(reqId) != null) {
                    JSObject aborted = new JSObject();
                    aborted.put("aborted", true);
                    aborted.put("latencyMs", latencyMs);
                    call.resolve(aborted);
                } else {
                    JSObject netErr = new JSObject();
                    netErr.put("networkError", true);
                    netErr.put("message", e.getMessage() != null ? e.getMessage() : "Network error");
                    netErr.put("latencyMs", latencyMs);
                    call.resolve(netErr);
                }
            } finally {
                activeRequests.remove(reqId);
                cancelledRequests.remove(reqId);
                if (conn != null) {
                    try {
                        conn.disconnect();
                    } catch (Exception ignored) {
                        // ignore disconnect cleanup failure
                    }
                }
            }
        });
    }

    @PluginMethod
    public void cancelGeminiRequest(PluginCall call) {
        String requestId = call.getString("requestId", "");
        if (requestId == null || requestId.isEmpty()) {
            call.resolve();
            return;
        }
        cancelledRequests.put(requestId, Boolean.TRUE);
        HttpURLConnection conn = activeRequests.remove(requestId);
        if (conn != null) {
            ioExecutor.execute(() -> {
                try {
                    conn.disconnect();
                } catch (Exception ignored) {
                    // ignore disconnect failure
                }
            });
        }
        call.resolve();
    }

    @PluginMethod
    public void captureReceipt(PluginCall call) {
        pendingCameraQuality = call.getString("quality", "compact");
        if (getPermissionState("camera") != PermissionState.GRANTED) {
            requestPermissionForAlias("camera", call, "cameraPermissionCallback");
            return;
        }
        launchCameraCapture(call);
    }

    @PermissionCallback
    private void cameraPermissionCallback(PluginCall call) {
        if (getPermissionState("camera") != PermissionState.GRANTED) {
            Activity activity = getActivity();
            boolean shouldShowRationale = activity != null
                && ActivityCompat.shouldShowRequestPermissionRationale(activity, Manifest.permission.CAMERA);
            JSObject ret = new JSObject();
            ret.put("cancelled", false);
            ret.put("permissionDenied", true);
            ret.put("permanentlyDenied", !shouldShowRationale);
            call.resolve(ret);
            return;
        }
        launchCameraCapture(call);
    }

    private void launchCameraCapture(PluginCall call) {
        File tempFile = new File(
            getContext().getCacheDir(),
            "receipt_tmp_" + UUID.randomUUID().toString() + ".jpg"
        );
        pendingCameraTempPath = tempFile.getAbsolutePath();
        savePendingCameraState(pendingCameraTempPath, pendingCameraQuality);
        try {
            Uri photoUri = FileProvider.getUriForFile(
                getContext(),
                getContext().getPackageName() + ".fileprovider",
                tempFile
            );
            Intent intent = new Intent(MediaStore.ACTION_IMAGE_CAPTURE);
            intent.putExtra(MediaStore.EXTRA_OUTPUT, photoUri);
            intent.addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION | Intent.FLAG_GRANT_READ_URI_PERMISSION);
            startActivityForResult(call, intent, "handleCameraResult");
        } catch (Exception e) {
            deleteQuietly(tempFile);
            pendingCameraTempPath = null;
            clearPendingCameraState();
            call.reject("Failed to launch camera", e);
        }
    }

    @ActivityCallback
    private void handleCameraResult(PluginCall call, ActivityResult result) {
        String tempPath = pendingCameraTempPath;
        String qualityMode = pendingCameraQuality;
        if (tempPath == null) {
            SharedPreferences prefs = getCameraPrefs();
            tempPath = prefs.getString(PREF_TEMP_PATH, null);
            qualityMode = prefs.getString(PREF_QUALITY, "compact");
        }
        pendingCameraTempPath = null;
        clearPendingCameraState();
        final String resolvedQualityMode = qualityMode;
        File tempFile = tempPath != null ? new File(tempPath) : null;

        if (result.getResultCode() != Activity.RESULT_OK
            || tempFile == null
            || !tempFile.exists()
            || tempFile.length() == 0) {
            deleteQuietly(tempFile);
            JSObject cancelled = new JSObject();
            cancelled.put("cancelled", true);
            call.resolve(cancelled);
            return;
        }

        ioExecutor.execute(() -> {
            long startMs = System.currentTimeMillis();
            try {
                boolean isBalanced = "balanced".equals(resolvedQualityMode);
                int maxDim = isBalanced ? 1600 : 1280;
                int webpQuality = isBalanced ? 82 : 72;

                Bitmap processed = decodeAndOrientFromFile(tempFile, maxDim);
                if (processed == null) {
                    call.reject("Unable to decode captured image");
                    return;
                }

                Bitmap aiBitmap = null;
                try {
                    byte[] webpBytes = encodeWebp(processed, webpQuality);
                    File receiptsDir = ensureReceiptsDir();
                    String fileName = "rcpt_" + UUID.randomUUID().toString() + ".webp";
                    String relUri = RECEIPTS_DIR + "/" + fileName;
                    File destFile = new File(receiptsDir, fileName);
                    try (FileOutputStream fos = new FileOutputStream(destFile)) {
                        fos.write(webpBytes);
                        fos.flush();
                    }

                    aiBitmap = scaleDownCopy(processed, AI_MAX_DIM);
                    byte[] aiJpegBytes = encodeJpeg(aiBitmap != null ? aiBitmap : processed, AI_JPEG_QUALITY);
                    long prepMs = Math.max(1L, System.currentTimeMillis() - startMs);

                    JSObject ret = new JSObject();
                    ret.put("cancelled", false);
                    ret.put("uri", relUri);
                    ret.put("source", "CAMERA");
                    ret.put("sizeBytes", webpBytes.length);
                    ret.put("width", processed.getWidth());
                    ret.put("height", processed.getHeight());
                    ret.put("mimeType", "image/webp");
                    ret.put("base64", Base64.encodeToString(webpBytes, Base64.NO_WRAP));
                    ret.put("aiBase64", Base64.encodeToString(aiJpegBytes, Base64.NO_WRAP));
                    ret.put("aiMimeType", "image/jpeg");
                    ret.put("aiSizeBytes", aiJpegBytes.length);
                    ret.put("prepMs", prepMs);
                    call.resolve(ret);
                } finally {
                    if (aiBitmap != null && aiBitmap != processed) {
                        aiBitmap.recycle();
                    }
                    processed.recycle();
                }
            } catch (Exception e) {
                call.reject("Failed to process camera receipt", e);
            } finally {
                deleteQuietly(tempFile);
            }
        });
    }

    @PluginMethod
    public void pickFromGallery(PluginCall call) {
        try {
            Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
            intent.addCategory(Intent.CATEGORY_OPENABLE);
            intent.setType("image/*");
            intent.addFlags(
                Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION
            );
            startActivityForResult(call, intent, "handleGalleryResult");
        } catch (Exception e) {
            call.reject("Failed to open document picker", e);
        }
    }

    @ActivityCallback
    private void handleGalleryResult(PluginCall call, ActivityResult result) {
        Intent data = result.getData();
        Uri uri = data != null ? data.getData() : null;
        if (result.getResultCode() != Activity.RESULT_OK || uri == null) {
            JSObject cancelled = new JSObject();
            cancelled.put("cancelled", true);
            call.resolve(cancelled);
            return;
        }

        ContentResolver resolver = getContext().getContentResolver();
        boolean persistedTmp = false;
        try {
            resolver.takePersistableUriPermission(uri, Intent.FLAG_GRANT_READ_URI_PERMISSION);
            persistedTmp = true;
        } catch (SecurityException ignored) {
            persistedTmp = false;
        }
        final boolean persisted = persistedTmp;

        ioExecutor.execute(() -> {
            long startMs = System.currentTimeMillis();
            try {
                Bitmap processed = decodeAndOrientFromUriSingleRead(resolver, uri, AI_MAX_DIM);
                if (processed == null) {
                    call.reject("Unable to read selected image");
                    return;
                }
                try {
                    byte[] jpegBytes = encodeJpeg(processed, AI_JPEG_QUALITY);
                    String b64 = Base64.encodeToString(jpegBytes, Base64.NO_WRAP);
                    long prepMs = Math.max(1L, System.currentTimeMillis() - startMs);

                    JSObject ret = new JSObject();
                    ret.put("cancelled", false);
                    ret.put("uri", uri.toString());
                    ret.put("source", "GALLERY");
                    ret.put("sizeBytes", 0);
                    ret.put("width", processed.getWidth());
                    ret.put("height", processed.getHeight());
                    ret.put("mimeType", "image/jpeg");
                    ret.put("base64", b64);
                    ret.put("aiBase64", b64);
                    ret.put("aiMimeType", "image/jpeg");
                    ret.put("aiSizeBytes", jpegBytes.length);
                    ret.put("prepMs", prepMs);
                    ret.put("persisted", persisted);
                    call.resolve(ret);
                } finally {
                    processed.recycle();
                }
            } catch (Exception e) {
                call.reject("Failed to decode gallery receipt", e);
            }
        });
    }

    @PluginMethod
    public void readReceiptImage(PluginCall call) {
        String uriStr = call.getString("uri", "");
        String source = call.getString("source", "CAMERA");
        int maxDim = call.getInt("maxDim", 1600);

        if (uriStr == null || uriStr.isEmpty()) {
            JSObject missing = new JSObject();
            missing.put("missing", true);
            call.resolve(missing);
            return;
        }

        ioExecutor.execute(() -> {
            if ("CAMERA".equals(source)) {
                try {
                    File file = resolveSafeCameraFile(uriStr);
                    if (file == null || !file.exists() || !file.isFile()) {
                        JSObject missing = new JSObject();
                        missing.put("missing", true);
                        call.resolve(missing);
                        return;
                    }
                    byte[] bytes = readAllBytes(file);
                    String base64 = Base64.encodeToString(bytes, Base64.NO_WRAP);
                    JSObject ret = new JSObject();
                    ret.put("missing", false);
                    ret.put("base64", base64);
                    ret.put("mimeType", "image/webp");
                    ret.put("dataUrl", "data:image/webp;base64," + base64);
                    ret.put("sizeBytes", bytes.length);
                    call.resolve(ret);
                } catch (Exception e) {
                    JSObject missing = new JSObject();
                    missing.put("missing", true);
                    call.resolve(missing);
                }
                return;
            }

            try {
                ContentResolver resolver = getContext().getContentResolver();
                Uri contentUri = Uri.parse(uriStr);
                Bitmap processed = decodeAndOrientFromUriSingleRead(resolver, contentUri, maxDim);
                if (processed == null) {
                    JSObject missing = new JSObject();
                    missing.put("missing", true);
                    call.resolve(missing);
                    return;
                }
                try {
                    byte[] jpegBytes = encodeJpeg(processed, 82);
                    String base64 = Base64.encodeToString(jpegBytes, Base64.NO_WRAP);
                    JSObject ret = new JSObject();
                    ret.put("missing", false);
                    ret.put("base64", base64);
                    ret.put("mimeType", "image/jpeg");
                    ret.put("dataUrl", "data:image/jpeg;base64," + base64);
                    ret.put("sizeBytes", 0);
                    call.resolve(ret);
                } finally {
                    processed.recycle();
                }
            } catch (Exception e) {
                JSObject missing = new JSObject();
                missing.put("missing", true);
                call.resolve(missing);
            }
        });
    }

    @PluginMethod
    public void deleteReceiptFile(PluginCall call) {
        String uriStr = call.getString("uri", "");
        String source = call.getString("source", "CAMERA");
        boolean deleted = false;
        if ("CAMERA".equals(source) && uriStr != null && !uriStr.isEmpty()) {
            try {
                File file = resolveSafeCameraFile(uriStr);
                if (file != null && file.exists() && file.isFile()) {
                    deleted = file.delete();
                }
            } catch (IOException ignored) {
                deleted = false;
            }
        }
        JSObject ret = new JSObject();
        ret.put("deleted", deleted);
        call.resolve(ret);
    }

    @PluginMethod
    public void getStorageStats(PluginCall call) {
        File dir = new File(getContext().getFilesDir(), RECEIPTS_DIR);
        int count = 0;
        long totalBytes = 0L;
        if (dir.exists() && dir.isDirectory()) {
            File[] files = dir.listFiles();
            if (files != null) {
                for (File f : files) {
                    if (f.isFile()) {
                        count++;
                        totalBytes += f.length();
                    }
                }
            }
        }
        JSObject ret = new JSObject();
        ret.put("fileCount", count);
        ret.put("totalBytes", totalBytes);
        call.resolve(ret);
    }

    @PluginMethod
    public void cleanupOrphanReceipts(PluginCall call) {
        JSArray activeArr = call.getArray("activeUris");
        Set<String> activeSet = new HashSet<>();
        if (activeArr != null) {
            for (int i = 0; i < activeArr.length(); i++) {
                String val = activeArr.optString(i, "");
                if (val != null && !val.isEmpty()) {
                    activeSet.add(val);
                }
            }
        }

        File dir = new File(getContext().getFilesDir(), RECEIPTS_DIR);
        int deletedCount = 0;
        long freedBytes = 0L;
        if (dir.exists() && dir.isDirectory()) {
            File[] files = dir.listFiles();
            if (files != null) {
                for (File f : files) {
                    if (!f.isFile()) continue;
                    String relUri = RECEIPTS_DIR + "/" + f.getName();
                    if (!activeSet.contains(relUri)) {
                        long len = f.length();
                        if (f.delete()) {
                            deletedCount++;
                            freedBytes += len;
                        }
                    }
                }
            }
        }

        JSObject ret = new JSObject();
        ret.put("deletedCount", deletedCount);
        ret.put("freedBytes", freedBytes);
        call.resolve(ret);
    }

    private File ensureReceiptsDir() throws IOException {
        File dir = new File(getContext().getFilesDir(), RECEIPTS_DIR);
        if (!dir.exists() && !dir.mkdirs()) {
            throw new IOException("Unable to create receipts directory");
        }
        return dir;
    }

    private File resolveSafeCameraFile(String relUri) throws IOException {
        File receiptsDir = new File(getContext().getFilesDir(), RECEIPTS_DIR);
        File target = new File(getContext().getFilesDir(), relUri);
        String dirCanonical = receiptsDir.getCanonicalPath();
        String targetCanonical = target.getCanonicalPath();
        if (!targetCanonical.startsWith(dirCanonical + File.separator)) {
            return null;
        }
        return target;
    }

    private Bitmap decodeAndOrientFromUriSingleRead(ContentResolver resolver, Uri uri, int maxDim)
        throws IOException {
        File tempFile = new File(
            getContext().getCacheDir(),
            "receipt_gal_tmp_" + UUID.randomUUID().toString()
        );
        try {
            try (InputStream is = resolver.openInputStream(uri)) {
                if (is == null) return null;
                try (FileOutputStream fos = new FileOutputStream(tempFile)) {
                    byte[] buf = new byte[16384];
                    int n;
                    while ((n = is.read(buf)) != -1) {
                        fos.write(buf, 0, n);
                    }
                    fos.flush();
                }
            }
            if (!tempFile.exists() || tempFile.length() == 0) {
                return null;
            }
            return decodeAndOrientFromFile(tempFile, maxDim);
        } finally {
            deleteQuietly(tempFile);
        }
    }

    private Bitmap decodeAndOrientFromFile(File file, int maxDim) throws IOException {
        BitmapFactory.Options bounds = new BitmapFactory.Options();
        bounds.inJustDecodeBounds = true;
        BitmapFactory.decodeFile(file.getAbsolutePath(), bounds);
        if (bounds.outWidth <= 0 || bounds.outHeight <= 0) {
            return null;
        }

        BitmapFactory.Options opts = new BitmapFactory.Options();
        opts.inSampleSize = computeSampleSize(bounds.outWidth, bounds.outHeight, maxDim * 2);
        Bitmap decoded = BitmapFactory.decodeFile(file.getAbsolutePath(), opts);
        if (decoded == null) return null;

        int orientation = ExifInterface.ORIENTATION_NORMAL;
        try {
            ExifInterface exif = new ExifInterface(file.getAbsolutePath());
            orientation = exif.getAttributeInt(
                ExifInterface.TAG_ORIENTATION,
                ExifInterface.ORIENTATION_NORMAL
            );
        } catch (IOException ignored) {
            orientation = ExifInterface.ORIENTATION_NORMAL;
        }

        return transformBitmap(decoded, orientation, maxDim);
    }

    private static int computeSampleSize(int width, int height, int reqMaxDim) {
        int inSampleSize = 1;
        int longest = Math.max(width, height);
        while (longest / inSampleSize > reqMaxDim) {
            inSampleSize *= 2;
        }
        return inSampleSize;
    }

    private static Bitmap scaleDownCopy(Bitmap source, int maxDim) {
        int w = source.getWidth();
        int h = source.getHeight();
        int longest = Math.max(w, h);
        if (longest <= maxDim || longest <= 0) {
            return source;
        }
        float scale = (float) maxDim / (float) longest;
        int nw = Math.max(1, Math.round(w * scale));
        int nh = Math.max(1, Math.round(h * scale));
        return Bitmap.createScaledBitmap(source, nw, nh, true);
    }

    private static Bitmap transformBitmap(Bitmap source, int exifOrientation, int maxDim) {
        int w = source.getWidth();
        int h = source.getHeight();
        boolean swapped = exifOrientation == ExifInterface.ORIENTATION_ROTATE_90
            || exifOrientation == ExifInterface.ORIENTATION_ROTATE_270
            || exifOrientation == ExifInterface.ORIENTATION_TRANSPOSE
            || exifOrientation == ExifInterface.ORIENTATION_TRANSVERSE;
        int effectiveLongest = Math.max(swapped ? h : w, swapped ? w : h);
        float scale = effectiveLongest > maxDim ? ((float) maxDim / (float) effectiveLongest) : 1.0f;

        Matrix matrix = new Matrix();
        switch (exifOrientation) {
            case ExifInterface.ORIENTATION_FLIP_HORIZONTAL:
                matrix.setScale(-1f, 1f);
                break;
            case ExifInterface.ORIENTATION_ROTATE_180:
                matrix.setRotate(180f);
                break;
            case ExifInterface.ORIENTATION_FLIP_VERTICAL:
                matrix.setRotate(180f);
                matrix.postScale(-1f, 1f);
                break;
            case ExifInterface.ORIENTATION_TRANSPOSE:
                matrix.setRotate(90f);
                matrix.postScale(-1f, 1f);
                break;
            case ExifInterface.ORIENTATION_ROTATE_90:
                matrix.setRotate(90f);
                break;
            case ExifInterface.ORIENTATION_TRANSVERSE:
                matrix.setRotate(270f);
                matrix.postScale(-1f, 1f);
                break;
            case ExifInterface.ORIENTATION_ROTATE_270:
                matrix.setRotate(270f);
                break;
            default:
                break;
        }

        if (scale < 1.0f) {
            matrix.postScale(scale, scale);
        }

        if (matrix.isIdentity()) {
            return source;
        }

        Bitmap transformed = Bitmap.createBitmap(source, 0, 0, w, h, matrix, true);
        if (transformed != source) {
            source.recycle();
        }
        return transformed;
    }

    @SuppressWarnings("deprecation")
    private static Bitmap.CompressFormat getWebpCompressFormat() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            return Bitmap.CompressFormat.WEBP_LOSSY;
        }
        return Bitmap.CompressFormat.WEBP;
    }

    private static byte[] encodeWebp(Bitmap bitmap, int quality) throws IOException {
        try (ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            bitmap.compress(getWebpCompressFormat(), quality, out);
            return out.toByteArray();
        }
    }

    private static byte[] encodeJpeg(Bitmap bitmap, int quality) throws IOException {
        try (ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            bitmap.compress(Bitmap.CompressFormat.JPEG, quality, out);
            return out.toByteArray();
        }
    }

    private static String readUtf8Stream(InputStream is) throws IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        byte[] buf = new byte[8192];
        int total = 0;
        int n;
        while ((n = is.read(buf)) != -1) {
            if (total + n > MAX_HTTP_RESPONSE_BYTES) {
                throw new IOException("Response payload exceeds 2 MB limit");
            }
            out.write(buf, 0, n);
            total += n;
        }
        return out.toString(StandardCharsets.UTF_8.name());
    }

    private static byte[] readAllBytes(File file) throws IOException {
        try (FileInputStream fis = new FileInputStream(file);
             ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            byte[] buf = new byte[8192];
            int n;
            while ((n = fis.read(buf)) != -1) {
                out.write(buf, 0, n);
            }
            return out.toByteArray();
        }
    }

    private static void deleteQuietly(File file) {
        if (file != null && file.exists()) {
            //noinspection ResultOfMethodCallIgnored
            file.delete();
        }
    }
}
