package tc.wo.limdh.offidia;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.android.play.core.appupdate.AppUpdateInfo;
import com.google.android.play.core.appupdate.AppUpdateManager;
import com.google.android.play.core.appupdate.AppUpdateManagerFactory;
import com.google.android.play.core.appupdate.AppUpdateOptions;
import com.google.android.play.core.install.model.AppUpdateType;
import com.google.android.play.core.install.model.UpdateAvailability;

/**
 * App updates (src/js/app-update.js through window.offidiaMobile.update in mobile/viewer.js).
 * The app bundles the editor, so updating means installing a newer app. How depends on where the app came from:
 * installed from Google Play, it uses Play's in-app update (immediate flow) and otherwise opens its Play Store page.
 * Play policy forbids a Play app from updating itself from elsewhere, so only other installs (the GitHub release APK,
 * development builds) are offered the APK, which the web side opens in the browser.
 */
@CapacitorPlugin(name = "OffidiaUpdate")
public class OffidiaUpdate extends Plugin {
    private static final String PLAY = "com.android.vending";
    private AppUpdateManager manager;

    private AppUpdateManager manager() {
        if (manager == null) manager = AppUpdateManagerFactory.create(getContext());
        return manager;
    }

    @SuppressWarnings("deprecation")
    private String installer() {
        Context context = getContext();
        PackageManager packages = context.getPackageManager();
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                return packages.getInstallSourceInfo(context.getPackageName()).getInstallingPackageName();
            }
            return packages.getInstallerPackageName(context.getPackageName());
        } catch (Exception exception) {
            return null;
        }
    }

    /** source: 'play' when Google Play installed the app, otherwise 'apk' */
    @PluginMethod
    public void source(PluginCall call) {
        JSObject result = new JSObject();
        result.put("source", PLAY.equals(installer()) ? "play" : "apk");
        call.resolve(result);
    }

    /** Asks Play whether a newer version is available: { available, inProgress, versionCode } */
    @PluginMethod
    public void check(PluginCall call) {
        manager().getAppUpdateInfo()
                .addOnSuccessListener(info -> {
                    JSObject result = new JSObject();
                    result.put("available", info.updateAvailability() == UpdateAvailability.UPDATE_AVAILABLE);
                    result.put("inProgress", info.updateAvailability() == UpdateAvailability.DEVELOPER_TRIGGERED_UPDATE_IN_PROGRESS);
                    result.put("versionCode", info.availableVersionCode());
                    call.resolve(result);
                })
                .addOnFailureListener(error -> call.reject(error.getMessage() == null ? "Google Play could not be asked for updates." : error.getMessage()));
    }

    /**
     * Starts Play's immediate in-app update; Play restarts the app when it is done.
     * result: 'ok' · 'canceled' · 'failed', or 'store' when the update could not start here and the Play Store page was opened.
     */
    @PluginMethod
    public void start(PluginCall call) {
        Activity activity = getActivity();
        manager().getAppUpdateInfo()
                .addOnSuccessListener(info -> {
                    if (!startable(info) || activity == null) {
                        openStore(call);
                        return;
                    }
                    try {
                        manager().startUpdateFlow(info, activity, AppUpdateOptions.newBuilder(AppUpdateType.IMMEDIATE).build())
                                .addOnSuccessListener(code -> resolve(call, code == Activity.RESULT_OK ? "ok"
                                        : code == Activity.RESULT_CANCELED ? "canceled" : "failed"))
                                .addOnFailureListener(error -> openStore(call));
                    } catch (Exception exception) {
                        openStore(call);
                    }
                })
                .addOnFailureListener(error -> openStore(call));
    }

    private static boolean startable(AppUpdateInfo info) {
        int availability = info.updateAvailability();
        return (availability == UpdateAvailability.UPDATE_AVAILABLE || availability == UpdateAvailability.DEVELOPER_TRIGGERED_UPDATE_IN_PROGRESS)
                && info.isUpdateTypeAllowed(AppUpdateType.IMMEDIATE);
    }

    private void openStore(PluginCall call) {
        String id = getContext().getPackageName();
        Intent store = new Intent(Intent.ACTION_VIEW, Uri.parse("market://details?id=" + id)).setPackage(PLAY).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        try {
            getContext().startActivity(store);
        } catch (ActivityNotFoundException missing) {
            try {
                getContext().startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse("https://play.google.com/store/apps/details?id=" + id)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
            } catch (ActivityNotFoundException none) {
                call.reject("Google Play could not be opened.");
                return;
            }
        }
        resolve(call, "store");
    }

    private static void resolve(PluginCall call, String value) {
        JSObject result = new JSObject();
        result.put("result", value);
        call.resolve(result);
    }
}
