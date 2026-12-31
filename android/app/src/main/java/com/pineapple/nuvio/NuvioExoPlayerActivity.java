package com.pineapple.nuvio;

import android.app.PictureInPictureParams;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.util.Rational;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.widget.FrameLayout;
import android.widget.ImageButton;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;
import androidx.annotation.NonNull;
import androidx.annotation.Nullable;
import androidx.appcompat.app.AppCompatActivity;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.JSObject;
import com.google.android.exoplayer2.C;
import com.google.android.exoplayer2.DefaultLoadControl;
import com.google.android.exoplayer2.DefaultRenderersFactory;
import com.google.android.exoplayer2.ExoPlayer;
import com.google.android.exoplayer2.LoadControl;
import com.google.android.exoplayer2.MediaItem;
import com.google.android.exoplayer2.PlaybackException;
import com.google.android.exoplayer2.PlaybackParameters;
import com.google.android.exoplayer2.Player;
import com.google.android.exoplayer2.extractor.DefaultExtractorsFactory;
import com.google.android.exoplayer2.extractor.ts.DefaultTsPayloadReaderFactory;
import com.google.android.exoplayer2.source.DefaultMediaSourceFactory;
import com.google.android.exoplayer2.trackselection.AdaptiveTrackSelection;
import com.google.android.exoplayer2.trackselection.DefaultTrackSelector;
import com.google.android.exoplayer2.ui.StyledPlayerView;
import com.google.android.exoplayer2.upstream.DataSource;
import com.google.android.exoplayer2.upstream.DefaultBandwidthMeter;
import com.google.android.exoplayer2.upstream.DefaultDataSource;
import com.google.android.exoplayer2.upstream.DefaultHttpDataSource;
import com.google.android.exoplayer2.util.MimeTypes;
import java.lang.ref.WeakReference;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Native Android ExoPlayer Activity wired with:
 * - MyMediaCodecSelector (custom MediaCodecSelector with blacklist filtering)
 * - DefaultRenderersFactory + FFmpeg/extension fallback preference
 * - DefaultMediaSourceFactory + DefaultExtractorsFactory (MPEG-2 TS resilient flags)
 * - PlaybackManager codec failover & deterministic engine resolution
 */
public class NuvioExoPlayerActivity extends AppCompatActivity {

    public static final String EXTRA_PLAYER_ID = "playerId";
    public static final String EXTRA_URL = "url";
    public static final String EXTRA_MIME_TYPE = "mimeType";
    public static final String EXTRA_IS_HDR = "isHdr";
    public static final String EXTRA_IS_ANIME = "isAnime";
    public static final String EXTRA_TITLE = "title";
    public static final String EXTRA_SMALL_TITLE = "smallTitle";
    public static final String EXTRA_HEADERS_JSON = "headersJson";
    public static final String EXTRA_SUBTITLES_JSON = "subtitlesJson";
    public static final String EXTRA_START_AT_SECONDS = "startAtSeconds";
    public static final String EXTRA_PLAYBACK_RATE = "playbackRate";
    public static final String EXTRA_EXIT_ON_END = "exitOnEnd";
    public static final String EXTRA_PIP_ENABLED = "pipEnabled";

    private static volatile WeakReference<NuvioExoPlayerActivity> activeInstance = new WeakReference<>(null);

    private ExoPlayer player;
    private StyledPlayerView playerView;
    private ProgressBar loadingBar;
    private LinearLayout topBar;
    private PlaybackManager playbackManager;
    private PlaybackManager.MediaSource currentMediaSource;

    private String playerId = "pineapple-exoplayer";
    private boolean exitOnEnd = true;
    private boolean pipEnabled = true;
    private double startAtSeconds = 0.0;
    private float playbackRate = 1.0f;
    private boolean didApplyInitialSeek = false;
    private boolean didBecomeReady = false;
    private boolean didFinishNormally = false;
    private double lastObservedSeconds = 0.0;

    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private final Runnable progressTicker = new Runnable() {
        @Override
        public void run() {
            if (player != null) {
                long posMs = Math.max(0L, player.getCurrentPosition());
                lastObservedSeconds = posMs / 1000.0;
                if (player.isPlaying()) {
                    JSObject payload = new JSObject();
                    payload.put("playerId", playerId);
                    payload.put("currentTime", lastObservedSeconds);
                    NuvioExoPlayerPlugin.emitEvent("exoPlayerCurrentTime", payload);
                }
                mainHandler.postDelayed(this, 1000L);
            }
        }
    };

