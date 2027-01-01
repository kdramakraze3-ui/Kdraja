package com.pineapple.nuvio;

import android.graphics.Color;
import android.os.Bundle;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.widget.FrameLayout;
import androidx.activity.EdgeToEdge;
import androidx.activity.OnBackPressedCallback;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.BridgeWebChromeClient;

public class MainActivity extends BridgeActivity {

    private View customFullscreenView;
    private android.webkit.WebChromeClient.CustomViewCallback customViewCallback;
    private FrameLayout fullscreenContainer;
    private boolean isImmersiveFullscreen = false;
    private WebView attachedWebView;
    private View insetHostView;
    private OnBackPressedCallback fullscreenBackCallback;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        CodecCache.init(getApplicationContext());
        registerPlugin(CodecCapabilitiesPlugin.class);
        registerPlugin(NuvioExoPlayerPlugin.class);
        registerPlugin(OfflineDownloadPlugin.class);
        registerPlugin(AssSubtitlePlugin.class);
        registerPlugin(BluRayPlugin.class);
        registerPlugin(NntpUsenetPlugin.class);
        registerPlugin(ServerServicePlugin.class);
        EdgeToEdge.enable(this);
        super.onCreate(savedInstanceState);
        if (getSupportActionBar() != null) {
            getSupportActionBar().hide();
        }

        WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
        configureSystemBars(false);

        fullscreenBackCallback = new OnBackPressedCallback(false) {
            @Override
            public void handleOnBackPressed() {
                exitCustomFullscreenView();
            }
        };
        getOnBackPressedDispatcher().addCallback(this, fullscreenBackCallback);

        if (this.bridge != null && this.bridge.getWebView() != null) {
            WebView webView = this.bridge.getWebView();
            attachedWebView = webView;
            WebSettings settings = webView.getSettings();
            settings.setMediaPlaybackRequiresUserGesture(false);
            settings.setDomStorageEnabled(true);
            settings.setAllowFileAccess(false);

            webView.setBackgroundColor(Color.parseColor("#050507"));
            webView.setPadding(0, 0, 0, 0);

            View parentView = webView.getParent() instanceof View
                ? (View) webView.getParent()
                : findViewById(android.R.id.content);
            insetHostView = parentView != null ? parentView : webView;
            insetHostView.setBackgroundColor(Color.parseColor("#050507"));

            ViewCompat.setOnApplyWindowInsetsListener(insetHostView, (view, windowInsets) -> {
                if (isImmersiveFullscreen) {
                    view.setPadding(0, 0, 0, 0);
                    return WindowInsetsCompat.CONSUMED;
                }
                Insets bars = windowInsets.getInsets(
                    WindowInsetsCompat.Type.systemBars()
                        | WindowInsetsCompat.Type.displayCutout()
                        | WindowInsetsCompat.Type.ime()
                );
                view.setPadding(bars.left, bars.top, bars.right, bars.bottom);
                return WindowInsetsCompat.CONSUMED;
            });
            ViewCompat.requestApplyInsets(insetHostView);

            webView.setWebChromeClient(new BridgeWebChromeClient(this.bridge) {
                @Override
                public void onShowCustomView(View view, CustomViewCallback callback) {
                    if (customFullscreenView != null) {
                        callback.onCustomViewHidden();
                        return;
                    }
                    customFullscreenView = view;
                    customViewCallback = callback;

                    FrameLayout container = new FrameLayout(MainActivity.this);
                    container.setBackgroundColor(Color.BLACK);
                    container.addView(
                        view,
                        new FrameLayout.LayoutParams(
                            ViewGroup.LayoutParams.MATCH_PARENT,
                            ViewGroup.LayoutParams.MATCH_PARENT
                        )
                    );
                    fullscreenContainer = container;

                    ViewGroup decorView = (ViewGroup) getWindow().getDecorView();
                    decorView.addView(
                        container,
                        new FrameLayout.LayoutParams(
                            ViewGroup.LayoutParams.MATCH_PARENT,
                            ViewGroup.LayoutParams.MATCH_PARENT
                        )
                    );
                    if (fullscreenBackCallback != null) {
                        fullscreenBackCallback.setEnabled(true);
                    }
                    configureSystemBars(true);
                    if (insetHostView != null) {
                        ViewCompat.requestApplyInsets(insetHostView);
                    }
                }

                @Override
                public void onHideCustomView() {
                    exitCustomFullscreenView();
                }
            });
        }
    }

    private void exitCustomFullscreenView() {
        if (customFullscreenView == null) {
            if (fullscreenBackCallback != null) {
                fullscreenBackCallback.setEnabled(false);
            }
            return;
        }
        ViewGroup decorView = (ViewGroup) getWindow().getDecorView();
        if (fullscreenContainer != null) {
            decorView.removeView(fullscreenContainer);
            fullscreenContainer = null;
        }
        customFullscreenView = null;
        if (customViewCallback != null) {
            customViewCallback.onCustomViewHidden();
            customViewCallback = null;
        }
        if (fullscreenBackCallback != null) {
            fullscreenBackCallback.setEnabled(false);
        }
        configureSystemBars(false);
        if (insetHostView != null) {
            ViewCompat.requestApplyInsets(insetHostView);
        }
    }

    private void configureSystemBars(boolean immersive) {
        isImmersiveFullscreen = immersive;
        View decorView = getWindow().getDecorView();
        WindowInsetsControllerCompat controller = WindowCompat.getInsetsController(getWindow(), decorView);
        if (controller == null) {
            return;
        }
        controller.setAppearanceLightStatusBars(false);
        controller.setAppearanceLightNavigationBars(false);
        if (immersive) {
            controller.setSystemBarsBehavior(WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
            controller.hide(WindowInsetsCompat.Type.systemBars());
        } else {
            controller.show(WindowInsetsCompat.Type.systemBars());
        }
    }

    @Override
    public void onDestroy() {
        exitCustomFullscreenView();
        insetHostView = null;
        attachedWebView = null;
        super.onDestroy();
    }
}
