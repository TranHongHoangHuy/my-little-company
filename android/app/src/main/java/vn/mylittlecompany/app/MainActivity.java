package vn.mylittlecompany.app;

import android.os.Bundle;
import android.view.View;
import android.webkit.WebView;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowInsetsCompat;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    private int lastImeBottomDp = -1;

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(ReceiptMediaPlugin.class);
        super.onCreate(savedInstanceState);

        View contentView = findViewById(android.R.id.content);
        if (contentView != null) {
            ViewCompat.setOnApplyWindowInsetsListener(contentView, (view, insets) -> {
                Insets ime = insets.getInsets(WindowInsetsCompat.Type.ime());
                float density = getResources().getDisplayMetrics().density;
                int imeDp = ime.bottom > 0 ? Math.round(ime.bottom / Math.max(1f, density)) : 0;

                if (imeDp != lastImeBottomDp) {
                    lastImeBottomDp = imeDp;
                    if (getBridge() != null) {
                        WebView webView = getBridge().getWebView();
                        if (webView != null) {
                            final String js = "document.documentElement.style.setProperty('--mlc-ime-bottom','" + imeDp + "px');"
                                    + "window.dispatchEvent(new CustomEvent('mlc-ime-change',{detail:{height:" + imeDp + "}}));";
                            webView.post(() -> webView.evaluateJavascript(js, null));
                        }
                    }
                }
                return insets;
            });
        }
    }
}
