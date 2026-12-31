package com.sensen.openflow.timeriver.ui;

import android.content.Context;
import android.content.res.Resources;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.widget.ImageButton;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.TextView;

import com.sensen.openflow.timeriver.R;

import java.text.SimpleDateFormat;
import java.util.Calendar;
import java.util.Date;
import java.util.Locale;

/**
 * Flow UI 工具：所有颜色 / 尺寸 / 圆角都取自 @color/flow_*、@dimen/flow_* 令牌，
 * 明暗切换由资源限定符（values-night）自动完成，这里不写死任何主题色。
 */
public final class FlowUi {

    private FlowUi() { }

    // ---------- 度量 ----------
    public static int dp(Context c, float value) {
        return Math.round(value * c.getResources().getDisplayMetrics().density);
    }

    public static int dim(Context c, int dimenRes) {
        return c.getResources().getDimensionPixelSize(dimenRes);
    }

    public static int color(Context c, int colorRes) {
        return c.getColor(colorRes);
    }

    public static int blend(int from, int to, float ratio) {
        float r = Math.max(0f, Math.min(1f, ratio));
        int a = (int) (Color.alpha(from) + (Color.alpha(to) - Color.alpha(from)) * r);
        int red = (int) (Color.red(from) + (Color.red(to) - Color.red(from)) * r);
        int green = (int) (Color.green(from) + (Color.green(to) - Color.green(from)) * r);
        int blue = (int) (Color.blue(from) + (Color.blue(to) - Color.blue(from)) * r);
        return Color.argb(a, red, green, blue);
    }

    public static int withAlpha(int color, float alpha) {
        return (color & 0x00FFFFFF) | (Math.round(255 * Math.max(0f, Math.min(1f, alpha))) << 24);
    }

    // ---------- 文本 ----------
    private static TextView baseText(Context c, CharSequence text, int dimenRes, int colorRes, boolean medium) {
        TextView tv = new TextView(c);
        tv.setText(text);
        tv.setTextSize(TypedValue.COMPLEX_UNIT_PX, c.getResources().getDimension(dimenRes));
        tv.setTextColor(color(c, colorRes));
        tv.setTypeface(Typeface.create(medium ? "sans-serif-medium" : "sans-serif", Typeface.NORMAL));
        tv.setIncludeFontPadding(false);
        return tv;
    }

    /** 供自定义组件复用：按 dimen/color 令牌创建文本。 */
    public static TextView baseTextCompat(Context c, CharSequence text, int dimenRes, int colorRes, boolean medium) {
        return baseText(c, text, dimenRes, colorRes, medium);
    }

    public static TextView title(Context c, CharSequence text) {
        return baseText(c, text, R.dimen.flow_font_title, R.color.flow_text, true);
    }

    public static TextView header(Context c, CharSequence text) {
        TextView tv = baseText(c, text, R.dimen.flow_font_header, R.color.flow_text, true);
        tv.setLetterSpacing(-0.01f);
        return tv;
    }

    public static TextView body(Context c, CharSequence text) {
        TextView tv = baseText(c, text, R.dimen.flow_font_body, R.color.flow_text, false);
        tv.setLineSpacing(0f, 1.4f);
        return tv;
    }

    public static TextView small(Context c, CharSequence text) {
        TextView tv = baseText(c, text, R.dimen.flow_font_small, R.color.flow_muted, false);
        tv.setLineSpacing(0f, 1.35f);
        return tv;
    }

    public static TextView micro(Context c, CharSequence text) {
        return baseText(c, text, R.dimen.flow_font_micro, R.color.flow_muted, false);
    }

    public static TextView section(Context c, CharSequence text) {
        return baseText(c, text, R.dimen.flow_font_small, R.color.flow_muted, true);
    }

    public static TextView display(Context c, CharSequence text, int dimenRes, boolean medium) {
        TextView tv = baseText(c, text, dimenRes, R.color.flow_text, medium);
        tv.setFontFeatureSettings("tnum");
        tv.setLetterSpacing(-0.01f);
        return tv;
    }

    public static void setTypeface(TextView tv, boolean medium) {
        tv.setTypeface(Typeface.create(medium ? "sans-serif-medium" : "sans-serif", Typeface.NORMAL));
    }

    // ---------- 布局 ----------
    public static LinearLayout column(Context c) {
        LinearLayout l = new LinearLayout(c);
        l.setOrientation(LinearLayout.VERTICAL);
        return l;
    }

    public static LinearLayout row(Context c) {
        LinearLayout l = new LinearLayout(c);
        l.setOrientation(LinearLayout.HORIZONTAL);
        l.setGravity(Gravity.CENTER_VERTICAL);
        return l;
    }

    public static LinearLayout card(Context c) {
        LinearLayout l = column(c);
        l.setBackgroundResource(R.drawable.bg_card);
        int p = dim(c, R.dimen.flow_card_pad);
        l.setPadding(p, p, p, p);
        return l;
    }

