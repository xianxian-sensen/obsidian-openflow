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

/** 「记录」页：本机 spool 写入回执（暂停 / 继续 / 停止）。 */
public final class HistoryScreen {

    private final Context c;
    private final ScreenHost host;
    private final ScrollView view;
    private final LinearLayout list;
    private final TextView count;
    private final TextView clear;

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

        LinearLayout top = FlowUi.row(c);
        count = FlowUi.baseTextCompat(c, "", R.dimen.flow_font_micro, R.color.flow_muted, false);
        top.addView(count, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
        clear = FlowUi.smallButton(c, c.getString(R.string.history_clear), false);
        clear.setOnClickListener(new View.OnClickListener() {
            @Override public void onClick(View v) {
                OpLog.clear(c);
                host.toast(c.getString(R.string.history_clear_done));
                update();
            }
        });
        top.addView(clear);
        root.addView(top);

        list = FlowUi.column(c);
        LinearLayout.LayoutParams listLp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        listLp.topMargin = FlowUi.dp(c, 8);
        root.addView(list, listLp);

        TextView note = FlowUi.baseTextCompat(c, c.getString(R.string.history_local_note), R.dimen.flow_font_micro, R.color.flow_faint, false);
        note.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams noteLp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        noteLp.topMargin = FlowUi.dp(c, 14);
        root.addView(note, noteLp);

        update();
    }

    public View view() {
        return view;
    }

    public void update() {
        List<OpLog.Receipt> receipts = OpLog.recent(c);
        count.setText(c.getString(R.string.history_count, receipts.size()));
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
        boolean stop = "stop".equals(r.op);
        int accent = c.getColor(stop ? R.color.flow_danger : R.color.flow_accent);
        int tint = c.getColor(stop ? R.color.flow_danger_tint : R.color.flow_accent_tint);

        LinearLayout card = FlowUi.card(c);
        card.setPadding(FlowUi.dp(c, 12), FlowUi.dp(c, 12), FlowUi.dp(c, 12), FlowUi.dp(c, 10));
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

        String opLabel = opLabel(r.op);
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

        TextView tag = FlowUi.tag(c, c.getString(R.string.history_tag_written), true);
        LinearLayout.LayoutParams tagLp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        tagLp.setMarginStart(FlowUi.dp(c, 6));
        top.addView(tag, tagLp);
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

    private int opIcon(String op) {
        if ("start".equals(op)) return R.drawable.ic_play;
        if ("resume".equals(op)) return R.drawable.ic_play;
        if ("stop".equals(op)) return R.drawable.ic_stop;
        return R.drawable.ic_pause;
    }

    private String opLabel(String op) {
        if ("start".equals(op)) return c.getString(R.string.op_start);
        if ("resume".equals(op)) return c.getString(R.string.op_resume);
        if ("stop".equals(op)) return c.getString(R.string.op_stop);
        return c.getString(R.string.op_pause);
    }
}
