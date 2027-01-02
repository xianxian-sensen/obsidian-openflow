package com.sensen.openflow.timeriver.core;

import android.content.Context;
import android.content.SharedPreferences;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

/**
 * 本机 spool 写入回执：只记录本 App 写出的批次（文件名 / 操作 / 当时河流名与已流时长），
 * 不回读、不修改 spool 内容。最多保留 50 条，供「记录」页展示。
 *
 * <p>outcome 取值：pending 待同步、applied 已生效、partial 部分生效、skipped 插件按规则跳过、
 * rejected 被插件拒绝、unknown 批次已移除但未找到回执（旧版插件或回执已被清理）。</p>
 */
public final class OpLog {

    private static final String PREFS = "openflow_ops";
    private static final String KEY = "receipts";
    private static final int LIMIT = 50;

    public static final String OUTCOME_PENDING = "pending";
    public static final String OUTCOME_APPLIED = "applied";
    public static final String OUTCOME_PARTIAL = "partial";
    public static final String OUTCOME_SKIPPED = "skipped";
    public static final String OUTCOME_REJECTED = "rejected";
    public static final String OUTCOME_UNKNOWN = "unknown";

    private OpLog() { }

    public static final class Receipt {
        public final String file;
        public final String op;
        public final String name;
        public final long at;
        public final long elapsed;
        /** 插件是否已接收：批次文件已从 spool 移除。 */
        public final boolean synced;
        /** 发现批次已被移除的本机时刻（0 表示未知 / 旧版本遗留回执）。 */
        public final long syncedAt;
        /** 插件对这条批次的处理结果，见 OUTCOME_*。 */
        public final String outcome;
        /** 插件给出的跳过 / 拒绝原因代码，例如 busy / stale_snapshot / expired。 */
        public final String reason;

        Receipt(String file, String op, String name, long at, long elapsed, boolean synced,
                long syncedAt, String outcome, String reason) {
            this.file = file;
            this.op = op;
            this.name = name;
            this.at = at;
            this.elapsed = elapsed;
            this.synced = synced;
            this.syncedAt = syncedAt;
            this.outcome = outcome;
            this.reason = reason;
        }

        public boolean pending() {
            return OUTCOME_PENDING.equals(outcome);
        }
    }

    public static synchronized void add(Context context, String file, String op, RiverState state, long at) {
        if (file == null || op == null) return;
        Context app = context.getApplicationContext();
        SharedPreferences prefs = app.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        JSONArray array = read(prefs);
        try {
            JSONObject item = new JSONObject();
            item.put("file", file);
            item.put("op", op);
            item.put("name", state == null ? "" : state.name);
            item.put("at", at);
            item.put("elapsed", state == null ? 0L : state.elapsed(at));
            item.put("synced", false);
            item.put("syncedAt", 0L);
            item.put("outcome", OUTCOME_PENDING);
            item.put("reason", "");
            JSONArray next = new JSONArray();
            next.put(item);
            for (int i = 0; i < array.length() && next.length() < LIMIT; i++) {
                next.put(array.get(i));
            }
            prefs.edit().putString(KEY, next.toString()).apply();
        } catch (Exception ignored) {
            // 回执只用于展示，写失败不影响 spool 批次。
        }
    }

    public static synchronized List<Receipt> recent(Context context) {
        SharedPreferences prefs = context.getApplicationContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        JSONArray array = read(prefs);
        List<Receipt> out = new ArrayList<>();
        for (int i = 0; i < array.length(); i++) {
            JSONObject item = array.optJSONObject(i);
            if (item == null) continue;
            String file = item.optString("file", "");
            String op = item.optString("op", "");
            if (file.isEmpty() || op.isEmpty()) continue;
            // 旧版本回执没有同步字段，按已生效处理，避免升级后全部误显示为待同步。
            boolean synced = item.optBoolean("synced", true);
            String fallback = synced ? OUTCOME_APPLIED : OUTCOME_PENDING;
            String outcome = item.optString("outcome", fallback);
            if (outcome.isEmpty()) outcome = fallback;
            long syncedAt = item.optLong("syncedAt", 0L);
            out.add(new Receipt(file, op, item.optString("name", ""), item.optLong("at", 0L),
                    item.optLong("elapsed", 0L), synced, syncedAt, outcome,
                    item.optString("reason", "")));
        }
        return Collections.unmodifiableList(out);
    }

    /** 尚未拿到插件处理结果的回执，供界面轮询 spool 与 data.river.spoolAcks 核对。 */
    public static synchronized List<Receipt> unsynced(Context context) {
        List<Receipt> out = new ArrayList<>();
        for (Receipt receipt : recent(context)) {
            if (receipt.pending()) out.add(receipt);
        }
        return out;
    }

    /** 旧调用：批次已移除但无法确认结果时按已生效标记（保留兼容）。 */
    public static synchronized boolean markSynced(Context context, String file, long at) {
        return markOutcome(context, file, OUTCOME_APPLIED, "", at);
    }

    /**
     * 写入插件处理结果。只更新仍处于 pending 的回执，重复调用不会覆盖已确认的结果。
     * 返回 true 表示这条回执的状态发生了变化。
     */
    public static synchronized boolean markOutcome(Context context, String file, String outcome,
                                                   String reason, long at) {
        if (file == null || file.isEmpty() || outcome == null || outcome.isEmpty()) return false;
        Context app = context.getApplicationContext();
        SharedPreferences prefs = app.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        JSONArray array = read(prefs);
        boolean changed = false;
        try {
            for (int i = 0; i < array.length(); i++) {
                JSONObject item = array.optJSONObject(i);
                if (item == null || !file.equals(item.optString("file", ""))) continue;
                boolean synced = item.optBoolean("synced", true);
                String current = item.optString("outcome", synced ? OUTCOME_APPLIED : OUTCOME_PENDING);
                if (synced && !OUTCOME_PENDING.equals(current)) continue;
                item.put("synced", true);
                item.put("syncedAt", at);
                item.put("outcome", outcome);
                item.put("reason", reason == null ? "" : reason);
                changed = true;
            }
            if (changed) prefs.edit().putString(KEY, array.toString()).apply();
        } catch (Exception ignored) {
            return false;
        }
        return changed;
    }

    public static synchronized void clear(Context context) {
        context.getApplicationContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE)
                .edit().remove(KEY).apply();
    }

    private static JSONArray read(SharedPreferences prefs) {
        String raw = prefs.getString(KEY, null);
        if (raw == null) return new JSONArray();
        try {
            return new JSONArray(raw);
        } catch (Exception e) {
            return new JSONArray();
        }
    }
}
