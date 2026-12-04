package io.neonguandan.game;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.DialogInterface;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.ActivityInfo;
import android.content.pm.PackageInfo;
import android.content.res.Configuration;
import android.media.AudioManager;
import android.os.Build;
import android.os.Bundle;
import android.os.SystemClock;
import android.util.Log;
import android.view.DisplayCutout;
import android.view.View;
import android.view.ViewTreeObserver;
import android.view.WindowInsets;
import android.view.WindowManager;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.ValueCallback;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Button;
import android.widget.ScrollView;
import android.view.Gravity;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.Map;

/** Offline-only host. No permissions, network access, JS bridge or remote navigation. */
public final class MainActivity extends Activity {
    private static final String HOME = NavigationPolicy.HOME;
    private static final String STARTUP_TAG = "GuandanStartup";
    private WebView web;
    private FrameLayout container;
    private boolean resumed;
    private int lifecycleGeneration;
    private AlertDialog exitDialog;
    private boolean audioRoutePending, webReady, routeReceiverRegistered;
    // PageFinished is a loaded document, not a rendered frame. Keep normal
    // system bars until the current WebView's first content draw is committed.
    private boolean visualFrameRequested, visualFrameReady;
    private int visualFrameGeneration;
    private ViewTreeObserver visualFrameObserver;
    private Runnable visualCommitCallback;
    private ViewTreeObserver.OnDrawListener visualDrawListener;
    // System-only hint: unplugged wired/A2DP devices should not unexpectedly
    // move previously enabled sound onto the speaker. No audio focus claim.
    private final BroadcastReceiver audioRouteReceiver = new BroadcastReceiver() {
        @Override public void onReceive(Context context, Intent intent) {
            if (!AudioManager.ACTION_AUDIO_BECOMING_NOISY.equals(intent.getAction())) return;
            audioRoutePending = true;
            flushAudioRouteLoss();
        }
    };

    // Fixed phase/timing markers only: never print card data, saves, or user inputs.
    private void startupTrace(String phase, long startMs) {
        long now = SystemClock.elapsedRealtime();
        Log.i(STARTUP_TAG, phase + " elapsedMs=" + (now - startMs) + " uptimeMs=" + now
                + " webReady=" + webReady + " resumed=" + resumed);
    }

