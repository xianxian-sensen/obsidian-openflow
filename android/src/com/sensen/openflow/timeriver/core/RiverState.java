package com.sensen.openflow.timeriver.core;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;

/** A snapshot of OpenFlow's running segment, including its completed pause intervals. */
public final class RiverState {
    private static final int NEUTRAL = 0xff94a3b8;
    private static final long[] NO_PAUSES = new long[0];
    private static final long MAX_SAFE_INTEGER = 9007199254740991L;

    public static final RiverState IDLE = new RiverState("", 0, 0, NEUTRAL, NO_PAUSES, null,
            new ArrayList<String>(), "");

    public final String name;
    public final long start;
    public final long pausedAt;
    public final int color;
    /** data.river.categories：插件当前的分类列表，用于独立开始时选择分类。 */
    public final List<String> categories;
    /** data.river.selectedCategory：插件上次选中的分类。 */
    public final String selectedCategory;

    // Pairs [from, to] in epoch milliseconds, retained to support elapsed at any time.
    private final long[] pauses;
    final String vaultId;

    private RiverState(String name, long start, long pausedAt, int color, long[] pauses, String vaultId,
                       List<String> categories, String selectedCategory) {
        this.name = name;
        this.start = start;
        this.pausedAt = pausedAt;
        this.color = color;
        this.pauses = pauses;
        this.vaultId = vaultId;
        this.categories = categories == null ? new ArrayList<String>() : categories;
        this.selectedCategory = selectedCategory == null ? "" : selectedCategory;
    }

    /** 读取失败时 data.json 快照可能缺少 vault 标识，用当前授权的 vaultId 补齐后再校验写入。 */
    public RiverState withVaultId(String id) {
        if (id == null || id.equals(vaultId)) return this;
        return new RiverState(name, start, pausedAt, color, pauses, id, categories, selectedCategory);
    }

    /** 本地乐观状态：App 已把 start 写入 spool，等待插件同步到 data.json。 */
    public static RiverState pendingStart(String name, long start, int color, RiverState previous) {
        return pendingStart(name, start, 0, color, previous);
    }

    /** 同上，但带上待同步期间的本地暂停时刻，让界面与后续 spool 快照一致。 */
    public static RiverState pendingStart(String name, long start, long pausedAt, int color, RiverState previous) {
        return new RiverState(name == null ? "" : name, start, pausedAt, color, NO_PAUSES,
                previous == null ? null : previous.vaultId,
                previous == null ? new ArrayList<String>() : previous.categories,
                previous == null ? "" : previous.selectedCategory);
    }

    static RiverState fromRunning(JSONObject running, String vaultId, JSONArray categoryArray, String selectedCategory) {
        List<String> categories = new ArrayList<>();
        if (categoryArray != null) {
            for (int i = 0; i < categoryArray.length(); i++) {
                Object raw = categoryArray.opt(i);
                if (!(raw instanceof String)) continue;
                String value = ((String) raw).trim();
                if (!value.isEmpty() && !categories.contains(value)) categories.add(value);
            }
        }
        String selected = selectedCategory == null ? "" : selectedCategory.trim();
        if (running == null) return new RiverState("", 0, 0, NEUTRAL, NO_PAUSES, vaultId, categories, selected);
        long start = timestamp(running.opt("start"));
        if (start == 0) return new RiverState("", 0, 0, NEUTRAL, NO_PAUSES, vaultId, categories, selected);
        Object rawName = running.opt("name");
        String name = rawName instanceof String ? (String) rawName : "";
        long pausedAt = timestamp(running.opt("pausedAt"));
        JSONArray entries = running.optJSONArray("pauses");
        long[] pauses = entries == null ? NO_PAUSES : new long[entries.length() * 2];
        int used = 0;
        if (entries != null) {
            for (int i = 0; i < entries.length(); i++) {
                JSONArray entry = entries.optJSONArray(i);
                if (entry == null) continue;
                long from = timestamp(entry.opt(0));
                long to = timestamp(entry.opt(1));
                if (from == 0 || to <= from) continue;
                pauses[used++] = from;
                pauses[used++] = to;
            }
        }
        return new RiverState(name, start, pausedAt, parseColor(running.opt("color")),
                used == pauses.length ? pauses : Arrays.copyOf(pauses, used), vaultId, categories, selected);
    }

    static long timestamp(Object value) {
        // Do not coerce strings or fractions: expectedStart/expectedPausedAt are wire integers.
        if (!(value instanceof Number)) return 0;
        Number number = (Number) value;
        long integer = number.longValue();
        return integer > 0 && integer <= MAX_SAFE_INTEGER && number.doubleValue() == integer ? integer : 0;
    }

    private static int parseColor(Object value) {
        if (!(value instanceof String)) return NEUTRAL;
        String hex = (String) value;
        if (!hex.matches("#[0-9a-fA-F]{6}")) return NEUTRAL;
        return 0xff000000 | Integer.parseInt(hex.substring(1), 16);
    }

    /**
     * Active intervals clipped to [from, to), using the same pause clipping as elapsed().
     * Used by the in-app "today river" strip; returns [start, end] pairs in epoch milliseconds.
     */
    public long[][] activeIntervals(long from, long to) {
        if (start == 0 || to <= from) return new long[0][0];
        long end = pausedAt == 0 ? to : Math.min(to, pausedAt);
        long begin = Math.max(start, from);
        if (end <= begin) return new long[0][0];
        List<long[]> out = new ArrayList<>();
        long cursor = begin;
        for (int i = 0; i + 1 < pauses.length && cursor < end; i += 2) {
            long pauseFrom = Math.max(pauses[i], begin);
            long pauseTo = Math.min(pauses[i + 1], end);
            if (pauseTo <= cursor) continue;
            if (pauseFrom >= end) break;
            if (pauseFrom > cursor) out.add(new long[]{cursor, pauseFrom});
            cursor = Math.max(cursor, pauseTo);
        }
        if (cursor < end) out.add(new long[]{cursor, end});
        return out.toArray(new long[out.size()][]);
    }

    /** Elapsed active time, using the same interval clipping as OpenFlow's activeRunMs. */
    public long elapsed(long now) {
        if (start == 0) return 0;
        long end = pausedAt == 0 ? now : Math.min(now, pausedAt);
        if (end <= start) return 0;
        long remaining = end - start;
        for (int i = 0; i < pauses.length; i += 2) {
            long from = Math.max(start, pauses[i]);
            long to = Math.min(end, pauses[i + 1]);
            if (to > from) {
                remaining -= to - from;
                if (remaining <= 0) return 0;
            }
        }
        return remaining;
    }
}
