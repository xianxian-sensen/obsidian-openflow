package com.sensen.openflow.timeriver.ui;

import android.content.Context;
import android.graphics.drawable.GradientDrawable;
import android.text.TextUtils;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;

import com.sensen.openflow.timeriver.R;
import com.sensen.openflow.timeriver.core.OpLog;

import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.List;
import java.util.Locale;

/**
 * 「记录」页：本机 spool 写入回执。
 * 区分 待同步（批次仍在 spool）/ 已生效（插件回执 applied）/ 未生效（被跳过或被拒绝）。
 */
public final class HistoryScreen {

    private final Context c;
    private final ScreenHost host;
    private final ScrollView view;
    private final LinearLayout topRow;
    private final LinearLayout list;
    private final TextView clear;
    private final LinearLayout pendingPill;
    private final LinearLayout appliedPill;
    private final LinearLayout failedPill;
    private final TextView pendingText;
    private final TextView appliedText;
    private final TextView failedText;

    public HistoryScreen(Context context, ScreenHost host) {
        this.c = context;
        this.host = host;

        ScrollView scroll = new ScrollView(c);
        scroll.setFillViewport(true);
        scroll.setLayoutParams(new ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        scroll.setVerticalScrollBarEnabled(false);
        view = scroll;

        LinearLayout root = FlowUi.column(c);
        int gutter = FlowUi.dim(c, R.dimen.flow_gutter);
        root.setPadding(gutter, FlowUi.dp(c, 10), gutter, FlowUi.dp(c, 24));
        scroll.addView(root, new ScrollView.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));

        topRow = FlowUi.row(c);
        LinearLayout summary = FlowUi.row(c);
        summary.setGravity(Gravity.CENTER_VERTICAL);

        pendingPill = summaryPill(R.color.flow_warning_tint, R.color.flow_warning);
        pendingText = (TextView) pendingPill.getChildAt(1);
        summary.addView(pendingPill);

        appliedPill = summaryPill(R.color.flow_ok_tint, R.color.flow_ok);
        appliedText = (TextView) appliedPill.getChildAt(1);
        LinearLayout.LayoutParams apLp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        apLp.setMarginStart(FlowUi.dp(c, 5));
        summary.addView(appliedPill, apLp);

        failedPill = summaryPill(R.color.flow_danger_tint, R.color.flow_danger);
        failedText = (TextView) failedPill.getChildAt(1);
        LinearLayout.LayoutParams fpLp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        fpLp.setMarginStart(FlowUi.dp(c, 5));
        summary.addView(failedPill, fpLp);

        topRow.addView(summary, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
        clear = FlowUi.smallButton(c, c.getString(R.string.history_clear), false);
        clear.setOnClickListener(new View.OnClickListener() {
            @Override public void onClick(View v) {
                OpLog.clear(c);
                host.toast(c.getString(R.string.history_clear_done));
                update();
            }
        });
        topRow.addView(clear);
        root.addView(topRow);

        list = FlowUi.column(c);
        LinearLayout.LayoutParams listLp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        listLp.topMargin = FlowUi.dp(c, 8);
        root.addView(list, listLp);

        TextView note = FlowUi.baseTextCompat(c, c.getString(R.string.history_local_note), R.dimen.flow_font_micro, R.color.flow_faint, false);
        note.setGravity(Gravity.CENTER);
        note.setLineSpacing(0f, 1.4f);
        LinearLayout.LayoutParams noteLp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        noteLp.topMargin = FlowUi.dp(c, 14);
        root.addView(note, noteLp);

        update();
    }

    private LinearLayout summaryPill(int tintRes, int fgRes) {
        LinearLayout pill = new LinearLayout(c);
        pill.setOrientation(LinearLayout.HORIZONTAL);
        pill.setGravity(Gravity.CENTER_VERTICAL);
        pill.setBackground(FlowUi.pillDrawable(c.getColor(tintRes), 0, 0));
        pill.setPadding(FlowUi.dp(c, 7), FlowUi.dp(c, 4), FlowUi.dp(c, 7), FlowUi.dp(c, 4));
        pill.addView(dot(c, fgRes));
        TextView tv = FlowUi.baseTextCompat(c, "", R.dimen.flow_font_micro, fgRes, true);
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        lp.setMarginStart(FlowUi.dp(c, 5));
        pill.addView(tv, lp);
        return pill;
    }

    public View view() {
        return view;
    }

    public void update() {
        List<OpLog.Receipt> receipts = OpLog.recent(c);
        int pending = 0, applied = 0, failed = 0;
        for (OpLog.Receipt receipt : receipts) {
            if (OpLog.OUTCOME_PENDING.equals(receipt.outcome)) pending++;
            else if (OpLog.OUTCOME_APPLIED.equals(receipt.outcome)) applied++;
            else failed++;
        }
        pendingText.setText(c.getString(R.string.history_pending_count, pending));
        appliedText.setText(c.getString(R.string.history_applied_count, applied));
        failedText.setText(c.getString(R.string.history_failed_count, failed));
        pendingPill.setAlpha(pending == 0 ? 0.5f : 1f);
        appliedPill.setAlpha(applied == 0 ? 0.5f : 1f);
        failedPill.setVisibility(failed == 0 ? View.GONE : View.VISIBLE);
        topRow.setVisibility(receipts.isEmpty() ? View.GONE : View.VISIBLE);
        clear.setVisibility(receipts.isEmpty() ? View.GONE : View.VISIBLE);
        list.removeAllViews();

        if (receipts.isEmpty()) {
            list.addView(emptyState());
            return;
        }

        for (OpLog.Receipt receipt : receipts) {
            list.addView(item(receipt));
        }
    }

    private View emptyState() {
        LinearLayout box = FlowUi.column(c);
        box.setGravity(Gravity.CENTER_HORIZONTAL);
        box.setPadding(0, FlowUi.dp(c, 40), 0, FlowUi.dp(c, 20));

        FrameLayout circle = new FrameLayout(c);
        circle.setLayoutParams(new LinearLayout.LayoutParams(FlowUi.dp(c, 52), FlowUi.dp(c, 52)));
        GradientDrawable oval = new GradientDrawable();
        oval.setShape(GradientDrawable.OVAL);
        oval.setColor(c.getColor(R.color.flow_accent_tint));
        circle.setBackground(oval);
        ImageView icon = new ImageView(c);
        FrameLayout.LayoutParams ilp = new FrameLayout.LayoutParams(FlowUi.dp(c, 22), FlowUi.dp(c, 22), Gravity.CENTER);
        icon.setLayoutParams(ilp);
        icon.setImageResource(R.drawable.ic_history);
        icon.setImageTintList(android.content.res.ColorStateList.valueOf(c.getColor(R.color.flow_accent)));
        circle.addView(icon);
        box.addView(circle);

        TextView title = FlowUi.baseTextCompat(c, c.getString(R.string.history_empty_title), R.dimen.flow_font_title, R.color.flow_text, true);
        LinearLayout.LayoutParams titleLp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        titleLp.topMargin = FlowUi.dp(c, 12);
        box.addView(title, titleLp);

        TextView body = FlowUi.baseTextCompat(c, c.getString(R.string.history_empty_body), R.dimen.flow_font_small, R.color.flow_muted, false);
        body.setGravity(Gravity.CENTER);
        body.setLineSpacing(0f, 1.5f);
        LinearLayout.LayoutParams bodyLp = new LinearLayout.LayoutParams(FlowUi.dp(c, 244), ViewGroup.LayoutParams.WRAP_CONTENT);
        bodyLp.topMargin = FlowUi.dp(c, 6);
        box.addView(body, bodyLp);
        return box;
    }

    private View item(OpLog.Receipt r) {
        String outcome = r.outcome == null ? OpLog.OUTCOME_PENDING : r.outcome;
        boolean pending = OpLog.OUTCOME_PENDING.equals(outcome);
        boolean applied = OpLog.OUTCOME_APPLIED.equals(outcome);
        boolean rejected = OpLog.OUTCOME_REJECTED.equals(outcome);

        boolean stop = "stop".equals(r.op);
        int accent = c.getColor(stop ? R.color.flow_danger : R.color.flow_accent);
        int tint = c.getColor(stop ? R.color.flow_danger_tint : R.color.flow_accent_tint);

        LinearLayout card = FlowUi.column(c);
        card.setPadding(FlowUi.dp(c, 12), FlowUi.dp(c, 12), FlowUi.dp(c, 12), FlowUi.dp(c, 10));
        paintCard(card, outcome);
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        lp.bottomMargin = FlowUi.dp(c, 8);
        card.setLayoutParams(lp);

        LinearLayout top = FlowUi.row(c);

        FrameLayout iconBox = new FrameLayout(c);
        iconBox.setLayoutParams(new LinearLayout.LayoutParams(FlowUi.dp(c, 30), FlowUi.dp(c, 30)));
        GradientDrawable oval = new GradientDrawable();
        oval.setShape(GradientDrawable.OVAL);
        oval.setColor(tint);
        iconBox.setBackground(oval);
        ImageView icon = new ImageView(c);
        icon.setLayoutParams(new FrameLayout.LayoutParams(FlowUi.dp(c, 16), FlowUi.dp(c, 16), Gravity.CENTER));
        icon.setImageResource(opIcon(r.op));
        icon.setImageTintList(android.content.res.ColorStateList.valueOf(accent));
        iconBox.addView(icon);
        top.addView(iconBox);

        LinearLayout texts = FlowUi.column(c);
        LinearLayout.LayoutParams textLp = new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f);
        textLp.setMarginStart(FlowUi.dp(c, 8));
        top.addView(texts, textLp);

        String opLabel = opLabel(c, r.op);
        String name = TextUtils.isEmpty(r.name) ? c.getString(R.string.history_unnamed) : r.name;
        TextView title = FlowUi.baseTextCompat(c, opLabel + " · " + name, R.dimen.flow_font_body, R.color.flow_text, true);
        title.setSingleLine(true);
        title.setEllipsize(TextUtils.TruncateAt.END);
        texts.addView(title);

        String when = new SimpleDateFormat("M月d日 HH:mm", Locale.getDefault()).format(new Date(r.at));
        String sub = c.getString(R.string.history_elapsed, FlowUi.formatClock(r.elapsed)) + " · " + when;
        TextView subtitle = FlowUi.baseTextCompat(c, sub, R.dimen.flow_font_small, R.color.flow_muted, false);
        LinearLayout.LayoutParams subLp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        subLp.topMargin = FlowUi.dp(c, 3);
        texts.addView(subtitle, subLp);

        String detail;
        int detailColor;
        if (pending) {
            detail = c.getString(R.string.history_pending_detail);
            detailColor = R.color.flow_warning;
        } else if (applied) {
            if ("too_short".equals(r.reason)) {
                detail = c.getString(R.string.history_applied_too_short);
            } else if (r.syncedAt > 0) {
                detail = c.getString(R.string.history_applied_at, FlowUi.clockOfDay(r.syncedAt));
            } else {
                detail = c.getString(R.string.history_applied_detail);
            }
            detailColor = R.color.flow_muted;
        } else if (OpLog.OUTCOME_UNKNOWN.equals(outcome)) {
            detail = c.getString(R.string.history_unknown_detail);
            detailColor = R.color.flow_muted;
        } else {
            detail = c.getString(R.string.history_not_applied, reasonText(c, r.reason));
            detailColor = rejected ? R.color.flow_danger
                    : OpLog.OUTCOME_PARTIAL.equals(outcome) ? R.color.flow_warning : R.color.flow_muted;
        }
        TextView status = FlowUi.baseTextCompat(c, detail, R.dimen.flow_font_micro, detailColor, false);
        status.setLineSpacing(0f, 1.25f);
        LinearLayout.LayoutParams statusLp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        statusLp.topMargin = FlowUi.dp(c, 4);
        texts.addView(status, statusLp);

        LinearLayout pill = statusPill(outcome);
        LinearLayout.LayoutParams pillLp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        pillLp.setMarginStart(FlowUi.dp(c, 6));
        top.addView(pill, pillLp);
        card.addView(top);

        View hairline = new View(c);
        LinearLayout.LayoutParams hLp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, Math.max(1, FlowUi.dp(c, 0.5f)));
        hLp.topMargin = FlowUi.dp(c, 10);
        hLp.bottomMargin = FlowUi.dp(c, 6);
        hairline.setBackgroundColor(c.getColor(R.color.flow_hairline_soft));
        card.addView(hairline, hLp);

