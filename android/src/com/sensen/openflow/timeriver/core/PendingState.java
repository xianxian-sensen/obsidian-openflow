package com.sensen.openflow.timeriver.core;

import android.content.Context;
import android.content.SharedPreferences;

import com.sensen.openflow.timeriver.R;

/**
 * 本机「待同步开始」状态：App 已写入 start 批次、插件尚未落盘到 data.json 期间的乐观计时。
 *
 * <p>首页、通知栏、悬浮胶囊与通知动作共用这一份状态，避免有的界面显示待同步计时、
 * 有的界面还是空闲。data.json 一旦出现 running，由 {@link #reconcile} 结束待同步状态。</p>
 */
public final class PendingState {

    public static final String PREFS = "flow_ui";
    public static final String KEY_BALL_ENABLED = "ball_enabled";
    private static final String KEY_START = "pending_start";
    private static final String KEY_NAME = "pending_name";
    private static final String KEY_CAT = "pending_category";
    private static final String KEY_PAUSED = "pending_paused_at";
    /** 与插件端 start 批次 15 分钟过期规则一致。 */
    public static final long TTL = 15L * 60 * 1000;

    private PendingState() { }

    private static SharedPreferences prefs(Context context) {
        return context.getApplicationContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    /** 记下一次待同步的开始，并清掉上一段遗留的暂停时刻。 */
    public static void begin(Context context, String name, String category, long at) {
        prefs(context).edit()
                .putLong(KEY_START, at)
                .putString(KEY_NAME, name == null ? "" : name)
                .putString(KEY_CAT, category == null ? "" : category)
                .remove(KEY_PAUSED)
                .apply();
    }

    public static void clear(Context context) {
        SharedPreferences p = prefs(context);
        if (!p.contains(KEY_START)) return;
        p.edit().remove(KEY_START).remove(KEY_NAME).remove(KEY_CAT).remove(KEY_PAUSED).apply();
    }

    public static long start(Context context) {
        return prefs(context).getLong(KEY_START, 0L);
    }

    public static long pausedAt(Context context) {
        return prefs(context).getLong(KEY_PAUSED, 0L);
    }

    public static String name(Context context) {
        return prefs(context).getString(KEY_NAME, "");
    }

    /** 是否存在未过期的待同步开始。 */
    public static boolean active(Context context) {
        long pending = start(context);
        return pending > 0 && System.currentTimeMillis() - pending <= TTL;
    }

    /**
     * 待同步期间的暂停 / 继续 / 停止要同步更新本地乐观状态，
     * 让下一次操作的 expectedPausedAt 快照与界面一致。
     */
    public static void recordOp(Context context, String op, long at) {
        if (!active(context)) return;
        if ("pause".equals(op)) {
            prefs(context).edit().putLong(KEY_PAUSED, at).apply();
        } else if ("resume".equals(op)) {
            prefs(context).edit().remove(KEY_PAUSED).apply();
        } else if ("stop".equals(op)) {
            clear(context);
        }
    }

    /** data.json 已有 running 时调用：结束待同步状态，并返回它是否正好等于本地待同步的开始。 */
    public static boolean reconcile(Context context, RiverState snapshot) {
        long pending = start(context);
        if (pending <= 0) return false;
        String pendingName = name(context);
        clear(context);
        if (snapshot == null || snapshot.start == 0) return false;
        String actual = snapshot.name == null ? "" : snapshot.name;
        return snapshot.start == pending && actual.equals(pendingName);
    }

    /** 合成有效状态：data.json 已有 running 时以它为准，否则叠加本地待同步开始。 */
    public static RiverState merge(Context context, RiverState snapshot) {
        RiverState base = snapshot == null ? RiverState.IDLE : snapshot;
        if (base.start > 0) return base;
        long pending = start(context);
        if (pending <= 0) return base;
        if (System.currentTimeMillis() - pending > TTL) {
            clear(context);
            return base;
        }
        return RiverState.pendingStart(name(context), pending, pausedAt(context),
                context.getColor(R.color.flow_accent), base);
    }
}
