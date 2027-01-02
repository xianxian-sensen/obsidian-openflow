package com.sensen.openflow.timeriver.svc;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.PixelFormat;
import android.graphics.Rect;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.provider.Settings;
import android.text.TextUtils;
import android.util.DisplayMetrics;
import android.view.Gravity;
import android.view.View;
import android.view.WindowManager;

import com.sensen.openflow.timeriver.MainActivity;
import com.sensen.openflow.timeriver.R;
import com.sensen.openflow.timeriver.core.OpLog;
import com.sensen.openflow.timeriver.core.PendingState;
import com.sensen.openflow.timeriver.core.RiverState;
import com.sensen.openflow.timeriver.core.RiverStore;
import com.sensen.openflow.timeriver.ui.CapsuleView;
import com.sensen.openflow.timeriver.ui.FlowTheme;
import com.sensen.openflow.timeriver.ui.FlowUi;

/**
 * 悬浮胶囊：在其他应用上层显示当前河流（插件 .openflow-river-capsule 外观）。
 * 点击展开暂停 / 继续 与停止；按住可拖动（松手吸附左右边缘并记住位置）；
 * 8 秒无操作自动收起；空闲或首页关闭开关时自行退出。
 */
public final class BallService extends Service {

    private static final int NOTIFICATION_ID = 18;
    private static final String CHANNEL = "capsule";
    private static final long COLLAPSE_DELAY_MS = 8000L;
    private static final String PREFS = "flow_ui";
    private static final String KEY_ENABLED = "ball_enabled";
    private static final String KEY_X = "capsule_x";
    private static final String KEY_Y = "capsule_y";

    private final Handler handler = new Handler(Looper.getMainLooper());
    private final Runnable collapse = new Runnable() {
        @Override public void run() {
            if (capsule != null) capsule.setExpanded(false, false);
        }
    };

    /** 服务是否真的在运行：MainActivity 据此判断要不要重新拉起胶囊。 */
    private static volatile boolean running = false;

    public static boolean isRunning() {
        return running;
    }

    private RiverStore store;
    private WindowManager wm;
    private CapsuleView capsule;
    private WindowManager.LayoutParams lp;
    private RiverState state = RiverState.IDLE;
    private boolean destroyed = false;
    private boolean reading = false;
    private boolean opPending = false;
    private int dragStartX;
    private int dragStartY;

    private final Runnable tick = new Runnable() {
        @Override public void run() {
            if (destroyed) return;
            if (state.start > 0 && capsule != null) {
                capsule.bind(displayName(state), FlowUi.formatClock(state.elapsed(System.currentTimeMillis())),
                        state.pausedAt > 0, state.color, true);
            }
            handler.postDelayed(this, Math.max(40L, 1000L - (System.currentTimeMillis() % 1000L)));
        }
    };

    private final Runnable refreshLoop = new Runnable() {
        @Override public void run() {
            if (destroyed) return;
            refreshOnce();
            handler.postDelayed(this, 2000);
        }
    };

    @Override
    protected void attachBaseContext(Context newBase) {
        super.attachBaseContext(FlowTheme.wrap(newBase));
    }

    @Override
    public void onCreate() {
        super.onCreate();
        running = true;
        store = new RiverStore(this);
        wm = getSystemService(WindowManager.class);
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (!Settings.canDrawOverlays(this) || !ballEnabled()) {
            stopSelf();
            return START_NOT_STICKY;
        }
        startForeground(NOTIFICATION_ID, buildNotification());
        if (capsule == null) showCapsule();
        handler.removeCallbacks(tick);
        handler.removeCallbacks(refreshLoop);
        handler.post(tick);
        handler.post(refreshLoop);
        return START_STICKY;
    }

    private boolean ballEnabled() {
        return getSharedPreferences(PREFS, MODE_PRIVATE).getBoolean(KEY_ENABLED, true);
    }