    @Override public void onCreate(Bundle state) {
        final long createStart = SystemClock.elapsedRealtime();
        startupTrace("onCreate.enter", createStart);
        super.onCreate(state);
        IntentFilter noisyFilter = new IntentFilter(AudioManager.ACTION_AUDIO_BECOMING_NOISY);
        try {
            if (Build.VERSION.SDK_INT >= 33) registerReceiver(audioRouteReceiver, noisyFilter, Context.RECEIVER_NOT_EXPORTED);
            else registerReceiver(audioRouteReceiver, noisyFilter);
            routeReceiverRegistered = true;
        } catch (RuntimeException ignored) { /* Optional platform hint; game remains usable. */ }
        // Hardware volume keys control the game's media stream, not ringtone.
        setVolumeControlStream(AudioManager.STREAM_MUSIC);
        // Follow all sensor orientations, even when the system rotation setting is locked.
        setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_FULL_SENSOR);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        container = new FrameLayout(this);
        container.setBackgroundColor(0xff14141d);
        // Respect display cutouts in either orientation, including Android 15 edge-to-edge.
        container.setOnApplyWindowInsetsListener(new View.OnApplyWindowInsetsListener() {
            @Override public WindowInsets onApplyWindowInsets(View view, WindowInsets insets) {
                int left = 0, top = 0, right = 0, bottom = 0;
                if (Build.VERSION.SDK_INT >= 28) {
                    DisplayCutout cutout = insets.getDisplayCutout();
                    if (cutout != null) {
                        left = cutout.getSafeInsetLeft(); top = cutout.getSafeInsetTop();
                        right = cutout.getSafeInsetRight(); bottom = cutout.getSafeInsetBottom();
                    }
                }
                view.setPadding(left, top, right, bottom);
                return insets;
            }
        });
        final long containerStart = SystemClock.elapsedRealtime();
        setContentView(container);
        startupTrace("attachContainer.return", containerStart);
        createGameWebView();
        startupTrace("onCreate.return", createStart);
    }

    private void createGameWebView() {
        resetVisualFrame();
        webReady = false;
        try {
            PackageInfo provider = WebView.getCurrentWebViewPackage();
            if (provider == null || !WebViewCompatibility.supported(provider.versionName)) {
                showNativeNotice("需要更新 Android System WebView",
                        "当前系统网页组件无法完整显示这款牌桌。请在系统设置或可信应用商店更新并启用 Android System WebView（Chromium 108 或更新版本），再重新打开游戏。已保存的牌局不会被删除。",
                        "重新检测");
                return;
            }
            initializeGameWebView();
        } catch (RuntimeException unavailable) {
            ++lifecycleGeneration;
            resetVisualFrame();
            webReady = false;
            if (web != null) {
                container.removeView(web);
                web.destroy();
                web = null;
            }
            showNativeNotice("系统网页组件暂不可用",
                    "请确认 Android System WebView 已启用并更新，再重新检测。已保存的牌局不会被删除。",
                    "重新检测");
        }
    }

    private void initializeGameWebView() {
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        final long webStart = SystemClock.elapsedRealtime();
        startupTrace("newWebView.enter", webStart);
        web = new WebView(this);
        startupTrace("newWebView.return", webStart);
        final long settingsStart = SystemClock.elapsedRealtime();
        web.setBackgroundColor(0xff14141d);
        web.setOverScrollMode(View.OVER_SCROLL_NEVER);
        WebView.setWebContentsDebuggingEnabled(false);
        WebSettings settings = web.getSettings();
        settings.setTextZoom(Math.round(getResources().getConfiguration().fontScale * 100));
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setAllowFileAccessFromFileURLs(false);
        settings.setAllowUniversalAccessFromFileURLs(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setBlockNetworkLoads(true);
        settings.setSupportMultipleWindows(false);
        settings.setJavaScriptCanOpenWindowsAutomatically(false);
        settings.setSupportZoom(false);
        settings.setBuiltInZoomControls(false);
        settings.setDisplayZoomControls(false);
        settings.setMediaPlaybackRequiresUserGesture(true);
        web.setWebViewClient(new WebViewClient() {
            @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                return serveAsset(request.getUrl().toString(), request.getMethod());
            }
            @Override public WebResourceResponse shouldInterceptRequest(WebView view, String url) {
                return serveAsset(url, "GET");
            }
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return routeNavigation(view, request.getUrl().toString(), request.isForMainFrame(), request.getMethod());
            }
            @Override public boolean shouldOverrideUrlLoading(WebView view, String url) {
                return routeNavigation(view, url, true, "GET");
            }
            @Override public void onPageFinished(WebView view, String url) {
                if (view != web || !HOME.equals(url)) return;
                final long finishedStart = SystemClock.elapsedRealtime();
                startupTrace("onPageFinished.enter", finishedStart);
                webReady = true;
                requestFirstVisualFrame(view);
                flushAudioRouteLoss();
                dispatchLifecycle(resumed && hasWindowFocus() && (exitDialog == null || !exitDialog.isShowing()));
                startupTrace("onPageFinished.return", finishedStart);
            }
            @Override public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
                return handleRendererLoss(view);
            }
        });
        startupTrace("webSettings.return", settingsStart);
        final long attachStart = SystemClock.elapsedRealtime();
        container.addView(web, new FrameLayout.LayoutParams(-1, -1));
        startupTrace("attachWebView.return", attachStart);
        if (resumed) { web.resumeTimers(); web.onResume(); }
        final long loadStart = SystemClock.elapsedRealtime();
        startupTrace("loadUrl.enter", loadStart);
        web.loadUrl(HOME);
        startupTrace("loadUrl.return", loadStart);
    }

    // API 26+: an exited renderer cannot be reused. Do not clear the origin's
    // local storage, auto-loop reloads, or let stale lifecycle callbacks act
    // on a replacement. The user can deliberately reload the durable checkpoint.
    private boolean handleRendererLoss(WebView failed) {
        if (failed != web) return true;
        ++lifecycleGeneration;
        resetVisualFrame();
        webReady = false;
        web = null;
        if (container != null) container.removeView(failed);
        failed.destroy();
        if (exitDialog != null) {
            exitDialog.setOnDismissListener(null);
            exitDialog.dismiss();
            exitDialog = null;
        }
        showRendererRecovery();
        return true;
    }

    private void showRendererRecovery() {
        showNativeNotice("牌桌显示已中断",
                "重新打开牌桌可读取最近一次成功保存的进度。未保存的操作可能丢失。",
                "重新打开牌桌");
    }

    private void showNativeNotice(String heading, String detail, String retryLabel) {
        getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        LinearLayout panel = new LinearLayout(this);
        panel.setOrientation(LinearLayout.VERTICAL);
        panel.setGravity(Gravity.CENTER);
        int pad = (int) (24 * getResources().getDisplayMetrics().density + .5f);
        panel.setPadding(pad, pad, pad, pad);
        TextView title = new TextView(this);
        title.setText(heading);
        title.setTextSize(22);
        title.setTextColor(0xfff3e5bc);
        title.setGravity(Gravity.CENTER);
        TextView message = new TextView(this);
        message.setText(detail);
        message.setTextSize(15);
        message.setTextColor(0xffe1d6af);
        message.setGravity(Gravity.CENTER);
        Button retry = new Button(this);
        retry.setText(retryLabel);
        retry.setOnClickListener(new View.OnClickListener() {
            @Override public void onClick(View v) {
                if (web != null || isFinishing()) return;
                container.removeAllViews();
                createGameWebView();
            }
        });
        Button close = new Button(this);
        close.setText("退出");
        close.setOnClickListener(new View.OnClickListener() {
            @Override public void onClick(View v) { finish(); }
        });
        panel.addView(title, new LinearLayout.LayoutParams(-1, -2));
        panel.addView(message, new LinearLayout.LayoutParams(-1, -2));
        panel.addView(retry, new LinearLayout.LayoutParams(-1, -2));
        panel.addView(close, new LinearLayout.LayoutParams(-1, -2));
        ScrollView scroll = new ScrollView(this);
        scroll.setFillViewport(true);
        scroll.addView(panel, new ScrollView.LayoutParams(-1, -2));
        container.addView(scroll, new FrameLayout.LayoutParams(-1, -1));
    }

    private boolean routeNavigation(WebView view, String url, boolean mainFrame, String method) {
        if (view != web) return true;
        NavigationPolicy.Action action = NavigationPolicy.route(url, view.getUrl(), mainFrame, method);
        if (action == NavigationPolicy.Action.HOME) return false;
        if (action == NavigationPolicy.Action.LANDSCAPE) {
            setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE);
        } else if (action == NavigationPolicy.Action.AUTO) {
            setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_FULL_SENSOR);
        }
        // Local toolbar commands never navigate or reload the running game.
        return true;
    }

    private WebResourceResponse serveAsset(String url, String method) {
        String name = ResourcePolicy.assetName(url, method);
        if (name != null) {
            String mime = name.endsWith(".webp") ? "image/webp" : name.endsWith(".js") ? "application/javascript" : name.endsWith(".css") ? "text/css" : "text/html";
            String encoding = name.endsWith(".webp") ? null : "UTF-8";
            Map<String, String> headers = new HashMap<String, String>();
            headers.put("X-Content-Type-Options", "nosniff");
            headers.put("Cache-Control", "no-cache");
            try { return new WebResourceResponse(mime, encoding, 200, "OK", headers, getAssets().open("www/" + name)); }
            catch (IOException ignored) { }
        }
        return new WebResourceResponse("text/plain", "UTF-8", 404, "Not Found", null,
                new ByteArrayInputStream("Offline resource unavailable".getBytes(StandardCharsets.UTF_8)));
    }

    private void clearVisualFrameWait() {
        ViewTreeObserver observer = visualFrameObserver;
        if (observer != null && observer.isAlive()) {
            if (Build.VERSION.SDK_INT >= 29 && visualCommitCallback != null) {
                observer.unregisterFrameCommitCallback(visualCommitCallback);
            }
            if (visualDrawListener != null) observer.removeOnDrawListener(visualDrawListener);
        }
        visualFrameObserver = null;
        visualCommitCallback = null;
        visualDrawListener = null;
    }

    private void resetVisualFrame() {
        ++visualFrameGeneration;
        visualFrameRequested = false;
        visualFrameReady = false;
        clearVisualFrameWait();
    }

    private boolean isCurrentVisualFrame(WebView view, int request) {
        return web == view && webReady && !visualFrameReady
                && request == visualFrameGeneration && !isFinishing() && !isDestroyed();
    }

    private void onVisualFrameCommitted(WebView view, int request, long start) {
        if (!isCurrentVisualFrame(view, request)) return;
        clearVisualFrameWait();
        visualFrameReady = true;
        startupTrace("visualFrame.committed", start);
        makeImmersive();
    }

    private void requestFirstVisualFrame(WebView view) {
        if (web != view || !webReady || visualFrameRequested || visualFrameReady) return;
        final int request = ++visualFrameGeneration;
        final long start = SystemClock.elapsedRealtime();
        visualFrameRequested = true;
        startupTrace("visualFrame.request", start);
        view.postVisualStateCallback(request, new WebView.VisualStateCallback() {
            @Override public void onComplete(long requestId) {
                if (requestId != request || !isCurrentVisualFrame(view, request) || visualFrameObserver != null) return;
                startupTrace("visualFrame.domReady", start);
                // postVisualStateCallback means the DOM can be drawn on the
                // next draw; it does not itself mean that pixels are visible.
                final ViewTreeObserver observer = view.getViewTreeObserver();
                if (!observer.isAlive()) {
                    // Detached/replaced renderer cannot enable immersive mode.
                    visualFrameRequested = false;
                    return;
                }
                visualFrameObserver = observer;
                if (Build.VERSION.SDK_INT >= 29 && view.isHardwareAccelerated()) {
                    // Frame commit signals render submission, not mere onDraw
                    // entry. Always continue on the owning UI looper.
                    visualCommitCallback = new Runnable() {
                        @Override public void run() {
                            view.post(new Runnable() {
                                @Override public void run() {
                                    onVisualFrameCommitted(view, request, start);
                                }
                            });
                        }
                    };
                    observer.registerFrameCommitCallback(visualCommitCallback);
                } else {
                    // API 26–28 or software-rendered windows: defer until the
                    // next completed UI draw turn; do not remove during onDraw.
                    visualDrawListener = new ViewTreeObserver.OnDrawListener() {
                        private boolean posted;
                        @Override public void onDraw() {
                            if (posted) return;
                            posted = true;
                            view.post(new Runnable() {
                                @Override public void run() {
                                    onVisualFrameCommitted(view, request, start);
                                }
                            });
                        }
                    };
                    observer.addOnDrawListener(visualDrawListener);
                }
                view.invalidate();
            }
        });
    }

    private void makeImmersive() {
        // Never steal focus to the first-run system tutorial while the
        // WebView is still submitting its first costly content frame.
        if (!visualFrameReady || !webReady || !resumed || !hasWindowFocus()
                || (exitDialog != null && exitDialog.isShowing())) return;
        final long immersiveStart = SystemClock.elapsedRealtime();
        startupTrace("makeImmersive.enter", immersiveStart);
        getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                | View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                | View.SYSTEM_UI_FLAG_LAYOUT_STABLE | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION);
        startupTrace("makeImmersive.return", immersiveStart);
    }

    private void flushAudioRouteLoss() {
        if (audioRoutePending && resumed && webReady && web != null) {
            audioRoutePending = false;
            web.evaluateJavascript("window.dispatchEvent(new Event('guandan-audio-route-lost'))", null);
        }
    }

    private void dispatchLifecycle(boolean active) {
        dispatchLifecycle(active, null);
    }

    private void dispatchLifecycle(boolean active, ValueCallback<String> callback) {
        if (web == null) return;
        // Cold native WebView startup can receive focus events before the
        // JavaScript document exists. Reconcile current focus onPageFinished;
        // do not send IPC into a not-yet-ready renderer. A pre-ready pause
        // still completes its native timer callback.
        if (!webReady) {
            if (callback != null) callback.onReceiveValue(null);
            return;
        }
        final long evaluateStart = SystemClock.elapsedRealtime();
        startupTrace("lifecycle.evaluate.enter." + active, evaluateStart);
        web.evaluateJavascript("window.dispatchEvent(new Event('guandan-" + (active ? "resume" : "pause") + "'))", callback);
        startupTrace("lifecycle.evaluate.return." + active, evaluateStart);
    }

    @Override public void onConfigurationChanged(Configuration configuration) {
        super.onConfigurationChanged(configuration);
        // Keep the same Activity/WebView and reapply cutout insets after a rotation.
        if (web != null) {
            // Preserve the live WebView and its accessibility tree on font-scale
            // changes. Explicitly apply the OS text multiplier to the web text.
            int zoom = Math.round(configuration.fontScale * 100);
            if (web.getSettings().getTextZoom() != zoom) web.getSettings().setTextZoom(zoom);
            if (webReady) { requestFirstVisualFrame(web); makeImmersive(); }
        }
        if (container != null) container.requestApplyInsets();
    }

    @Override protected void onPause() {
        final long pauseStart = SystemClock.elapsedRealtime();
        startupTrace("onPause.enter", pauseStart);
        resumed = false;
        final int generation = ++lifecycleGeneration;
        final WebView pausedWeb = web;
        // pauseTimers does not suspend WebAudio. Let the frontend's synchronous
        // guandan-pause handler mute/suspend audio and stop AI before freezing JS.
        dispatchLifecycle(false, new ValueCallback<String>() {
            @Override public void onReceiveValue(String ignored) {
                // A quick return or a destroyed WebView invalidates this callback.
                if (web == pausedWeb && web != null && !resumed && generation == lifecycleGeneration) {
                    final long timerPauseStart = SystemClock.elapsedRealtime();
                    startupTrace("pauseTimers.enter", timerPauseStart);
                    web.onPause();
                    web.pauseTimers();
                    startupTrace("pauseTimers.return", timerPauseStart);
                }
            }
        });
        super.onPause();
        startupTrace("onPause.return", pauseStart);
    }
    @Override protected void onResume() {
        final long resumeStart = SystemClock.elapsedRealtime();
        startupTrace("onResume.enter", resumeStart);
        super.onResume();
        resumed = true;
        ++lifecycleGeneration;
        if (web != null) { web.resumeTimers(); web.onResume(); }
        flushAudioRouteLoss();
        if (webReady && web != null) { requestFirstVisualFrame(web); makeImmersive(); }
        dispatchLifecycle(hasWindowFocus() && (exitDialog == null || !exitDialog.isShowing()));
        startupTrace("onResume.return", resumeStart);
    }
    @Override public void onWindowFocusChanged(boolean focused) {
        final long focusStart = SystemClock.elapsedRealtime();
        startupTrace("focus.enter." + focused, focusStart);
        super.onWindowFocusChanged(focused);
        if (focused && webReady && web != null) { requestFirstVisualFrame(web); makeImmersive(); flushAudioRouteLoss(); }
        dispatchLifecycle(focused && resumed && (exitDialog == null || !exitDialog.isShowing()));
        startupTrace("focus.return." + focused, focusStart);
    }
    @Override public void onBackPressed() {
        if (exitDialog != null && exitDialog.isShowing()) return;
        dispatchLifecycle(false);
        exitDialog = new AlertDialog.Builder(this).setTitle("退出星曜掼蛋？")
                .setMessage("已成功保存的进度下次打开可继续，未保存的操作可能丢失。")
                .setNegativeButton("继续游戏", null)
                .setPositiveButton("退出", new DialogInterface.OnClickListener() {
                    @Override public void onClick(DialogInterface dialog, int which) { finish(); }
                }).create();
        exitDialog.setOnDismissListener(new DialogInterface.OnDismissListener() {
            @Override public void onDismiss(DialogInterface dialog) {
                if (!isFinishing()) { makeImmersive(); dispatchLifecycle(resumed && hasWindowFocus()); }
            }
        });
        exitDialog.show();
    }
    @Override protected void onDestroy() {
        ++lifecycleGeneration;
        resetVisualFrame();
        if (routeReceiverRegistered) { unregisterReceiver(audioRouteReceiver); routeReceiverRegistered = false; }
        if (exitDialog != null) { exitDialog.setOnDismissListener(null); exitDialog.dismiss(); exitDialog = null; }
        if (web != null) { if (container != null) container.removeView(web); web.destroy(); web = null; }
        super.onDestroy();
    }
}
