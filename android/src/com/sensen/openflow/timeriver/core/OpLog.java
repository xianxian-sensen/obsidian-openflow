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
 */
public final class OpLog {

    private static final String PREFS = "openflow_ops";
    private static final String KEY = "receipts";
    private static final int LIMIT = 50;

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

        Receipt(String file, String op, String name, long at, long elapsed, boolean synced, long syncedAt) {
            this.file = file;
            this.op = op;
            this.name = name;
            this.at = at;
            this.elapsed = elapsed;
            this.synced = synced;
            this.syncedAt = syncedAt;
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
            // 旧版本回执没有同步字段，按已写入处理，避免升级后全部误显示为待同步。
            boolean synced = item.optBoolean("synced", true);
            long syncedAt = item.optLong("syncedAt", 0L);
            out.add(new Receipt(file, op, item.optString("name", ""), item.optLong("at", 0L),
                    item.optLong("elapsed", 0L), synced, syncedAt));
        }
        return Collections.unmodifiableList(out);
    }

    /** 尚未确认被插件接收的回执，供界面轮询 spool 核对。 */
    public static synchronized List<Receipt> unsynced(Context context) {
        List<Receipt> out = new ArrayList<>();
        for (Receipt receipt : recent(context)) {
            if (!receipt.synced) out.add(receipt);
        }
        return out;
    }

    /** 标记某条回执已被插件接收（spool 中的批次文件已消失）。 */
    public static synchronized boolean markSynced(Context context, String file, long at) {
        if (file == null || file.isEmpty()) return false;
        Context app = context.getApplicationContext();
        SharedPreferences prefs = app.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        JSONArray array = read(prefs);
        boolean changed = false;
        try {
            for (int i = 0; i < array.length(); i++) {
                JSONObject item = array.optJSONObject(i);
                if (item == null || !file.equals(item.optString("file", ""))) continue;
                if (item.optBoolean("synced", true)) continue;
                item.put("synced", true);
                item.put("syncedAt", at);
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