    public static View spacer(Context c, int widthDp, int heightDp) {
        View v = new View(c);
        v.setLayoutParams(new LinearLayout.LayoutParams(
                widthDp > 0 ? dp(c, widthDp) : 0,
                heightDp > 0 ? dp(c, heightDp) : 0));
        return v;
    }

    public static View flexible(Context c) {
        View v = new View(c);
        v.setLayoutParams(new LinearLayout.LayoutParams(0, 1, 1f));
        return v;
    }

    public static LinearLayout.LayoutParams weightLp(int width, int height, float weight) {
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(width, height, weight);
        return lp;
    }

    public static LinearLayout.LayoutParams wrapLp() {
        return new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
    }

    public static LinearLayout.LayoutParams matchWidthLp(int height) {
        return new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, height);
    }

    public static void margins(View v, int leftDp, int topDp, int rightDp, int bottomDp) {
        ViewGroup.LayoutParams raw = v.getLayoutParams();
        ViewGroup.MarginLayoutParams lp;
        if (raw instanceof ViewGroup.MarginLayoutParams) {
            lp = (ViewGroup.MarginLayoutParams) raw;
        } else {
            lp = new LinearLayout.LayoutParams(
                    raw != null ? raw.width : ViewGroup.LayoutParams.WRAP_CONTENT,
                    raw != null ? raw.height : ViewGroup.LayoutParams.WRAP_CONTENT);
        }
        Context c = v.getContext();
        lp.setMargins(dp(c, leftDp), dp(c, topDp), dp(c, rightDp), dp(c, bottomDp));
        v.setLayoutParams(lp);
    }

    public static void marginsPx(View v, int left, int top, int right, int bottom) {
        ViewGroup.LayoutParams raw = v.getLayoutParams();
        ViewGroup.MarginLayoutParams lp = raw instanceof ViewGroup.MarginLayoutParams
                ? (ViewGroup.MarginLayoutParams) raw : new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        lp.setMargins(left, top, right, bottom);
        v.setLayoutParams(lp);
    }

    public static View hairline(Context c) {
        View v = new View(c);
        v.setLayoutParams(new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, Math.max(1, dp(c, 0.5f))));
        v.setBackgroundColor(color(c, R.color.flow_hairline));
        return v;
    }

    // ---------- 图标 ----------
    public static ImageView icon(Context c, int drawableRes, int sizeDimenRes, int tintColorRes) {
        ImageView iv = new ImageView(c);
        iv.setImageResource(drawableRes);
        iv.setScaleType(ImageView.ScaleType.CENTER_INSIDE);
        int size = dim(c, sizeDimenRes);
        iv.setLayoutParams(new LinearLayout.LayoutParams(size, size));
        iv.setImageTintList(android.content.res.ColorStateList.valueOf(color(c, tintColorRes)));
        return iv;
    }

    public static ImageButton iconButton(Context c, int drawableRes, int sizeDp, int bgRes, int tintColorRes) {
        ImageButton b = new ImageButton(c);
        int size = dp(c, sizeDp);
        b.setLayoutParams(new LinearLayout.LayoutParams(size, size));
        b.setPadding(dp(c, sizeDp * 0.24f), dp(c, sizeDp * 0.24f), dp(c, sizeDp * 0.24f), dp(c, sizeDp * 0.24f));
        b.setScaleType(ImageView.ScaleType.CENTER_INSIDE);
        b.setBackgroundResource(bgRes);
        b.setImageResource(drawableRes);
        b.setImageTintList(android.content.res.ColorStateList.valueOf(color(c, tintColorRes)));
        return b;
    }

    public static View dot(Context c, int sizeDp, int colorRes) {
        View v = new View(c);
        int size = dp(c, sizeDp);
        v.setLayoutParams(new LinearLayout.LayoutParams(size, size));
        GradientDrawable g = new GradientDrawable();
        g.setShape(GradientDrawable.OVAL);
        g.setColor(color(c, colorRes));
        v.setBackground(g);
        return v;
    }

    // ---------- 标签 / 芯片 / 按钮 ----------
    public static TextView tag(Context c, CharSequence text, boolean accent) {
        TextView tv = baseText(c, text, R.dimen.flow_font_micro, accent ? R.color.flow_accent : R.color.flow_muted, true);
        tv.setBackgroundResource(accent ? R.drawable.bg_tag_accent : R.drawable.bg_tag);
        int px = dp(c, 6), py = dp(c, 3);
        tv.setPadding(px, py, px, py);
        tv.setSingleLine(true);
        return tv;
    }

    public static void bindTag(TextView tv, CharSequence text, boolean accent) {
        Context c = tv.getContext();
        tv.setText(text);
        tv.setTextColor(color(c, accent ? R.color.flow_accent : R.color.flow_muted));
        tv.setBackgroundResource(accent ? R.drawable.bg_tag_accent : R.drawable.bg_tag);
    }

    public static TextView chip(Context c, CharSequence text, boolean active) {
        TextView tv = baseText(c, text, R.dimen.flow_font_small, active ? R.color.flow_accent : R.color.flow_text, true);
        tv.setGravity(Gravity.CENTER);
        tv.setSingleLine(true);
        tv.setPadding(dp(c, 10), 0, dp(c, 10), 0);
        tv.setLayoutParams(new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, dim(c, R.dimen.flow_chip_h)));
        tv.setBackgroundResource(active ? R.drawable.ripple_chip_active : R.drawable.ripple_chip);
        tv.setClickable(true);
        tv.setFocusable(true);
        return tv;
    }

    public static void bindChip(TextView tv, boolean active) {
        Context c = tv.getContext();
        tv.setTextColor(color(c, active ? R.color.flow_accent : R.color.flow_text));
        tv.setBackgroundResource(active ? R.drawable.ripple_chip_active : R.drawable.ripple_chip);
    }

    public static TextView button(Context c, CharSequence text, boolean primary) {
        TextView tv = baseText(c, text, R.dimen.flow_font_body, primary ? R.color.flow_on_primary : R.color.flow_text, true);
        tv.setGravity(Gravity.CENTER);
        tv.setSingleLine(true);
        tv.setLayoutParams(new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dim(c, R.dimen.flow_btn_h)));
        tv.setBackgroundResource(primary ? R.drawable.ripple_btn_primary : R.drawable.ripple_btn_secondary);
        tv.setClickable(true);
        tv.setFocusable(true);
        return tv;
    }

    public static TextView smallButton(Context c, CharSequence text, boolean accent) {
        TextView tv = baseText(c, text, R.dimen.flow_font_body, accent ? R.color.flow_accent : R.color.flow_text, true);
        tv.setGravity(Gravity.CENTER);
        tv.setSingleLine(true);
        tv.setPadding(dp(c, 12), 0, dp(c, 12), 0);
        tv.setLayoutParams(new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, dim(c, R.dimen.flow_btn_h_sm)));
        tv.setBackgroundResource(accent ? R.drawable.ripple_chip_accent : R.drawable.ripple_chip);
        tv.setClickable(true);
        tv.setFocusable(true);
        return tv;
    }

    public static void selectable(View v) {
        TypedValue out = new TypedValue();
        boolean found = v.getContext().getTheme().resolveAttribute(android.R.attr.selectableItemBackground, out, true);
        if (found && out.resourceId != 0) v.setBackgroundResource(out.resourceId);
    }

    public static void background(View v, int colorInt, float radiusDp) {
        GradientDrawable g = new GradientDrawable();
        g.setShape(GradientDrawable.RECTANGLE);
        g.setColor(colorInt);
        g.setCornerRadius(dp(v.getContext(), radiusDp));
        v.setBackground(g);
    }

    public static GradientDrawable pillDrawable(int fill, int strokeWidthPx, int strokeColor) {
        GradientDrawable g = new GradientDrawable();
        g.setShape(GradientDrawable.RECTANGLE);
        g.setColor(fill);
        g.setCornerRadius(9999f);
        if (strokeWidthPx > 0) g.setStroke(strokeWidthPx, strokeColor);
        return g;
    }

    // ---------- 格式化 ----------
    /** 与插件一致：不足 1 小时显示 MM:SS，否则 H:MM:SS。 */
    public static String formatClock(long ms) {
        long sec = Math.max(0L, ms / 1000L);
        long h = sec / 3600L, m = (sec % 3600L) / 60L, s = sec % 60L;
        return h > 0 ? String.format(Locale.ROOT, "%d:%02d:%02d", h, m, s)
                : String.format(Locale.ROOT, "%02d:%02d", m, s);
    }

    public static String clockOfDay(long epochMs) {
        return new SimpleDateFormat("HH:mm", Locale.getDefault()).format(new Date(epochMs));
    }

    public static String dateLine() {
        Calendar cal = Calendar.getInstance();
        String[] weekdays = {"周日", "周一", "周二", "周三", "周四", "周五", "周六"};
        String weekday = weekdays[Math.max(0, Math.min(6, cal.get(Calendar.DAY_OF_WEEK) - 1))];
        return (cal.get(Calendar.MONTH) + 1) + "月" + cal.get(Calendar.DAY_OF_MONTH) + "日 · " + weekday;
    }

    public static long startOfToday() {
        Calendar cal = Calendar.getInstance();
        cal.set(Calendar.HOUR_OF_DAY, 0);
        cal.set(Calendar.MINUTE, 0);
        cal.set(Calendar.SECOND, 0);
        cal.set(Calendar.MILLISECOND, 0);
        return cal.getTimeInMillis();
    }

    public static String batchShort(String file) {
        if (file == null) return "";
        int dash = file.indexOf('-');
        return dash > 0 ? file.substring(0, dash) : file;
    }
}