    public static void stopActiveInstance() {
        NuvioExoPlayerActivity inst = activeInstance.get();
        if (inst != null && !inst.isFinishing()) {
            inst.runOnUiThread(() -> {
                inst.didFinishNormally = true;
                inst.finish();
            });
        }
    }

    public static void seekActiveInstance(double seconds) {
        NuvioExoPlayerActivity inst = activeInstance.get();
        if (inst != null && !inst.isFinishing()) {
            inst.runOnUiThread(() -> {
                if (inst.player != null) {
                    long targetMs = Math.max(0L, Math.round(seconds * 1000.0));
                    inst.player.seekTo(targetMs);
                }
            });
        }
    }

    @Override
    protected void onCreate(@Nullable Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        activeInstance = new WeakReference<>(this);
        CodecCache.init(getApplicationContext());
        playbackManager = new PlaybackManager(getApplicationContext());

        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        hideSystemBars();

        Intent intent = getIntent();
        if (intent == null || intent.getStringExtra(EXTRA_URL) == null || intent.getStringExtra(EXTRA_URL).trim().isEmpty()) {
            finish();
            return;
        }

        playerId = nonEmptyOr(intent.getStringExtra(EXTRA_PLAYER_ID), "pineapple-exoplayer");
        String streamUrl = intent.getStringExtra(EXTRA_URL).trim();
        String mimeType = nonEmptyOr(intent.getStringExtra(EXTRA_MIME_TYPE), "video/avc");
        boolean isHdr = intent.getBooleanExtra(EXTRA_IS_HDR, false);
        boolean isAnime = intent.getBooleanExtra(EXTRA_IS_ANIME, false);
        currentMediaSource = new PlaybackManager.MediaSource(playerId, streamUrl, mimeType, isHdr, isAnime);
        playbackManager.setFailoverListener(new PlaybackManager.FailoverListener() {
            @Override
            public void replayWithEngine(@NonNull String engine, @NonNull PlaybackManager.MediaSource source) {
                JSObject failoverData = new JSObject();
                failoverData.put("playerId", playerId);
                failoverData.put("action", "switch_engine");
                failoverData.put("nextEngine", engine);
                failoverData.put("resumeSeconds", lastObservedSeconds);
                NuvioExoPlayerPlugin.emitEvent("exoPlayerFailover", failoverData);
            }

            @Override
            public void tryNextSource(@NonNull PlaybackManager.MediaSource source) {
                JSObject failoverData = new JSObject();
                failoverData.put("playerId", playerId);
                failoverData.put("action", "try_next_source");
                failoverData.put("resumeSeconds", lastObservedSeconds);
                NuvioExoPlayerPlugin.emitEvent("exoPlayerFailover", failoverData);
            }
        });
        playbackManager.onNewSource(currentMediaSource);
        String title = nonEmptyOr(intent.getStringExtra(EXTRA_TITLE), "Pineapple Player");
        String smallTitle = nonEmptyOr(intent.getStringExtra(EXTRA_SMALL_TITLE), "");
        exitOnEnd = intent.getBooleanExtra(EXTRA_EXIT_ON_END, true);
        pipEnabled = intent.getBooleanExtra(EXTRA_PIP_ENABLED, true);
        startAtSeconds = Math.max(0.0, intent.getDoubleExtra(EXTRA_START_AT_SECONDS, 0.0));
        playbackRate = Math.max(0.25f, Math.min(4.0f, intent.getFloatExtra(EXTRA_PLAYBACK_RATE, 1.0f)));
        lastObservedSeconds = startAtSeconds;

        Map<String, String> headers = parseHeaders(intent.getStringExtra(EXTRA_HEADERS_JSON));
        List<MediaItem.SubtitleConfiguration> subtitleConfigs = parseSubtitles(intent.getStringExtra(EXTRA_SUBTITLES_JSON));

        setupContentView(title, smallTitle);
        initExoPlayer(streamUrl, headers, subtitleConfigs);
    }

