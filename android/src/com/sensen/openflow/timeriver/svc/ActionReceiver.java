package com.sensen.openflow.timeriver.svc;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

import com.sensen.openflow.timeriver.core.OpLog;
import com.sensen.openflow.timeriver.core.PendingState;
import com.sensen.openflow.timeriver.core.RiverState;
import com.sensen.openflow.timeriver.core.RiverStore;

/** 通知栏暂停 / 继续 / 停止按钮：校验当前快照后只写一个 spool 批次。 */
public final class ActionReceiver extends BroadcastReceiver {

    public static final String ACTION_OP = "com.sensen.openflow.timeriver.action.OP";
    public static final String EXTRA_OP = "op";

    @Override
    public void onReceive(final Context context, Intent intent) {
        if (intent == null || !ACTION_OP.equals(intent.getAction())) return;
        final String op = intent.getStringExtra(EXTRA_OP);
        if (!"pause".equals(op) && !"resume".equals(op) && !"stop".equals(op)) return;
        final PendingResult result = goAsync();
        final Context app = context.getApplicationContext();
        new Thread(new Runnable() {
            @Override public void run() {
                try {
                    RiverStore store = new RiverStore(app);
                    if (!store.hasSpool()) return;
                    RiverState snapshot = store.read();
                    if (snapshot.start > 0) PendingState.reconcile(app, snapshot);
                    // 待同步开始也要能通过通知栏操作
                    RiverState state = PendingState.merge(app, snapshot);
                    if (state.start == 0) return;
                    boolean paused = state.pausedAt > 0;
                    if (("pause".equals(op) && paused) || ("resume".equals(op) && !paused)) return;
                    long now = System.currentTimeMillis();
                    String file = store.enqueue(op, now, state);
                    OpLog.add(app, file, op, state, now);
                    if (PendingState.active(app) && PendingState.start(app) == state.start) {
                        PendingState.recordOp(app, op, now);
                    }
                } catch (Exception ignored) {
                    // 过期快照会被 RiverStore 拒绝，这里不重试、不写第二条。
                } finally {
                    result.finish();
                }
            }
        }, "timeriver-action").start();
    }
}