        TextView file = FlowUi.baseTextCompat(c, c.getString(R.string.history_batch) + " " + r.file, R.dimen.flow_font_micro, R.color.flow_faint, false);
        file.setTypeface(android.graphics.Typeface.create("monospace", android.graphics.Typeface.NORMAL));
        file.setSingleLine(true);
        file.setEllipsize(TextUtils.TruncateAt.MIDDLE);
        card.addView(file);

        return card;
    }

    private void paintCard(LinearLayout card, String outcome) {
        int surface = c.getColor(R.color.flow_surface);
        GradientDrawable bg = new GradientDrawable();
        bg.setShape(GradientDrawable.RECTANGLE);
        bg.setCornerRadius(FlowUi.dim(c, R.dimen.flow_radius_md));
        if (OpLog.OUTCOME_PENDING.equals(outcome)) {
            // 待同步：暖色底 + 边框，和已出结果的卡片一眼可分
            bg.setColor(FlowUi.blend(surface, c.getColor(R.color.flow_warning_tint), 0.72f));
            bg.setStroke(Math.max(1, FlowUi.dp(c, 1)),
                    FlowUi.blend(surface, c.getColor(R.color.flow_warning), 0.45f));
        } else if (OpLog.OUTCOME_REJECTED.equals(outcome)) {
            // 被拒绝：淡红底 + 红边
            bg.setColor(FlowUi.blend(surface, c.getColor(R.color.flow_danger_tint), 0.72f));
            bg.setStroke(Math.max(1, FlowUi.dp(c, 1)),
                    FlowUi.blend(surface, c.getColor(R.color.flow_danger), 0.45f));
        } else if (OpLog.OUTCOME_PARTIAL.equals(outcome)) {
            bg.setColor(FlowUi.blend(surface, c.getColor(R.color.flow_warning_tint), 0.45f));
            bg.setStroke(Math.max(1, FlowUi.dp(c, 1)),
                    FlowUi.blend(surface, c.getColor(R.color.flow_warning), 0.35f));
        } else {
            bg.setColor(surface);
            bg.setStroke(Math.max(1, FlowUi.dp(c, 1)), c.getColor(R.color.flow_border));
        }
        card.setBackground(bg);
    }

    private LinearLayout statusPill(String outcome) {
        int labelRes;
        int fgRes;
        int tintRes;
        if (OpLog.OUTCOME_PENDING.equals(outcome)) {
            labelRes = R.string.history_pending;
            fgRes = R.color.flow_warning;
            tintRes = R.color.flow_warning_tint;
        } else if (OpLog.OUTCOME_APPLIED.equals(outcome)) {
            labelRes = R.string.history_applied;
            fgRes = R.color.flow_ok;
            tintRes = R.color.flow_ok_tint;
        } else if (OpLog.OUTCOME_REJECTED.equals(outcome)) {
            labelRes = R.string.history_rejected;
            fgRes = R.color.flow_danger;
            tintRes = R.color.flow_danger_tint;
        } else if (OpLog.OUTCOME_PARTIAL.equals(outcome)) {
            labelRes = R.string.history_partial;
            fgRes = R.color.flow_warning;
            tintRes = R.color.flow_warning_tint;
        } else if (OpLog.OUTCOME_SKIPPED.equals(outcome)) {
            labelRes = R.string.history_skipped;
            fgRes = R.color.flow_muted;
            tintRes = R.color.flow_fill;
        } else {
            labelRes = R.string.history_removed;
            fgRes = R.color.flow_muted;
            tintRes = R.color.flow_fill;
        }
        LinearLayout pill = new LinearLayout(c);
        pill.setOrientation(LinearLayout.HORIZONTAL);
        pill.setGravity(Gravity.CENTER_VERTICAL);
        pill.setBackground(FlowUi.pillDrawable(c.getColor(tintRes), 0, 0));
        pill.setPadding(FlowUi.dp(c, 7), FlowUi.dp(c, 3), FlowUi.dp(c, 7), FlowUi.dp(c, 3));
        pill.addView(dot(c, fgRes));
        TextView tv = FlowUi.baseTextCompat(c, c.getString(labelRes),
                R.dimen.flow_font_micro, fgRes, true);
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        lp.setMarginStart(FlowUi.dp(c, 4));
        pill.addView(tv, lp);
        return pill;
    }

    private View dot(Context context, int colorRes) {
        View dot = new View(context);
        dot.setLayoutParams(new LinearLayout.LayoutParams(FlowUi.dp(context, 5), FlowUi.dp(context, 5)));
        GradientDrawable oval = new GradientDrawable();
        oval.setShape(GradientDrawable.OVAL);
        oval.setColor(context.getColor(colorRes));
        dot.setBackground(oval);
        return dot;
    }

    private int opIcon(String op) {
        if ("start".equals(op)) return R.drawable.ic_play;
        if ("resume".equals(op)) return R.drawable.ic_play;
        if ("stop".equals(op)) return R.drawable.ic_stop;
        return R.drawable.ic_pause;
    }

    /** 操作名称（供记录页与失败提示共用）。 */
    public static String opLabel(Context c, String op) {
        if ("start".equals(op)) return c.getString(R.string.op_start);
        if ("resume".equals(op)) return c.getString(R.string.op_resume);
        if ("stop".equals(op)) return c.getString(R.string.op_stop);
        return c.getString(R.string.op_pause);
    }

    /** 插件回执里的原因代码 → 面向用户的说明。 */
    public static String reasonText(Context c, String reason) {
        if ("busy".equals(reason)) return c.getString(R.string.reason_busy);
        if ("expired".equals(reason)) return c.getString(R.string.reason_expired);
        if ("clock_ahead".equals(reason)) return c.getString(R.string.reason_clock_ahead);
        if ("invalid_name".equals(reason)) return c.getString(R.string.reason_invalid_name);
        if ("invalid_start".equals(reason)) return c.getString(R.string.reason_invalid_start);
        if ("no_running".equals(reason)) return c.getString(R.string.reason_no_running);
        if ("stale_snapshot".equals(reason)) return c.getString(R.string.reason_stale_snapshot);
        if ("duplicate".equals(reason)) return c.getString(R.string.reason_duplicate);
        if ("too_short".equals(reason)) return c.getString(R.string.reason_too_short);
        if ("unknown_op".equals(reason)) return c.getString(R.string.reason_unknown_op);
        if ("invalid_time".equals(reason)) return c.getString(R.string.reason_invalid_time);
        return c.getString(R.string.reason_unknown);
    }
}