    private Notification buildNotification() {
        NotificationManager nm = getSystemService(NotificationManager.class);
        if (nm != null) {
            NotificationChannel channel = new NotificationChannel(CHANNEL,
                    getString(R.string.notification_channel_capsule), NotificationManager.IMPORTANCE_LOW);
            channel.setShowBadge(false);
            channel.setSound(null, null);
            channel.enableVibration(false);
            nm.createNotificationChannel(channel);
        }
        Intent open = new Intent(this, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent pi = PendingIntent.getActivity(this, 2, open,
                PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        Notification.Builder b = new Notification.Builder(this, CHANNEL)
                .setSmallIcon(R.drawable.ic_river)
                .setColor(getColor(R.color.flow_accent))
                .setContentTitle(getString(R.string.app_name))
                .setContentText(getString(R.string.capsule_running_notice))
                .setContentIntent(pi)
                .setOngoing(true)
                .setOnlyAlertOnce(true);
        if (Build.VERSION.SDK_INT >= 31) {
            b.setForegroundServiceBehavior(Notification.FOREGROUND_SERVICE_IMMEDIATE);
        }
        return b.build();
    }

    private void showCapsule() {
        if (capsule != null || wm == null) return;
        final CapsuleView view = new CapsuleView(this);
        view.setInteractive(true);
        view.setListener(new CapsuleView.Listener() {
            @Override public void onPauseResume() {
                if (state.start == 0) return;
                enqueue(state.pausedAt > 0 ? "resume" : "pause");
            }

            @Override public void onStop() {
                if (state.start == 0) return;
                enqueue("stop");
            }

            @Override public void onExpandedChanged(boolean expanded) {
                handler.removeCallbacks(collapse);
                if (expanded) handler.postDelayed(collapse, COLLAPSE_DELAY_MS);
                if (view != null) {
                    view.post(new Runnable() {
                        @Override public void run() { keepOnScreen(); }
                    });
                }
            }

            @Override public void onDragStart() {
                handler.removeCallbacks(collapse);
                dragStartX = lp != null ? lp.x : 0;
                dragStartY = lp != null ? lp.y : 0;
            }

            @Override public void onDrag(float dx, float dy) {
                if (capsule == null || lp == null || wm == null) return;
                int[] screen = screenSize();
                int w = capsule.getWidth(), h = capsule.getHeight();
                int maxX = Math.max(0, screen[0] - w);
                int minY = statusBarHeight() + FlowUi.dp(BallService.this, 4);
                int maxY = Math.max(minY, screen[1] - navigationBarHeight() - h - FlowUi.dp(BallService.this, 8));
                lp.x = clamp(dragStartX + Math.round(dx), 0, maxX);
                lp.y = clamp(dragStartY + Math.round(dy), minY, maxY);
                try {
                    wm.updateViewLayout(capsule, lp);
                } catch (Exception ignored) { }
            }

            @Override public void onDragEnd() {
                if (capsule == null || lp == null || wm == null) return;
                int[] screen = screenSize();
                int maxX = Math.max(0, screen[0] - capsule.getWidth());
                // 松手吸附到左右边缘，位置写入偏好供下次恢复
                int edge = FlowUi.dp(BallService.this, 6);
                boolean left = lp.x + capsule.getWidth() / 2f < screen[0] / 2f;
                lp.x = left ? Math.min(edge, maxX) : Math.max(0, maxX - edge);
                try {
                    wm.updateViewLayout(capsule, lp);
                } catch (Exception ignored) { }
                savePosition();
                if (capsule.isExpanded()) handler.postDelayed(collapse, COLLAPSE_DELAY_MS);
            }
        });

        lp = new WindowManager.LayoutParams(
                WindowManager.LayoutParams.WRAP_CONTENT,
                WindowManager.LayoutParams.WRAP_CONTENT,
                WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY,
                WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE
                        | WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN,
                PixelFormat.TRANSLUCENT);
        lp.gravity = Gravity.TOP | Gravity.START;
        int[] screen = screenSize();
        view.measure(View.MeasureSpec.makeMeasureSpec(screen[0], View.MeasureSpec.AT_MOST),
                View.MeasureSpec.makeMeasureSpec(0, View.MeasureSpec.UNSPECIFIED));
        placeCapsule(view);
        try {
            wm.addView(view, lp);
            capsule = view;
        } catch (Exception ignored) {
            capsule = null;
        }
    }

    private void placeCapsule(View view) {
        int[] screen = screenSize();
        int w = Math.max(view.getMeasuredWidth(), view.getWidth());
        int h = Math.max(view.getMeasuredHeight(), view.getHeight());
        if (w <= 0) w = FlowUi.dp(this, 160);
        if (h <= 0) h = FlowUi.dp(this, 36);
        int maxX = Math.max(0, screen[0] - w);
        int minY = statusBarHeight() + FlowUi.dp(this, 4);
        int maxY = Math.max(minY, screen[1] - navigationBarHeight() - h - FlowUi.dp(this, 8));
        SharedPreferences p = getSharedPreferences(PREFS, MODE_PRIVATE);
        float fx = p.getFloat(KEY_X, -1f);
        float fy = p.getFloat(KEY_Y, -1f);
        int x, y;
        if (fx < 0f || fy < 0f) {
            // 默认右下角（与插件桌面胶囊一致），距右 14dp、距底 64dp
            x = Math.max(0, screen[0] - w - FlowUi.dp(this, 14));
            y = screen[1] - navigationBarHeight() - h - FlowUi.dp(this, 64);
        } else {
            x = Math.round(fx * maxX);
            y = minY + Math.round(fy * (maxY - minY));
        }
        lp.x = clamp(x, 0, maxX);
        lp.y = clamp(y, minY, maxY);
    }

    private void keepOnScreen() {
        if (capsule == null || lp == null || wm == null) return;
        int w = capsule.getWidth(), h = capsule.getHeight();
        if (w <= 0 || h <= 0) return;
        int[] screen = screenSize();
        int maxX = Math.max(0, screen[0] - w);
        int minY = statusBarHeight() + FlowUi.dp(this, 4);
        int maxY = Math.max(minY, screen[1] - navigationBarHeight() - h - FlowUi.dp(this, 8));
        int nx = clamp(lp.x, 0, maxX);
        int ny = clamp(lp.y, minY, maxY);
        if (nx != lp.x || ny != lp.y) {
            lp.x = nx;
            lp.y = ny;
            try {
                wm.updateViewLayout(capsule, lp);
            } catch (Exception ignored) { }
        }
    }

    private void savePosition() {
        if (lp == null || capsule == null) return;
        int[] screen = screenSize();
        int w = capsule.getWidth(), h = capsule.getHeight();
        int maxX = Math.max(0, screen[0] - w);
        int minY = statusBarHeight() + FlowUi.dp(this, 4);
        int maxY = Math.max(minY, screen[1] - navigationBarHeight() - h - FlowUi.dp(this, 8));
        float fx = maxX <= 0 ? 0f : clamp01(lp.x / (float) maxX);
        float fy = maxY <= minY ? 0f : clamp01((lp.y - minY) / (float) (maxY - minY));
        getSharedPreferences(PREFS, MODE_PRIVATE).edit()
                .putFloat(KEY_X, fx).putFloat(KEY_Y, fy).apply();
    }

    private static float clamp01(float v) {
        return Math.max(0f, Math.min(1f, v));
    }

    private static int clamp(int v, int min, int max) {
        return Math.max(min, Math.min(max, v));
    }

    private int[] screenSize() {
        if (Build.VERSION.SDK_INT >= 30) {
            WindowManager manager = getSystemService(WindowManager.class);
            if (manager != null) {
                Rect bounds = manager.getCurrentWindowMetrics().getBounds();
                return new int[]{bounds.width(), bounds.height()};
            }
        }
        DisplayMetrics dm = getResources().getDisplayMetrics();
        return new int[]{dm.widthPixels, dm.heightPixels};
    }

    private int statusBarHeight() {
        int id = getResources().getIdentifier("status_bar_height", "dimen", "android");
        return id > 0 ? getResources().getDimensionPixelSize(id) : 0;
    }

    private int navigationBarHeight() {
        int id = getResources().getIdentifier("navigation_bar_height", "dimen", "android");
        return id > 0 ? getResources().getDimensionPixelSize(id) : 0;
    }

    private void refreshOnce() {
        if (reading) return;
        reading = true;
        new Thread(new Runnable() {
            @Override public void run() {
                RiverState snapshot = store.hasVault() ? null : RiverState.IDLE;
                try {
                    if (store.hasVault()) snapshot = store.read();
                } catch (Exception ignored) {
                    // 保留上一帧；授权被撤销时按空闲处理。
                }
                final RiverState got = snapshot;
                handler.post(new Runnable() {
                    @Override public void run() {
                        reading = false;
                        if (destroyed) return;
                        if (got != null) {
                            if (got.start > 0) PendingState.reconcile(BallService.this, got);
                            // 与首页共用同一份有效状态：待同步开始尚未落盘时胶囊也不能自行消失
                            state = PendingState.merge(BallService.this, got);
                            applyState();
                        }
                    }
                });
            }
        }, "timeriver-capsule-read").start();
    }

    private void applyState() {
        if (state.start == 0 || !ballEnabled()) {
            handler.removeCallbacks(collapse);
            removeCapsule();
            stopSelf();
            return;
        }
        if (capsule == null) showCapsule();
        if (capsule != null) {
            capsule.bind(displayName(state), FlowUi.formatClock(state.elapsed(System.currentTimeMillis())),
                    state.pausedAt > 0, state.color, true);
            keepOnScreen();
        }
    }

    private void enqueue(final String op) {
        if (opPending || state.start == 0) return;
        opPending = true;
        final RiverState snapshot = state;
        new Thread(new Runnable() {
            @Override public void run() {
                try {
                    long now = System.currentTimeMillis();
                    String file = store.enqueue(op, now, snapshot);
                    OpLog.add(BallService.this, file, op, snapshot, now);
                    // 待同步期间的操作与首页一样写入本地乐观状态，避免后续快照对不上
                    if (PendingState.active(BallService.this) && PendingState.start(BallService.this) == snapshot.start) {
                        PendingState.recordOp(BallService.this, op, now);
                    }
                } catch (Exception ignored) {
                    // 过期快照被拒绝时等下一次轮询刷新。
                } finally {
                    handler.post(new Runnable() {
                        @Override public void run() {
                            opPending = false;
                            if (capsule != null) capsule.setExpanded(false, false);
                            handler.removeCallbacks(collapse);
                            refreshOnce();
                        }
                    });
                }
            }
        }, "timeriver-capsule-op").start();
    }

    private String displayName(RiverState s) {
        return TextUtils.isEmpty(s.name) ? getString(R.string.history_unnamed) : s.name;
    }

    private void removeCapsule() {
        if (capsule != null && wm != null) {
            try {
                wm.removeView(capsule);
            } catch (Exception ignored) { }
            capsule = null;
        }
        lp = null;
    }

    @Override
    public void onDestroy() {
        running = false;
        destroyed = true;
        handler.removeCallbacks(tick);
        handler.removeCallbacks(refreshLoop);
        handler.removeCallbacks(collapse);
        removeCapsule();
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
