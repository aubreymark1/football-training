package site.lingnanunited.football;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.Intent;
import android.graphics.Bitmap;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.webkit.CookieManager;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.TextView;
import android.widget.Toast;

import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.swiperefreshlayout.widget.SwipeRefreshLayout;
import androidx.webkit.WebSettingsCompat;
import androidx.webkit.WebViewFeature;

import java.util.ArrayList;
import java.util.List;

public final class ClubActivity extends Activity {
    private static final int PICK_FILES = 1;
    private WebView website;
    private SwipeRefreshLayout refresh;
    private Uri home;
    private Uri retryUrl;
    private ValueCallback<Uri[]> pendingFiles;

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
        setContentView(R.layout.club_activity);
        ViewCompat.setOnApplyWindowInsetsListener(findViewById(R.id.root), (view, insets) -> {
            int types = WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout()
                    | WindowInsetsCompat.Type.ime();
            Insets padding = insets.getInsets(types);
            view.setPadding(padding.left, padding.top, padding.right, padding.bottom);
            return insets;
        });

        home = Uri.parse(getString(R.string.club_url));
        retryUrl = home;
        website = findViewById(R.id.website);
        website.setBackgroundColor(getColor(R.color.club_surface));
        refresh = findViewById(R.id.refresh);
        refresh.setOnChildScrollUpCallback((parent, child) -> website.canScrollVertically(-1));
        refresh.setOnRefreshListener(website::reload);
        findViewById(R.id.return_home).setOnClickListener(v -> website.loadUrl(home.toString()));
        findViewById(R.id.retry).setOnClickListener(v -> website.loadUrl(retryUrl.toString()));
        if (Build.VERSION.SDK_INT >= 33) {
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(
                    android.window.OnBackInvokedDispatcher.PRIORITY_DEFAULT, this::navigateBack);
        }

        WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG);
        WebSettings settings = website.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setUserAgentString(settings.getUserAgentString() + " LingzuApp/" + BuildConfig.VERSION_NAME);
        CookieManager.getInstance().setAcceptCookie(true);
        CookieManager.getInstance().setAcceptThirdPartyCookies(website, false);
        if (WebViewFeature.isFeatureSupported(WebViewFeature.WEB_AUTHENTICATION)) {
            WebSettingsCompat.setWebAuthenticationSupport(settings,
                    WebSettingsCompat.WEB_AUTHENTICATION_SUPPORT_FOR_APP);
        }
        website.setWebViewClient(new SiteNavigation());
        website.setWebChromeClient(new FilePicker());
        if (state == null || website.restoreState(state) == null) {
            website.loadUrl(home.toString());
        } else {
            updateHeader(website.getUrl());
        }
    }

    private boolean isClub(Uri uri) {
        if (uri == null || !"https".equalsIgnoreCase(uri.getScheme())
                || !home.getHost().equalsIgnoreCase(uri.getHost()) || uri.getUserInfo() != null
                || (uri.getPort() != -1 && uri.getPort() != 443)) return false;
        String path = uri.getPath();
        return path != null && (path.equals("/football") || path.startsWith(home.getPath()));
    }

    private void updateHeader(String url) {
        Uri uri = url == null ? home : Uri.parse(url);
        boolean external = !isClub(uri) && uri.getHost() != null;
        findViewById(R.id.external_header).setVisibility(external ? View.VISIBLE : View.GONE);
        ((TextView) findViewById(R.id.external_host)).setText(external ? uri.getHost() : "");
    }

    private final class SiteNavigation extends WebViewClient {
        @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            if ("https".equalsIgnoreCase(request.getUrl().getScheme())) return false;
            if (request.isForMainFrame()) {
                Toast.makeText(ClubActivity.this, R.string.unsupported_link, Toast.LENGTH_SHORT).show();
            }
            return true;
        }

        @Override public void onPageStarted(WebView view, String url, Bitmap favicon) {
            updateHeader(url);
            findViewById(R.id.connection_panel).setVisibility(View.GONE);
            refresh.setVisibility(View.VISIBLE);
        }

        @Override public void onPageFinished(WebView view, String url) {
            refresh.setRefreshing(false);
            updateHeader(view.getUrl());
        }

        @Override public void doUpdateVisitedHistory(WebView view, String url, boolean reload) {
            updateHeader(url);
        }

        @Override public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
            if (!request.isForMainFrame()) return;
            retryUrl = "GET".equals(request.getMethod()) && "https".equals(request.getUrl().getScheme())
                    ? request.getUrl() : home;
            refresh.setRefreshing(false);
            refresh.setVisibility(View.GONE);
            findViewById(R.id.connection_panel).setVisibility(View.VISIBLE);
        }
    }

    private final class FilePicker extends WebChromeClient {
        @Override public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback,
                FileChooserParams params) {
            finishPicking(null);
            if (view.getUrl() == null || !isClub(Uri.parse(view.getUrl()))) {
                callback.onReceiveValue(null);
                return true;
            }
            pendingFiles = callback;
            Intent pick = params.createIntent();
            pick.setAction(Intent.ACTION_OPEN_DOCUMENT);
            pick.addCategory(Intent.CATEGORY_OPENABLE);
            pick.putExtra(Intent.EXTRA_ALLOW_MULTIPLE,
                    params.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE);
            try {
                startActivityForResult(pick, PICK_FILES);
            } catch (ActivityNotFoundException none) {
                finishPicking(null);
                Toast.makeText(ClubActivity.this, R.string.files_unavailable, Toast.LENGTH_SHORT).show();
            }
            return true;
        }
    }

    @Override protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request, result, data);
        if (request != PICK_FILES || pendingFiles == null) return;
        List<Uri> selected = new ArrayList<>();
        if (result == RESULT_OK && data != null && website.getUrl() != null
                && isClub(Uri.parse(website.getUrl()))) {
            ClipData clip = data.getClipData();
            if (clip == null) {
                addDocument(selected, data.getData());
            } else {
                for (int i = 0; i < clip.getItemCount(); i++) addDocument(selected, clip.getItemAt(i).getUri());
            }
        }
        finishPicking(selected.isEmpty() ? null : selected.toArray(new Uri[0]));
    }

    private void addDocument(List<Uri> selected, Uri uri) {
        if (uri != null && "content".equals(uri.getScheme())
                && checkUriPermission(uri, android.os.Process.myPid(), android.os.Process.myUid(),
                        Intent.FLAG_GRANT_READ_URI_PERMISSION) == android.content.pm.PackageManager.PERMISSION_GRANTED) {
            selected.add(uri);
        }
    }

    private void finishPicking(Uri[] files) {
        ValueCallback<Uri[]> callback = pendingFiles;
        pendingFiles = null;
        if (callback != null) callback.onReceiveValue(files);
    }

    private void navigateBack() {
        if (website.canGoBack()) website.goBack();
        else finish();
    }

    @Override public void onBackPressed() { navigateBack(); }

    @Override protected void onSaveInstanceState(Bundle state) {
        super.onSaveInstanceState(state);
        website.saveState(state);
    }

    @Override protected void onStop() {
        CookieManager.getInstance().flush();
        super.onStop();
    }

    @Override protected void onDestroy() {
        finishPicking(null);
        refresh.removeView(website);
        website.destroy();
        super.onDestroy();
    }
}
