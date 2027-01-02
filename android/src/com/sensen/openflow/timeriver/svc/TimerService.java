package com.sensen.openflow.timeriver.svc;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Intent;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.text.TextUtils;
import android.widget.RemoteViews;

import com.sensen.openflow.timeriver.MainActivity;
import com.sensen.openflow.timeriver.R;
import com.sensen.openflow.timeriver.core.PendingState;
import com.sensen.openflow.timeriver.core.RiverState;
import com.sensen.openflow.timeriver.core.RiverStore;
import com.sensen.openflow.timeriver.ui.FlowUi;

/**
 * 后台镜像：读取已确认的 data.json，刷新一条常驻通知。
 * 通知外观沿用插件令牌（药丸按钮、主题色圆点、等宽计时），并提供暂停 / 继续 / 停止三个动作，
 * 动作通过 ActionReceiver 只写一个 spool 批次。
 */
public final class TimerService extends Service {

    private static final int ID = 17;
    private static final String CHANNEL = "timer";

    private final Handler handler = new Handler(Looper.getMainLooper());
    private RiverStore store;
    private NotificationManager nm;
    private boolean reading = false;
    private boolean destroyed = false;
    private RiverState cached = RiverState.IDLE;

    /** 每秒用缓存快照刷新计时文字；暂停或空闲时不重复通知。 */
    private final Runnable tick = new Runnable() {
        @Override public void run() {
            if (destroyed) return;
            if (nm != null && cached.start > 0 && cached.pausedAt == 0) {
                nm.notify(ID, buildNotification(cached));
            }
            handler.postDelayed(this, Math.max(40L, 1000L - (System.currentTimeMillis() % 1000L)));
        }
    };

    /** 每两秒后台读一次 data.json，仅在状态变化时更新缓存并通知。 */
    private final Runnable readLoop = new Runnable() {
        @Override public void run() {
            if (destroyed) return;
            update();
            handler.postDelayed(this, 2000);
        }
    };

    @Override
    public void onCreate() {
        super.onCreate();
        store = new RiverStore(this);
        nm = getSystemService(NotificationManager.class);
        if (nm != null) {
            NotificationChannel channel = new NotificationChannel(CHANNEL,
                    getString(R.string.notification_channel_timer), NotificationManager.IMPORTANCE_LOW);
            channel.setDescription("当前河流的计时与暂停 / 停止操作");
            channel.setShowBadge(false);
            channel.setSound(null, null);
            channel.enableVibration(false);
            nm.createNotificationChannel(channel);
        }
        startForeground(ID, buildNotification(RiverState.IDLE));
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        handler.removeCallbacks(tick);
        handler.removeCallbacks(readLoop);
        handler.post(tick);
        handler.post(readLoop);
        return START_STICKY;
    }

    private void update() {
        if (reading) return;
        reading = true;
        new Thread(new Runnable() {
            @Override public void run() {
                RiverState snapshot = RiverState.IDLE;
                boolean readOk = false;
                try {
                    if (store.hasVault()) {
                        snapshot = store.read();
                        if (snapshot.start > 0) PendingState.reconcile(TimerService.this, snapshot);
                        // 与首页共用同一份有效状态：待同步开始也要反映在通知栏与操作按钮上
                        snapshot = PendingState.merge(TimerService.this, snapshot);
                        readOk = true;
                    }
                } catch (Exception ignored) {
                    // 读取失败时保留上一帧通知，不要把进行中的计时闪回空闲。
                }
                final RiverState got = snapshot;
                final boolean ok = readOk;
                handler.post(new Runnable() {
                    @Override public void run() {
                        reading = false;
                        if (destroyed || nm == null || !ok) return;
                        if (sameSnapshot(cached, got)) return;
                        cached = got;
                        nm.notify(ID, buildNotification(got));
                    }
                });
            }
        }, "timeriver-notify").start();
    }

    private static boolean sameSnapshot(RiverState a, RiverState b) {
        if (a == b) return true;
        if (a == null || b == null) return false;
        return a.start == b.start && a.pausedAt == b.pausedAt && TextUtils.equals(a.name, b.name);
    }

    private Notification buildNotification(RiverState s) {
        Intent open = new Intent(this, MainActivity.class)
                .addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent contentIntent = PendingIntent.getActivity(this, 1, open,
                PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);

        Notification.Builder b = new Notification.Builder(this, CHANNEL)
                .setSmallIcon(R.drawable.ic_river)
                .setColor(getColor(R.color.flow_accent))
                .setContentIntent(contentIntent)
                .setOnlyAlertOnce(true)
                .setShowWhen(false)
                .setCategory(Notification.CATEGORY_STOPWATCH)
                .setVisibility(Notification.VISIBILITY_PUBLIC);
        if (Build.VERSION.SDK_INT >= 31) {
            b.setForegroundServiceBehavior(Notification.FOREGROUND_SERVICE_IMMEDIATE);
        }

        if (s.start == 0) {
            b.setContentTitle(getString(R.string.notification_title_idle))
                    .setContentText(getString(R.string.notification_idle_desc))
                    .setOngoing(false);
            return b.build();
        }

        boolean paused = s.pausedAt > 0;
        String name = TextUtils.isEmpty(s.name) ? getString(R.string.history_unnamed) : s.name;
        String stateText = paused
                ? getString(R.string.notification_state_paused) + " · " + getString(R.string.home_paused_at, FlowUi.clockOfDay(s.pausedAt))
                : getString(R.string.notification_state_running) + " · " + getString(R.string.home_started_at, FlowUi.clockOfDay(s.start));
        String time = FlowUi.formatClock(s.elapsed(System.currentTimeMillis()));

        int textColor = getColor(R.color.flow_text);
        int metaColor = getColor(R.color.flow_notify_meta);

        RemoteViews compact = new RemoteViews(getPackageName(), R.layout.notification_timer_compact);
        compact.setTextViewText(R.id.note_name, name);
        compact.setTextViewText(R.id.note_state, stateText);
        compact.setTextViewText(R.id.note_time, time);
        compact.setTextColor(R.id.note_name, textColor);
        compact.setTextColor(R.id.note_state, metaColor);
        compact.setTextColor(R.id.note_time, textColor);

        RemoteViews expanded = new RemoteViews(getPackageName(), R.layout.notification_timer_expanded);
        expanded.setTextViewText(R.id.note_name, name);
        expanded.setTextViewText(R.id.note_state, stateText);
        expanded.setTextViewText(R.id.note_time, time);
        expanded.setTextColor(R.id.note_name, textColor);
        expanded.setTextColor(R.id.note_state, metaColor);
        expanded.setTextColor(R.id.note_time, textColor);
        expanded.setTextViewText(R.id.note_primary, getString(paused ? R.string.action_resume : R.string.action_pause));
        expanded.setOnClickPendingIntent(R.id.note_primary, opIntent(paused ? "resume" : "pause", paused ? 102 : 101));
        expanded.setOnClickPendingIntent(R.id.note_stop, opIntent("stop", 103));

        b.setCustomContentView(compact)
                .setCustomBigContentView(expanded)
                .setOngoing(true);
        return b.build();
    }

    private PendingIntent opIntent(String op, int requestCode) {
        Intent intent = new Intent(this, ActionReceiver.class)
                .setAction(ActionReceiver.ACTION_OP)
                .putExtra(ActionReceiver.EXTRA_OP, op);
        return PendingIntent.getBroadcast(this, requestCode, intent,
                PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    @Override
    public void onDestroy() {
        destroyed = true;
        handler.removeCallbacks(tick);
        handler.removeCallbacks(readLoop);
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