    private void setupContentView(String title, String smallTitle) {
        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(Color.BLACK);

        playerView = new StyledPlayerView(this);
        playerView.setBackgroundColor(Color.BLACK);
        playerView.setUseController(true);
        playerView.setShowBuffering(StyledPlayerView.SHOW_BUFFERING_WHEN_PLAYING);
        playerView.setControllerAutoShow(true);
        playerView.setControllerShowTimeoutMs(3500);
        root.addView(
            playerView,
            new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
        );

        loadingBar = new ProgressBar(this);
        FrameLayout.LayoutParams barParams = new FrameLayout.LayoutParams(
            ViewGroup.LayoutParams.WRAP_CONTENT,
            ViewGroup.LayoutParams.WRAP_CONTENT
        );
        barParams.gravity = Gravity.CENTER;
        root.addView(loadingBar, barParams);

        topBar = new LinearLayout(this);
        topBar.setOrientation(LinearLayout.HORIZONTAL);
        topBar.setGravity(Gravity.CENTER_VERTICAL);
        topBar.setBackgroundColor(0x88000000);
        int padH = dpToPx(16);
        int padV = dpToPx(12);
        topBar.setPadding(padH, padV, padH, padV);

        ImageButton backBtn = new ImageButton(this);
        backBtn.setImageResource(android.R.drawable.ic_menu_close_clear_cancel);
        backBtn.setBackgroundColor(Color.TRANSPARENT);
        backBtn.setColorFilter(Color.WHITE);
        backBtn.setContentDescription("Close player");
        backBtn.setOnClickListener(v -> {
            didFinishNormally = true;
            finish();
        });
        topBar.addView(backBtn, new LinearLayout.LayoutParams(dpToPx(44), dpToPx(44)));

        LinearLayout titleCol = new LinearLayout(this);
        titleCol.setOrientation(LinearLayout.VERTICAL);
        titleCol.setPadding(dpToPx(10), 0, dpToPx(10), 0);

        TextView titleView = new TextView(this);
        titleView.setText(title);
        titleView.setTextColor(Color.WHITE);
        titleView.setTextSize(16f);
        titleView.setSingleLine(true);
        titleCol.addView(titleView);

        if (!smallTitle.isEmpty()) {
            TextView subView = new TextView(this);
            subView.setText(smallTitle);
            subView.setTextColor(0xFFD4D4D8);
            subView.setTextSize(12f);
            subView.setSingleLine(true);
            titleCol.addView(subView);
        }

        topBar.addView(
            titleCol,
            new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f)
        );

