package com.sensen.openflow.timeriver;

import android.Manifest;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import android.view.View;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.TextView;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

import com.sensen.openflow.timeriver.core.OpLog;
import com.sensen.openflow.timeriver.core.PendingState;
import com.sensen.openflow.timeriver.core.RiverState;
import com.sensen.openflow.timeriver.core.RiverStore;
import com.sensen.openflow.timeriver.svc.BallService;
import com.sensen.openflow.timeriver.svc.TimerService;
import com.sensen.openflow.timeriver.ui.FlowActivity;
import com.sensen.openflow.timeriver.ui.FlowTheme;
import com.sensen.openflow.timeriver.ui.FlowUi;
import com.sensen.openflow.timeriver.ui.HistoryScreen;
import com.sensen.openflow.timeriver.ui.HomeScreen;
import com.sensen.openflow.timeriver.ui.ScreenHost;
import com.sensen.openflow.timeriver.ui.SettingsScreen;

/** TimeRiver 主界面：底部三页（河流 / 记录 / 设置），只读 data.json，动作只写 spool。 */
public final class MainActivity extends FlowActivity implements ScreenHost {

    public static final String EXTRA_TAB = "tab";
    private static final String STATE_TAB = "state_tab";
    private static final int VAULT = 70, SPOOL = 71, NOTICE = 72;
    private static final int NOTIFICATION_TEST_ID = 99;
    private static final String CHANNEL_ALERT = "alert";
    private static final String UI_PREFS = PendingState.PREFS;
    private static final String KEY_BALL_ENABLED = PendingState.KEY_BALL_ENABLED;

    private final Handler handler = new Handler(Looper.getMainLooper());

    private RiverStore store;
    private RiverState state = RiverState.IDLE;
    private boolean vaultOk, spoolOk;
    private boolean loading = true;
    private boolean loadedOnce = false;
    private boolean refreshing = false;
    private boolean resumed = false;
    private boolean opPending = false;
    private boolean startPendingOp = false;
    private boolean ballRequested = false;
    private boolean historyDirty = true;
    private int tab = 0;

    private FrameLayout content;
    private TextView headerTitle;
    private TextView headerSubtitle;
    private ImageView btnTheme;
    private LinearLayout[] navItems;
    private HomeScreen home;
    private HistoryScreen history;
    private SettingsScreen settings;

    private int pollTicks = 0;

    /** 每秒刷新一次界面（计时平滑走动），每两秒才读一次 data.json 做外部同步。 */
    private final Runnable poll = new Runnable() {
        @Override public void run() {
            if (!resumed) return;
            if (tab == 0) home.update();
            pollTicks++;
            if (pollTicks % 2 == 0) refresh();
            long delay = 1000L - (System.currentTimeMillis() % 1000L);
            handler.postDelayed(this, Math.max(40L, delay));
        }
    };

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        applySystemBars();
        store = new RiverStore(this);
        vaultOk = store.hasVault();
        spoolOk = store.hasSpool();

        setContentView(R.layout.activity_main);
        content = findViewById(R.id.content);
        headerTitle = findViewById(R.id.header_title);
        headerSubtitle = findViewById(R.id.header_subtitle);
        btnTheme = findViewById(R.id.btn_theme);
        navItems = new LinearLayout[]{
                findViewById(R.id.nav_river),
                findViewById(R.id.nav_history),
                findViewById(R.id.nav_settings)};
        for (int i = 0; i < navItems.length; i++) {
            final int index = i;
            navItems[i].setOnClickListener(new View.OnClickListener() {
                @Override public void onClick(View v) { selectTab(index); }
            });
        }
        btnTheme.setOnClickListener(new View.OnClickListener() {
            @Override public void onClick(View v) {
                boolean night = FlowTheme.isNight(MainActivity.this);
                FlowTheme.setMode(MainActivity.this, night ? FlowTheme.MODE_LIGHT : FlowTheme.MODE_DARK);
                recreate();
            }
        });
        paintThemeButton();

