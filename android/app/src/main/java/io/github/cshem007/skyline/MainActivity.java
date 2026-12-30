package io.github.cshem007.skyline;

import android.app.Activity;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.SystemClock;
import android.provider.MediaStore;
import android.util.Base64;
import android.view.Gravity;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.webkit.ConsoleMessage;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;
import java.io.OutputStream;

/** The simulator, full screen, from our own site (so it is always the newest one), plus the USB port a web page cannot open. */
public class MainActivity extends Activity {
    static final String HOST = "upsyfly.pages.dev", HOME = "https://" + HOST + "/", OLD_HOST = "cshem007.github.io", OLD = "https://" + OLD_HOST + "/skylineflight/";
    private WebView web;
    private View lost;
    private Remote remote;
    private ValueCallback<Uri[]> picking;
    private long backAt = -9999;
    private boolean failed;
    private final Runnable again = this::load;      // no internet: try again by itself, the message stays until a page really arrives

    /** Only our own pages run inside the app, because they can use the USB port. Everything else opens in the browser. */
    static boolean ours(Uri u) { return "https".equals(u.getScheme()) && (HOST.equals(u.getHost()) || OLD_HOST.equals(u.getHost()) && u.getPath() != null && u.getPath().startsWith("/skylineflight/")); }

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        web = new WebView(this);
        web.setBackgroundColor(Color.rgb(4, 7, 10));
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setTextZoom(100);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        remote = new Remote(this, web);
        web.addJavascriptInterface(remote, "SkylineUsb");
        web.addJavascriptInterface(new Phone(), "SkylineApp");
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                if (ours(r.getUrl())) return false;
                outside(r.getUrl());
                return true;
            }
            @Override public void onReceivedError(WebView v, WebResourceRequest r, WebResourceError e) { if (r.isForMainFrame()) { failed = true; lost.setVisibility(View.VISIBLE); web.removeCallbacks(again); web.postDelayed(again, 4000); } }
            @Override public void onPageStarted(WebView v, String url, android.graphics.Bitmap icon) { failed = false; remote.stop(); }      // the old page is gone, so is its line
            @Override public void onPageFinished(WebView v, String url) {
                if (failed) return;
                lost.setVisibility(View.GONE);
                if (url.startsWith(HOME)) getPreferences(MODE_PRIVATE).edit().putBoolean("moved", true).apply();
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> cb, FileChooserParams p) {      // "your own world"
                if (picking != null) picking.onReceiveValue(null);
                picking = cb;
                Intent i = new Intent(Intent.ACTION_GET_CONTENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*");
                try { startActivityForResult(i, 1); } catch (RuntimeException e) { picking = null; cb.onReceiveValue(null); }
                return true;
            }
            @Override public boolean onCreateWindow(WebView v, boolean dialog, boolean gesture, android.os.Message m) { return false; }
            @Override public boolean onConsoleMessage(ConsoleMessage m) { android.util.Log.i("SkylineWeb", m.messageLevel() + " " + m.message()); return true; }
        });
        FrameLayout root = new FrameLayout(this);
        root.addView(web);
        root.addView(lost = lostView());
        setContentView(root);
        immersive();
        if (tooOld(s.getUserAgentString())) { ((TextView) lost.findViewWithTag("text")).setText(R.string.old); lost.setVisibility(View.VISIBLE); return; }
        if (state == null || web.restoreState(state) == null) web.loadUrl(start());
    }

    /** The simulator is written for browsers from 2021 on; an older one would show the loading bar forever. */
    private static boolean tooOld(String agent) {
        java.util.regex.Matcher m = java.util.regex.Pattern.compile("Chrome/(\\d+)").matcher(agent);
        return m.find() && Integer.parseInt(m.group(1)) < 94;
    }

    private View lostView() {
        LinearLayout l = new LinearLayout(this);
        l.setOrientation(LinearLayout.VERTICAL);
        l.setGravity(Gravity.CENTER);
        l.setBackgroundColor(Color.rgb(4, 7, 10));
        l.setPadding(60, 60, 60, 60);
        TextView t = new TextView(this);
        t.setTag("text");
        t.setText(R.string.offline);
        t.setTextColor(Color.WHITE);
        t.setTextSize(20);
        t.setGravity(Gravity.CENTER);
        Button b = new Button(this);
        b.setText(R.string.retry);
        b.setOnClickListener(v -> { if (tooOld(web.getSettings().getUserAgentString())) return; l.setVisibility(View.GONE); load(); });
        l.addView(t);
        LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(-2, -2);
        p.topMargin = 50;
        l.addView(b, p);
        l.setVisibility(View.GONE);
        return l;
    }

    private void load() { web.removeCallbacks(again); if (web.getUrl() == null) web.loadUrl(start()); else web.reload(); }

    /** Until 1.5 the app lived on the old address. After the update it starts there once: that page brings the saved progress to the new one. */
    private String start() {
        if (getPreferences(MODE_PRIVATE).getBoolean("moved", false)) return HOME;
        try { android.content.pm.PackageInfo p = getPackageManager().getPackageInfo(getPackageName(), 0); return p.firstInstallTime == p.lastUpdateTime ? HOME : OLD; } catch (android.content.pm.PackageManager.NameNotFoundException e) { return HOME; }
    }

    private void outside(Uri u) {
        if (!"https".equals(u.getScheme())) return;
        try { startActivity(new Intent(Intent.ACTION_VIEW, u).addCategory(Intent.CATEGORY_BROWSABLE)); } catch (RuntimeException e) { /* no browser */ }
    }

    private void immersive() {
        if (Build.VERSION.SDK_INT >= 30) {
            getWindow().setDecorFitsSystemWindows(false);
            WindowInsetsController c = getWindow().getInsetsController();
            if (c != null) { c.hide(WindowInsets.Type.systemBars()); c.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE); }
        } else getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY | View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_LAYOUT_STABLE);
    }

    @Override public void onWindowFocusChanged(boolean has) { super.onWindowFocusChanged(has); if (has) immersive(); }
    @Override protected void onNewIntent(Intent i) { super.onNewIntent(i); remote.plugged(); }      // the remote was plugged in while we were open
    @Override protected void onSaveInstanceState(Bundle b) { super.onSaveInstanceState(b); web.saveState(b); }
    @Override protected void onResume() { super.onResume(); web.onResume(); web.resumeTimers(); }
    @Override protected void onPause() { web.onPause(); super.onPause(); }
    @Override protected void onDestroy() { web.removeCallbacks(again); remote.destroy(); web.destroy(); super.onDestroy(); }
    @Override protected void onActivityResult(int q, int r, Intent d) {
        super.onActivityResult(q, r, d);
        if (q == 1 && picking != null) { picking.onReceiveValue(r == RESULT_OK && d != null && d.getData() != null ? new Uri[]{ d.getData() } : null); picking = null; }
    }

    /** Back first closes what is open on the page or pauses the flight, then leaves the page, then (twice) the app. */
    @SuppressWarnings("deprecation") @Override public void onBackPressed() {
        web.evaluateJavascript("!!(window.__back&&window.__back())", done -> {
            if ("true".equals(done)) return;
            if (web.canGoBack()) { web.goBack(); return; }
            long now = SystemClock.elapsedRealtime();
            if (now - backAt < 2500) finish(); else { backAt = now; Toast.makeText(this, R.string.leave, Toast.LENGTH_SHORT).show(); }
        });
    }

    /** Small things a page inside an app cannot do by itself. */
    class Phone {
        /** Tells the old address that this app also works on the new one (src/move.js). */
        @JavascriptInterface public boolean moves() { return true; }
        /** A photo from the drone's camera, into the phone's own gallery (Pictures/Upsyfly). Android 10 and up need no permission for it. */
        @JavascriptInterface public boolean save(String name, String b64) {
            if (Build.VERSION.SDK_INT < 29 || !name.matches("[a-z0-9-]{1,60}\\.jpg") || b64.length() > 20_000_000) return false;
            ContentResolver r = getContentResolver();
            ContentValues v = new ContentValues();
            v.put(MediaStore.MediaColumns.DISPLAY_NAME, name);
            v.put(MediaStore.MediaColumns.MIME_TYPE, "image/jpeg");
            v.put(MediaStore.MediaColumns.RELATIVE_PATH, "Pictures/Upsyfly");
            Uri u = null;
            try {
                byte[] jpg = Base64.decode(b64, Base64.DEFAULT);
                u = r.insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, v);
                if (u == null) return false;
                try (OutputStream o = r.openOutputStream(u)) { if (o == null) throw new java.io.IOException(); o.write(jpg); }
                return true;
            } catch (java.io.IOException | RuntimeException e) { if (u != null) r.delete(u, null, null); return false; }
        }
        @JavascriptInterface public void share(String text) {
            Intent i = new Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, text);
            runOnUiThread(() -> startActivity(Intent.createChooser(i, getString(R.string.share))));
        }
    }
}