        FrameLayout.LayoutParams topParams = new FrameLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT,
            ViewGroup.LayoutParams.WRAP_CONTENT
        );
        topParams.gravity = Gravity.TOP;
        root.addView(topBar, topParams);

        playerView.setControllerVisibilityListener(
            (StyledPlayerView.ControllerVisibilityListener) visibility ->
                topBar.setVisibility(visibility == View.VISIBLE ? View.VISIBLE : View.GONE)
        );

        setContentView(root);
    }

    private void initExoPlayer(
        String streamUrl,
        Map<String, String> headers,
        List<MediaItem.SubtitleConfiguration> subtitleConfigs
    ) {
        DefaultHttpDataSource.Factory httpDataSourceFactory = new DefaultHttpDataSource.Factory()
            .setUserAgent("PineapplePlayer/1.0 (ExoPlayer)")
            .setConnectTimeoutMs(30000)
            .setReadTimeoutMs(60000)
            .setAllowCrossProtocolRedirects(true);
        if (!headers.isEmpty()) {
            httpDataSourceFactory.setDefaultRequestProperties(headers);
        }
        DataSource.Factory dataSourceFactory = new DefaultDataSource.Factory(this, httpDataSourceFactory);

        DefaultExtractorsFactory extractorsFactory = new DefaultExtractorsFactory()
            .setTsExtractorFlags(
                DefaultTsPayloadReaderFactory.FLAG_DETECT_ACCESS_UNITS
                    | DefaultTsPayloadReaderFactory.FLAG_ALLOW_NON_IDR_KEYFRAMES
            );

        DefaultMediaSourceFactory mediaSourceFactory = new DefaultMediaSourceFactory(
            dataSourceFactory,
            extractorsFactory
        );

        DefaultRenderersFactory renderersFactory = new DefaultRenderersFactory(this)
            .setMediaCodecSelector(new MyMediaCodecSelector())
            .setExtensionRendererMode(DefaultRenderersFactory.EXTENSION_RENDERER_MODE_ON);

        DefaultTrackSelector trackSelector = new DefaultTrackSelector(
            this,
            new AdaptiveTrackSelection.Factory()
        );
        trackSelector.setParameters(
            trackSelector.buildUponParameters().setSelectUndeterminedTextLanguage(true)
        );

        LoadControl loadControl = new DefaultLoadControl.Builder()
            .setBufferDurationsMs(15000, 60000, 2500, 5000)
            .build();

        player = new ExoPlayer.Builder(this, renderersFactory)
            .setMediaSourceFactory(mediaSourceFactory)
            .setTrackSelector(trackSelector)
            .setLoadControl(loadControl)
            .setBandwidthMeter(new DefaultBandwidthMeter.Builder(this).build())
            .setSeekBackIncrementMs(10000)
            .setSeekForwardIncrementMs(10000)
            .build();

        playerView.setPlayer(player);
        playerView.setShowSubtitleButton(!subtitleConfigs.isEmpty());

        MediaItem.Builder itemBuilder = new MediaItem.Builder().setUri(Uri.parse(streamUrl));
        if (!subtitleConfigs.isEmpty()) {
            itemBuilder.setSubtitleConfigurations(subtitleConfigs);
        }
        MediaItem mediaItem = itemBuilder.build();

        player.addListener(new Player.Listener() {
            @Override
            public void onPlaybackStateChanged(int state) {
                if (loadingBar != null) {
                    loadingBar.setVisibility(state == Player.STATE_BUFFERING ? View.VISIBLE : View.GONE);
                }
                if (state == Player.STATE_READY) {
                    if (!didApplyInitialSeek && startAtSeconds > 2.0) {
                        didApplyInitialSeek = true;
                        player.seekTo(Math.round(startAtSeconds * 1000.0));
                    }
                    if (!didBecomeReady) {
                        didBecomeReady = true;
                        long durMs = player.getDuration();
                        JSObject readyData = new JSObject();
                        readyData.put("playerId", playerId);
                        if (durMs > 0 && durMs != C.TIME_UNSET) {
                            readyData.put("duration", durMs / 1000.0);
                        }
                        NuvioExoPlayerPlugin.emitEvent("exoPlayerReady", readyData);
                    }
                } else if (state == Player.STATE_ENDED) {
                    didFinishNormally = true;
                    lastObservedSeconds = Math.max(0L, player.getCurrentPosition()) / 1000.0;
                    JSObject endData = new JSObject();
                    endData.put("playerId", playerId);
                    endData.put("currentTime", lastObservedSeconds);
                    NuvioExoPlayerPlugin.emitEvent("exoPlayerEnded", endData);
                    if (exitOnEnd) {
                        finish();
                    }
                }
            }

            @Override
            public void onIsPlayingChanged(boolean isPlaying) {
                lastObservedSeconds = Math.max(0L, player.getCurrentPosition()) / 1000.0;
                JSObject data = new JSObject();
                data.put("playerId", playerId);
                data.put("currentTime", lastObservedSeconds);
                NuvioExoPlayerPlugin.emitEvent(isPlaying ? "exoPlayerPlay" : "exoPlayerPause", data);
            }

            @Override
            public void onPlayerError(@NonNull PlaybackException error) {
                boolean isCodecErr = isCodecPlaybackException(error);
                lastObservedSeconds = Math.max(0L, player.getCurrentPosition()) / 1000.0;
                PlaybackManager.MediaSource source = currentMediaSource != null
                    ? currentMediaSource
                    : new PlaybackManager.MediaSource(playerId, streamUrl, "video/avc", false, false);
                playbackManager.onPlaybackError(isCodecErr, source);

                JSObject errData = new JSObject();
                errData.put("playerId", playerId);
                errData.put("message", error.getMessage() != null ? error.getMessage() : error.getErrorCodeName());
                errData.put("errorCode", error.errorCode);
                errData.put("isCodecError", isCodecErr);
                NuvioExoPlayerPlugin.emitEvent("exoPlayerError", errData);

                didFinishNormally = true;
                finish();
            }
        });

        player.setPlaybackParameters(new PlaybackParameters(playbackRate));
        player.setMediaItem(mediaItem);
        player.prepare();
        player.setPlayWhenReady(true);
        mainHandler.postDelayed(progressTicker, 1000L);
    }

    private static boolean isCodecPlaybackException(PlaybackException error) {
        int code = error.errorCode;
        return code == PlaybackException.ERROR_CODE_DECODER_INIT_FAILED
            || code == PlaybackException.ERROR_CODE_DECODER_QUERY_FAILED
            || code == PlaybackException.ERROR_CODE_DECODING_FAILED
            || code == PlaybackException.ERROR_CODE_DECODING_FORMAT_EXCEEDS_CAPABILITIES
            || code == PlaybackException.ERROR_CODE_DECODING_FORMAT_UNSUPPORTED
            || code == PlaybackException.ERROR_CODE_AUDIO_TRACK_INIT_FAILED
            || code == PlaybackException.ERROR_CODE_AUDIO_TRACK_WRITE_FAILED
            || code == PlaybackException.ERROR_CODE_PARSING_CONTAINER_UNSUPPORTED
            || code == PlaybackException.ERROR_CODE_PARSING_CONTAINER_MALFORMED;
    }

    @Override
    protected void onUserLeaveHint() {
        super.onUserLeaveHint();
        if (
            pipEnabled
                && Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                && getPackageManager().hasSystemFeature(PackageManager.FEATURE_PICTURE_IN_PICTURE)
                && player != null
                && player.isPlaying()
        ) {
            try {
                enterPictureInPictureMode(
                    new PictureInPictureParams.Builder()
                        .setAspectRatio(new Rational(16, 9))
                        .build()
                );
            } catch (Throwable ignored) {}
        }
    }

    @Override
    protected void onPause() {
        super.onPause();
        boolean inPip = Build.VERSION.SDK_INT >= Build.VERSION_CODES.N && isInPictureInPictureMode();
        if (!inPip && player != null && isFinishing()) {
            player.pause();
        }
    }

    @Override
    protected void onDestroy() {
        mainHandler.removeCallbacks(progressTicker);
        if (player != null) {
            lastObservedSeconds = Math.max(0L, player.getCurrentPosition()) / 1000.0;
            player.release();
            player = null;
        }
        JSObject exitData = new JSObject();
        exitData.put("playerId", playerId);
        exitData.put("currentTime", lastObservedSeconds);
        exitData.put("dismiss", didFinishNormally || didBecomeReady);
        NuvioExoPlayerPlugin.emitEvent("exoPlayerExit", exitData);

        if (activeInstance.get() == this) {
            activeInstance = new WeakReference<>(null);
        }
        super.onDestroy();
    }

    private void hideSystemBars() {
        WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
        WindowInsetsControllerCompat controller = WindowCompat.getInsetsController(
            getWindow(),
            getWindow().getDecorView()
        );
        if (controller != null) {
            controller.setSystemBarsBehavior(
                WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
            );
            controller.hide(WindowInsetsCompat.Type.systemBars());
        }
    }

    private int dpToPx(int dp) {
        return Math.round(dp * getResources().getDisplayMetrics().density);
    }

    private static String nonEmptyOr(@Nullable String val, String fallback) {
        return val != null && !val.trim().isEmpty() ? val.trim() : fallback;
    }

    private static Map<String, String> parseHeaders(@Nullable String jsonStr) {
        Map<String, String> map = new HashMap<>();
        if (jsonStr == null || jsonStr.trim().isEmpty()) {
            return map;
        }
        try {
            JSONObject obj = new JSONObject(jsonStr);
            JSONArray names = obj.names();
            if (names != null) {
                for (int i = 0; i < names.length(); i++) {
                    String k = names.getString(i);
                    String v = obj.optString(k, "");
                    if (!k.trim().isEmpty() && !v.trim().isEmpty()) {
                        map.put(k, v);
                    }
                }
            }
        } catch (Throwable ignored) {}
        return map;
    }

    private static List<MediaItem.SubtitleConfiguration> parseSubtitles(@Nullable String jsonStr) {
        List<MediaItem.SubtitleConfiguration> list = new ArrayList<>();
        if (jsonStr == null || jsonStr.trim().isEmpty()) {
            return list;
        }
        try {
            JSONArray arr = new JSONArray(jsonStr);
            for (int i = 0; i < arr.length(); i++) {
                JSONObject item = arr.optJSONObject(i);
                if (item == null) continue;
                String subUrl = item.optString("subtitle", "").trim();
                if (subUrl.isEmpty()) continue;
                String lang = item.optString("language", "en").trim();
                String lower = subUrl.toLowerCase(Locale.US);
                String mime = MimeTypes.TEXT_VTT;
                if (lower.contains(".srt")) {
                    mime = MimeTypes.APPLICATION_SUBRIP;
                } else if (lower.contains(".ass") || lower.contains(".ssa")) {
                    mime = MimeTypes.TEXT_SSA;
                }
                MediaItem.SubtitleConfiguration.Builder b = new MediaItem.SubtitleConfiguration.Builder(
                    Uri.parse(subUrl)
                )
                    .setMimeType(mime)
                    .setLanguage(lang.isEmpty() ? "en" : lang)
                    .setLabel(lang.isEmpty() ? "Subtitles" : lang.toUpperCase(Locale.US));
                if (i == 0) {
                    b.setSelectionFlags(C.SELECTION_FLAG_DEFAULT);
                }
                list.add(b.build());
            }
        } catch (Throwable ignored) {}
        return list;
    }
}
