package vn.mylittlecompany.app;

import android.content.Intent;
import android.os.Bundle;
import android.view.View;
import android.webkit.WebView;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowInsetsCompat;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    private int lastImeOverlapDp = -1;
    private int lastRawImeBottomPx = 0;
    private int baselineWebViewHeightPx = 0;
    private int baselineWebViewWidthPx = 0;

    private void syncImeOverlapToWebView() {
        WebView webView = (getBridge() != null) ? getBridge().getWebView() : null;
        View decorView = (getWindow() != null) ? getWindow().getDecorView() : null;
        if (webView == null || decorView == null) return;
        if (webView.getHeight() <= 0 || decorView.getHeight() <= 0) return;

        if (baselineWebViewWidthPx != 0 && webView.getWidth() != baselineWebViewWidthPx) {
            baselineWebViewHeightPx = 0;
        }
        if (lastRawImeBottomPx == 0) {
            baselineWebViewHeightPx = webView.getHeight();
            baselineWebViewWidthPx = webView.getWidth();
        }

        int[] loc = new int[2];
        webView.getLocationInWindow(loc);
        int bottomGapInDecor = Math.max(0, decorView.getHeight() - (loc[1] + webView.getHeight()));
        int shrinkFromBaseline = (baselineWebViewHeightPx > 0)
                ? Math.max(0, baselineWebViewHeightPx - webView.getHeight())
                : 0;
        int alreadyClearedPx = Math.max(bottomGapInDecor, shrinkFromBaseline);
        int overlapPx = Math.max(0, lastRawImeBottomPx - alreadyClearedPx);
        float density = getResources().getDisplayMetrics().density;
        int overlapDp = overlapPx > 0 ? Math.round(overlapPx / Math.max(1f, density)) : 0;

        if (overlapDp != lastImeOverlapDp) {
            lastImeOverlapDp = overlapDp;
            final String js = "document.documentElement.style.setProperty('--mlc-ime-bottom','" + overlapDp + "px');"
                    + "window.dispatchEvent(new CustomEvent('mlc-ime-change',{detail:{height:" + overlapDp + "}}));";
            webView.post(() -> webView.evaluateJavascript(js, null));
        }
    }

    private void handleWidgetIntent(Intent intent) {
        if (intent == null) return;
        String action = intent.getStringExtra(OfficeWidgetProvider.EXTRA_WIDGET_ACTION);
        if (action == null || action.isEmpty()) return;
        intent.removeExtra(OfficeWidgetProvider.EXTRA_WIDGET_ACTION);
        WidgetBridgePlugin.storePendingAction(this, action);

        if (getBridge() != null && getBridge().getWebView() != null) {
            final String safeAction = action.replace("'", "");
            final String js = "window.dispatchEvent(new CustomEvent('mlc-widget-action',{detail:{action:'"
                    + safeAction + "'}}));";
            WebView webView = getBridge().getWebView();
            webView.post(() -> webView.evaluateJavascript(js, null));
        }
    }

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(ReceiptMediaPlugin.class);
        registerPlugin(VoiceInputPlugin.class);
        registerPlugin(BiometricAuthPlugin.class);
        registerPlugin(WidgetBridgePlugin.class);
        super.onCreate(savedInstanceState);
        handleWidgetIntent(getIntent());

        View contentView = findViewById(android.R.id.content);
        if (contentView != null) {
            ViewCompat.setOnApplyWindowInsetsListener(contentView, (view, insets) -> {
                Insets ime = insets.getInsets(WindowInsetsCompat.Type.ime());
                lastRawImeBottomPx = Math.max(0, ime.bottom);
                contentView.post(this::syncImeOverlapToWebView);
                return insets;
            });
            ViewCompat.requestApplyInsets(contentView);
        }

        if (getBridge() != null && getBridge().getWebView() != null) {
            WebView webView = getBridge().getWebView();
            webView.addOnLayoutChangeListener((v, left, top, right, bottom, oldLeft, oldTop, oldRight, oldBottom) -> {
                if (bottom != oldBottom || top != oldTop || right != oldRight) {
                    syncImeOverlapToWebView();
                }
            });
        }
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        handleWidgetIntent(intent);
    }
}
