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

    public static final RiverState IDLE = new RiverState("", 0, 0, NEUTRAL, NO_PAUSES, null);

    public final String name;
    public final long start;
    public final long pausedAt;
    public final int color;

    // Pairs [from, to] in epoch milliseconds, retained to support elapsed at any time.
    private final long[] pauses;
    final String vaultId;

    private RiverState(String name, long start, long pausedAt, int color, long[] pauses, String vaultId) {
        this.name = name;
        this.start = start;
        this.pausedAt = pausedAt;
        this.color = color;
        this.pauses = pauses;
        this.vaultId = vaultId;
    }

    static RiverState fromRunning(JSONObject running, String vaultId) {
        if (running == null) return IDLE;
        long start = timestamp(running.opt("start"));
        if (start == 0) return IDLE;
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
                used == pauses.length ? pauses : Arrays.copyOf(pauses, used), vaultId);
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
