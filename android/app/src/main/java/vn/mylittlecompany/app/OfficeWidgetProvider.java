package vn.mylittlecompany.app;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.widget.RemoteViews;

public class OfficeWidgetProvider extends AppWidgetProvider {
    static final String EXTRA_WIDGET_ACTION = "mlc_widget_action";

    @Override
    public void onUpdate(Context context, AppWidgetManager appWidgetManager, int[] appWidgetIds) {
        for (int appWidgetId : appWidgetIds) {
            updateSingleWidget(context, appWidgetManager, appWidgetId);
        }
    }

    static void updateAllWidgets(Context context) {
        AppWidgetManager mgr = AppWidgetManager.getInstance(context);
        int[] ids = mgr.getAppWidgetIds(new ComponentName(context, OfficeWidgetProvider.class));
        for (int id : ids) {
            updateSingleWidget(context, mgr, id);
        }
    }

    private static PendingIntent buildActionIntent(Context context, String action, int requestCode) {
        Intent intent = new Intent(context, MainActivity.class);
        intent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        intent.putExtra(EXTRA_WIDGET_ACTION, action);
        return PendingIntent.getActivity(
                context,
                requestCode,
                intent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
    }

    private static void updateSingleWidget(Context context, AppWidgetManager mgr, int appWidgetId) {
        SharedPreferences prefs = context.getSharedPreferences(WidgetBridgePlugin.PREFS_NAME, Context.MODE_PRIVATE);
        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_office_summary);

        views.setTextViewText(R.id.widget_title, prefs.getString(WidgetBridgePlugin.KEY_TITLE, "My Little Company"));
        views.setTextViewText(R.id.widget_assets_label, prefs.getString(WidgetBridgePlugin.KEY_ASSETS_LABEL, "Total Assets"));
        views.setTextViewText(R.id.widget_assets_value, prefs.getString(WidgetBridgePlugin.KEY_ASSETS_VALUE, "0"));
        views.setTextViewText(R.id.widget_expense_label, prefs.getString(WidgetBridgePlugin.KEY_EXPENSE_LABEL, "Today"));
        views.setTextViewText(R.id.widget_expense_value, prefs.getString(WidgetBridgePlugin.KEY_EXPENSE_VALUE, "0"));

        views.setTextViewText(R.id.widget_btn_add, prefs.getString(WidgetBridgePlugin.KEY_BTN_ADD, "+ Ghi nhanh"));
        views.setTextViewText(R.id.widget_btn_scan, prefs.getString(WidgetBridgePlugin.KEY_BTN_SCAN, "Quét HĐ"));
        views.setTextViewText(R.id.widget_btn_voice, prefs.getString(WidgetBridgePlugin.KEY_BTN_VOICE, "Nói ghi sổ"));

        views.setOnClickPendingIntent(R.id.widget_btn_add, buildActionIntent(context, "quick_add", 1001));
        views.setOnClickPendingIntent(R.id.widget_btn_scan, buildActionIntent(context, "scan_receipt", 1002));
        views.setOnClickPendingIntent(R.id.widget_btn_voice, buildActionIntent(context, "voice_log", 1003));

        mgr.updateAppWidget(appWidgetId, views);
    }
}