        home = new HomeScreen(this, this);
        history = new HistoryScreen(this, this);
        settings = new SettingsScreen(this, this);

        int savedTab = savedInstanceState == null ? -1 : savedInstanceState.getInt(STATE_TAB, -1);
        tab = savedTab >= 0 ? savedTab : getIntent().getIntExtra(EXTRA_TAB, 0);
        if (tab < 0 || tab > 2) tab = 0;
        showTab(tab);

        startTimerService();
        refresh();
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        int target = intent.getIntExtra(EXTRA_TAB, -1);
        if (target >= 0 && target <= 2) selectTab(target);
    }

    @Override
    protected void onResume() {
        super.onResume();
        resumed = true;
        refreshPermissions();
        paintThemeButton();
        home.update();
        if (tab == 1 && historyDirty) {
            history.update();
            historyDirty = false;
        }
        if (tab == 2) settings.update();
        handler.removeCallbacks(poll);
        pollTicks = 0;
        handler.post(poll);
    }

    @Override
    protected void onPause() {
        resumed = false;
        handler.removeCallbacks(poll);
        super.onPause();
    }

    @Override
    protected void onSaveInstanceState(Bundle outState) {
        super.onSaveInstanceState(outState);
        outState.putInt(STATE_TAB, tab);
    }

    @Override
    protected void onDestroy() {
        handler.removeCallbacks(poll);
        super.onDestroy();
    }

    private void paintThemeButton() {
        btnTheme.setImageResource(FlowTheme.isNight(this) ? R.drawable.ic_sun : R.drawable.ic_moon);
        btnTheme.setImageTintList(android.content.res.ColorStateList.valueOf(FlowUi.color(this, R.color.flow_icon)));
    }

    private void startTimerService() {
        Intent i = new Intent(this, TimerService.class);
        try {
            if (Build.VERSION.SDK_INT >= 26) startForegroundService(i); else startService(i);
        } catch (Exception ignored) {
            // 系统限制后台启动时忽略；界面仍可用。
        }
    }

    // ---------- 页面切换 ----------
    public void selectTab(int index) {
        if (index < 0 || index > 2) return;
        tab = index;
        showTab(tab);
        if (index == 1) refresh();
    }

    private void showTab(int index) {
        content.removeAllViews();
        View page;
        if (index == 0) {
            page = home.view();
            headerTitle.setText(R.string.app_name);
            headerSubtitle.setText(FlowUi.dateLine());
            home.update();
        } else if (index == 1) {
            page = history.view();
            headerTitle.setText(R.string.nav_history);
            headerSubtitle.setText(R.string.history_subtitle);
            history.update();
            historyDirty = false;
        } else {
            page = settings.view();
            headerTitle.setText(R.string.nav_settings);
            headerSubtitle.setText(R.string.settings_subtitle);
            settings.update();
        }
        content.addView(page, new FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));
        for (int i = 0; i < navItems.length; i++) navItems[i].setSelected(i == index);
    }

    // ---------- 状态读取 ----------
    private void refreshPermissions() {
        vaultOk = store.hasVault();
        spoolOk = store.hasSpool();
    }

    private void refresh() {
        if (refreshing) return;
        refreshing = true;
        loading = !loadedOnce;
        new Thread(new Runnable() {
            @Override public void run() {
                final boolean v = store.hasVault();
                final boolean s = store.hasSpool();
                RiverState snapshot = null;
                try {
                    if (v) snapshot = store.read();
                } catch (Exception ignored) {
                    // 读取失败保留上一次已确认的快照，界面显示旧状态而不是闪回空闲。
                }
                boolean changed = false;
                String alert = null;
                if (s) {
                    // 始终核对回执（不再限定在「记录」页）：批次文件从 spool 移除后，
                    // 按 data.river.spoolAcks 的处理结果区分已生效 / 跳过 / 拒绝。
                    List<OpLog.Receipt> waiting = OpLog.unsynced(MainActivity.this);
                    if (!waiting.isEmpty()) {
                        long now = System.currentTimeMillis();
                        List<OpLog.Receipt> gone = new ArrayList<>();
                        for (OpLog.Receipt receipt : waiting) {
                            try {
                                if (!store.pending(receipt.file)) gone.add(receipt);
                            } catch (Exception ignored) {
                                // spool 暂时不可读时保留待同步状态，下次轮询再核对。
                            }
                        }
                        if (!gone.isEmpty()) {
                            Map<String, RiverStore.Ack> acks = new HashMap<>();
                            try {
                                for (RiverStore.Ack ack : store.readAcks()) acks.put(ack.file, ack);
                                boolean missing = false;
                                for (OpLog.Receipt receipt : gone) {
                                    if (!acks.containsKey(receipt.file)) { missing = true; break; }
                                }
                                if (missing) {
                                    // data.json 的落盘偶尔比文件消失晚一拍，稍等再读一次
                                    Thread.sleep(60);
                                    for (RiverStore.Ack ack : store.readAcks()) acks.put(ack.file, ack);
                                }
                            } catch (Exception ignored) {
                                // 读不到回执时下面按 unknown 处理，不会把未确认说成已生效。
                            }
                            for (OpLog.Receipt receipt : gone) {
                                RiverStore.Ack ack = acks.get(receipt.file);
                                String outcome = ack == null ? OpLog.OUTCOME_UNKNOWN : ack.status;
                                String reason = ack == null ? "" : ack.reason;
                                if (OpLog.markOutcome(MainActivity.this, receipt.file, outcome, reason, now)) {
                                    changed = true;
                                    if (!OpLog.OUTCOME_APPLIED.equals(outcome) && alert == null) {
                                        alert = outcomeMessage(receipt.op, outcome, reason);
                                    }
                                }
                            }
                        }
                    }
                }
                final RiverState got = snapshot;
                final boolean changedOnDisk = changed;
                final String message = alert;
                runOnUiThread(new Runnable() {
                    @Override public void run() {
                        if (isFinishing() || isDestroyed()) return;
                        refreshing = false;
                        loadedOnce = true;
                        loading = false;
                        vaultOk = v;
                        spoolOk = s;
                        if (got != null) {
                            state = got;
                            if (got.start > 0) PendingState.reconcile(MainActivity.this, got);
                        } else if (!v) state = RiverState.IDLE;
                        if (changedOnDisk) historyDirty = true;
                        if (message != null) toast(message);
                        applyState();
                    }
                });
            }
        }, "timeriver-read").start();
    }

    private String outcomeMessage(String op, String outcome, String reason) {
        String opLabel = HistoryScreen.opLabel(this, op);
        if (OpLog.OUTCOME_UNKNOWN.equals(outcome)) {
            return getString(R.string.toast_op_unconfirmed, opLabel);
        }
        return getString(R.string.toast_op_not_applied, opLabel, HistoryScreen.reasonText(this, reason));
    }

    private void applyState() {
        home.update();
        if (tab == 1 && historyDirty) {
            history.update();
            historyDirty = false;
        }
        if (tab == 2) settings.update();
        syncBall();
    }

    private void syncBall() {
        boolean shouldShow = state().start > 0 && ballEnabled() && canDrawOverlays();
        if (shouldShow) {
            // 以服务真实存活状态为准：BallService 自行退出后 ballRequested 可能还是 true，
            // 只看这个标志会导致胶囊再也起不来。
            if (!BallService.isRunning()) {
                try {
                    startService(new Intent(this, BallService.class));
                    ballRequested = true;
                } catch (Exception e) {
                    ballRequested = false;
                }
            } else {
                ballRequested = true;
            }
        } else if (ballRequested || BallService.isRunning()) {
            ballRequested = false;
            try {
                stopService(new Intent(this, BallService.class));
            } catch (Exception ignored) { }
        }
    }

    // ---------- ScreenHost ----------
    @Override public RiverState state() {
        return PendingState.merge(this, state).withVaultId(store.vaultId());
    }

    @Override public boolean pendingStart() {
        return state.start == 0 && PendingState.active(this);
    }

    private void clearPending() {
        PendingState.clear(this);
    }

    @Override public void startRiver(final String name, final String category) {
        final String text = name == null ? "" : name.trim();
        if (text.isEmpty()) {
            toast(getString(R.string.home_start_empty));
            return;
        }
        if (state().start > 0 || pendingStart() || startPendingOp) return;
        if (!spoolOk) {
            toast(getString(R.string.toast_spool_missing));
            selectTab(2);
            return;
        }
        startPendingOp = true;
        final RiverState base = state.withVaultId(store.vaultId());
        final long now = System.currentTimeMillis();
        new Thread(new Runnable() {
            @Override public void run() {
                try {
                    final String file = store.enqueueStart(text, category, now);
                    RiverState optimistic = RiverState.pendingStart(text, now, getColor(R.color.flow_accent), base);
                    OpLog.add(MainActivity.this, file, "start", optimistic, now);
                    PendingState.begin(MainActivity.this, text, category, now);
                    runOnUiThread(new Runnable() {
                        @Override public void run() {
                            startPendingOp = false;
                            historyDirty = true;
                            toast(getString(R.string.toast_start_queued));
                            refresh();
                        }
                    });
                } catch (final Exception e) {
                    runOnUiThread(new Runnable() {
                        @Override public void run() {
                            startPendingOp = false;
                            toast(e.getMessage());
                            refresh();
                        }
                    });
                }
            }
        }, "timeriver-start").start();
    }

    @Override public boolean loading() { return loading; }

    @Override public boolean hasVault() { return vaultOk; }

    @Override public boolean hasSpool() { return spoolOk; }

    @Override public boolean hasNoticePermission() {
        if (Build.VERSION.SDK_INT >= 33) {
            return checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED;
        }
        NotificationManager nm = getSystemService(NotificationManager.class);
        return nm != null && nm.areNotificationsEnabled();
    }

    @Override public boolean canDrawOverlays() {
        return Settings.canDrawOverlays(this);
    }

    @Override public boolean capsuleShowing() {
        return (ballRequested || BallService.isRunning()) && ballEnabled() && canDrawOverlays() && state().start > 0;
    }

    @Override public boolean ballEnabled() {
        return getSharedPreferences(UI_PREFS, MODE_PRIVATE).getBoolean(KEY_BALL_ENABLED, true);
    }

    @Override public void setBallEnabled(boolean enabled) {
        getSharedPreferences(UI_PREFS, MODE_PRIVATE).edit().putBoolean(KEY_BALL_ENABLED, enabled).apply();
        if (!enabled) {
            ballRequested = false;
            try {
                stopService(new Intent(this, BallService.class));
            } catch (Exception ignored) { }
        }
        syncBall();
    }

    @Override public String themeMode() {
        return FlowTheme.mode(this);
    }

    @Override public void enqueueOp(String op) {
        RiverState current = state().withVaultId(store.vaultId());
        if (current.start == 0) {
            toast(getString(R.string.toast_no_state));
            return;
        }
        if (opPending) return;
        if (!spoolOk) {
            toast(getString(R.string.toast_spool_missing));
            selectTab(2);
            return;
        }
        final boolean fromPending = pendingStart();
        opPending = true;
        final RiverState snapshot = current;
        final String action = op;
        new Thread(new Runnable() {
            @Override public void run() {
                try {
                    long now = System.currentTimeMillis();
                    final String file = store.enqueue(action, now, snapshot);
                    OpLog.add(MainActivity.this, file, action, snapshot, now);
                    if (fromPending) {
                        // 待同步期间的暂停 / 继续 / 停止也记进本地状态，界面与后续快照随之切换
                        PendingState.recordOp(MainActivity.this, action, now);
                    }
                    runOnUiThread(new Runnable() {
                        @Override public void run() {
                            opPending = false;
                            historyDirty = true;
                            if ("stop".equals(action)) clearPending();
                            toast(getString(R.string.toast_op_queued, FlowUi.batchShort(file)));
                            refresh();
                        }
                    });
                } catch (final Exception e) {
                    runOnUiThread(new Runnable() {
                        @Override public void run() {
                            opPending = false;
                            toast(e.getMessage());
                            refresh();
                        }
                    });
                }
            }
        }, "timeriver-op").start();
    }

    @Override public void pickFolder(boolean spool) {
        if (spool && !store.hasVault()) {
            toast(getString(R.string.toast_need_vault));
            return;
        }
        try {
            startActivityForResult(store.picker(spool), spool ? SPOOL : VAULT);
        } catch (Exception e) {
            toast(e.getMessage());
        }
    }

    @Override public void requestNotice() {
        if (Build.VERSION.SDK_INT >= 33) {
            requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, NOTICE);
        } else {
            openAppNotificationSettings();
        }
    }

    @Override public void openOverlay() {
        try {
            Intent i = new Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, Uri.parse("package:" + getPackageName()));
            startActivity(i);
        } catch (Exception e) {
            try {
                startActivity(new Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION));
            } catch (Exception ignored) {
                toast(getString(R.string.toast_need_overlay));
            }
        }
    }

    @Override public void openAppNotificationSettings() {
        try {
            Intent i = new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS)
                    .putExtra(Settings.EXTRA_APP_PACKAGE, getPackageName());
            startActivity(i);
        } catch (Exception e) {
            toast(getString(R.string.toast_need_notice));
        }
    }

    @Override public void openInObsidian(String action) {
        String target = (action == null || action.trim().isEmpty()) ? "panel" : action.trim();
        Uri uri = Uri.parse("obsidian://openflow").buildUpon()
                .appendQueryParameter("action", target)
                .build();
        Intent intent = new Intent(Intent.ACTION_VIEW, uri);
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        try {
            startActivity(intent);
        } catch (ActivityNotFoundException e) {
            toast(getString(R.string.toast_obsidian_missing));
        } catch (Exception e) {
            toast(getString(R.string.toast_obsidian_open_failed));
        }
    }

    @Override public void sendTestNotification() {
        if (!hasNoticePermission()) {
            toast(getString(R.string.toast_need_notice));
            requestNotice();
            return;
        }
        NotificationManager nm = getSystemService(NotificationManager.class);
        if (nm == null) return;
        NotificationChannel channel = new NotificationChannel(CHANNEL_ALERT,
                getString(R.string.notification_channel_alert), NotificationManager.IMPORTANCE_DEFAULT);
        channel.setDescription("TimeRiver 测试与提醒");
        nm.createNotificationChannel(channel);

        Intent open = new Intent(this, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent pi = PendingIntent.getActivity(this, 3, open,
                PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        Notification n = new Notification.Builder(this, CHANNEL_ALERT)
                .setSmallIcon(R.drawable.ic_river)
                .setColor(getColor(R.color.flow_accent))
                .setContentTitle(getString(R.string.test_notice_title))
                .setContentText(getString(R.string.test_notice_text))
                .setContentIntent(pi)
                .setAutoCancel(true)
                .build();
        nm.notify(NOTIFICATION_TEST_ID, n);
        toast(getString(R.string.toast_notice_sent));
    }

    @Override public void setThemeMode(String mode) {
        FlowTheme.setMode(this, mode);
        recreate();
    }

    @Override public void toast(String message) {
        String text = message == null || message.trim().isEmpty() ? getString(R.string.toast_operation_failed) : message;
        android.widget.Toast.makeText(getApplicationContext(), text, android.widget.Toast.LENGTH_SHORT).show();
    }

    @Override public void refreshNow() {
        refresh();
    }

    // ---------- 授权结果 ----------
    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode != VAULT && requestCode != SPOOL) return;
        if (resultCode != RESULT_OK || data == null) return;
        try {
            store.accept(requestCode == SPOOL, data);
            toast(getString(R.string.toast_auth_ok));
        } catch (Exception e) {
            toast(e.getMessage());
        }
        refreshPermissions();
        home.update();
        if (tab == 2) settings.update();
        refresh();
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == NOTICE) {
            home.update();
            if (tab == 2) settings.update();
        }
    }
}
