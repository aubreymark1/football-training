package site.lingnanunited.football;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.ActivityNotFoundException;
import android.content.ComponentName;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;

import androidx.browser.customtabs.CustomTabColorSchemeParams;
import androidx.browser.customtabs.CustomTabsClient;
import androidx.browser.customtabs.CustomTabsIntent;
import androidx.browser.customtabs.CustomTabsServiceConnection;
import androidx.browser.customtabs.CustomTabsSession;
import androidx.browser.trusted.TrustedWebActivityIntentBuilder;

import java.util.Collections;

public final class ClubActivity extends Activity {
    private static final int WEBSITE = 1;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private final Runnable useBrowser = this::openBrowserTab;
    private Uri home;
    private String browserPackage;
    private CustomTabColorSchemeParams colors;
    private boolean bound;
    private boolean launched;

    private final CustomTabsServiceConnection connection = new CustomTabsServiceConnection() {
        @Override public void onCustomTabsServiceConnected(ComponentName name, CustomTabsClient client) {
            if (launched || isFinishing()) return;
            client.warmup(0L);
            CustomTabsSession session = client.newSession(null);
            if (session == null) {
                openBrowserTab();
                return;
            }
            Intent trustedSite = new TrustedWebActivityIntentBuilder(home)
                    .setDefaultColorSchemeParams(colors).build(session).getIntent();
            launch(trustedSite);
        }

        @Override public void onServiceDisconnected(ComponentName name) {
            openBrowserTab();
        }
    };

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        home = Uri.parse(getString(R.string.club_url));
        colors = new CustomTabColorSchemeParams.Builder()
                .setToolbarColor(getColor(R.color.club_surface)).build();
        launched = state != null && state.getBoolean("launched");
        if (launched) return;

        // Keep the player's chosen browser and its existing passkey provider.
        browserPackage = CustomTabsClient.getPackageName(this, Collections.emptyList());
        if (browserPackage != null) {
            bound = CustomTabsClient.bindCustomTabsService(this, browserPackage, connection);
        }
        if (bound) {
            handler.postDelayed(useBrowser, 1500);
        } else {
            openBrowserTab();
        }
    }

    private void openBrowserTab() {
        if (launched || isFinishing()) return;
        CustomTabsIntent tab = new CustomTabsIntent.Builder().setDefaultColorSchemeParams(colors).build();
        tab.intent.setData(home).setPackage(browserPackage);
        launch(tab.intent);
    }

    private void launch(Intent intent) {
        if (launched || isFinishing()) return;
        handler.removeCallbacks(useBrowser);
        launched = true;
        try {
            startActivityForResult(intent, WEBSITE);
        } catch (ActivityNotFoundException unavailable) {
            try {
                startActivityForResult(new Intent(Intent.ACTION_VIEW, home), WEBSITE);
            } catch (ActivityNotFoundException noBrowser) {
                new AlertDialog.Builder(this).setMessage(R.string.browser_required)
                        .setPositiveButton(android.R.string.ok, (dialog, which) -> finish())
                        .setOnCancelListener(dialog -> finish()).show();
                launched = false;
            }
        }
    }

    @Override protected void onSaveInstanceState(Bundle state) {
        super.onSaveInstanceState(state);
        state.putBoolean("launched", launched);
    }

    @Override protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request, result, data);
        if (request == WEBSITE) finish();
    }

    @Override protected void onDestroy() {
        handler.removeCallbacks(useBrowser);
        if (bound) unbindService(connection);
        super.onDestroy();
    }
}
