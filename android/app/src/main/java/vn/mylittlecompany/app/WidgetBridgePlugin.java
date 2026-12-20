package vn.mylittlecompany.app;

import android.content.Context;
import android.content.SharedPreferences;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "WidgetBridge")
public class WidgetBridgePlugin extends Plugin {
    static final String PREFS_NAME = "mlc_widget_prefs";
    static final String KEY_TITLE = "title";
    static final String KEY_ASSETS_LABEL = "assetsLabel";
    static final String KEY_ASSETS_VALUE = "assetsValue";
    static final String KEY_EXPENSE_LABEL = "todayExpenseLabel";
    static final String KEY_EXPENSE_VALUE = "todayExpenseValue";
    static final String KEY_BTN_ADD = "btnQuickAdd";
    static final String KEY_BTN_SCAN = "btnScan";
    static final String KEY_BTN_VOICE = "btnVoice";
    static final String KEY_PENDING_ACTION = "pendingAction";

    static void storePendingAction(Context context, String action) {
        if (action == null || action.isEmpty()) return;
        SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        prefs.edit().putString(KEY_PENDING_ACTION, action).apply();
    }

    @PluginMethod
    public void updateSummary(PluginCall call) {
        SharedPreferences prefs = getContext().getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        prefs.edit()
                .putString(KEY_TITLE, call.getString("title", "My Little Company"))
                .putString(KEY_ASSETS_LABEL, call.getString("assetsLabel", "Total Assets"))
                .putString(KEY_ASSETS_VALUE, call.getString("assetsValue", "0"))
                .putString(KEY_EXPENSE_LABEL, call.getString("todayExpenseLabel", "Today"))
                .putString(KEY_EXPENSE_VALUE, call.getString("todayExpenseValue", "0"))
                .putString(KEY_BTN_ADD, call.getString("btnQuickAdd", "+ Add"))
                .putString(KEY_BTN_SCAN, call.getString("btnScan", "Scan"))
                .putString(KEY_BTN_VOICE, call.getString("btnVoice", "Voice"))
                .apply();

        OfficeWidgetProvider.updateAllWidgets(getContext());

        JSObject ret = new JSObject();
        ret.put("ok", true);
        call.resolve(ret);
    }

    @PluginMethod
    public void consumePendingAction(PluginCall call) {
        SharedPreferences prefs = getContext().getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        String action = prefs.getString(KEY_PENDING_ACTION, null);
        if (action != null) {
            prefs.edit().remove(KEY_PENDING_ACTION).apply();
        }
        JSObject ret = new JSObject();
        if (action != null) {
            ret.put("action", action);
        } else {
            ret.put("action", JSObject.NULL);
        }
        call.resolve(ret);
    }
}
