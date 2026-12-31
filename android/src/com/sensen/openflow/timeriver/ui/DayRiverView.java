package com.sensen.openflow.timeriver.ui;

import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.RectF;
import android.graphics.Typeface;
import android.util.AttributeSet;
import android.view.View;

import com.sensen.openflow.timeriver.R;
import com.sensen.openflow.timeriver.core.RiverState;

/**
 * 今日河流：一条 0–24 点的轨道，叠加当天真实活跃区间（从 RiverState 的 start/pauses 裁剪）与当前时刻标记。
 * 数据只来自 data.json 快照，不做任何推测性填充。
 */
public final class DayRiverView extends View {

    private final Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Paint textPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final RectF rect = new RectF();

    private RiverState state = RiverState.IDLE;
    private long now = System.currentTimeMillis();

    private int accentColor;
    private int trackColor;
    private int textColor;
    private int mutedColor;
    private float density;
    private boolean empty;
    private String emptyHint;

    public DayRiverView(Context c) {
        this(c, null);
    }

    public DayRiverView(Context c, AttributeSet attrs) {
        super(c, attrs);
        density = c.getResources().getDisplayMetrics().density;
        accentColor = c.getColor(R.color.flow_accent);
        trackColor = c.getColor(R.color.flow_fill);
        textColor = c.getColor(R.color.flow_text);
        mutedColor = c.getColor(R.color.flow_muted);
        textPaint.setTextSize(c.getResources().getDimension(R.dimen.flow_font_tiny));
        textPaint.setTypeface(Typeface.create("sans-serif", Typeface.NORMAL));
        textPaint.setColor(mutedColor);
        emptyHint = c.getString(R.string.home_timeline_empty);
    }

    public void bind(RiverState state, long now) {
        this.state = state == null ? RiverState.IDLE : state;
        this.now = now;
        this.empty = this.state.start == 0;
        invalidate();
    }

    private float dp(float v) {
        return v * density;
    }

    @Override
    protected void onMeasure(int widthMeasureSpec, int heightMeasureSpec) {
        int width = MeasureSpec.getSize(widthMeasureSpec);
        int height = Math.round(dp(68));
        setMeasuredDimension(width, resolveSize(height, heightMeasureSpec));
    }

    @Override
    protected void onDraw(Canvas canvas) {
        super.onDraw(canvas);
        float w = getWidth();
        float h = getHeight();
        if (w <= 0) return;

        float padL = dp(2), padR = dp(2);
        float trackTop = dp(28);
        float trackH = dp(8);
        float radius = trackH / 2f;
        float left = padL, right = w - padR, usable = right - left;

        // 轨道
        paint.setColor(trackColor);
        rect.set(left, trackTop, right, trackTop + trackH);
        canvas.drawRoundRect(rect, radius, radius, paint);

        long dayStart = FlowUi.startOfToday();
        long dayEnd = dayStart + 24L * 60L * 60L * 1000L;
        float span = (float) (dayEnd - dayStart);

        long clampedNow = Math.max(dayStart, Math.min(now, dayEnd));
        float nowX = left + (clampedNow - dayStart) / span * usable;

        // 当天真实活跃区间
        if (!empty) {
            int session = state.color == 0 ? accentColor : state.color;
            if (state.pausedAt > 0) session = FlowUi.withAlpha(session, 0.55f);
            paint.setColor(session);
            long[][] segments = state.activeIntervals(dayStart, Math.min(now, dayEnd));
            for (long[] seg : segments) {
                float x1 = left + (seg[0] - dayStart) / span * usable;
                float x2 = left + (seg[1] - dayStart) / span * usable;
                if (x2 - x1 < dp(5)) x2 = Math.min(right, x1 + dp(5));
                rect.set(x1, trackTop, x2, trackTop + trackH);
                canvas.drawRoundRect(rect, radius, radius, paint);
            }
        }

        // 当前时刻标记
        paint.setColor(textColor);
        rect.set(nowX - dp(1), dp(7), nowX + dp(1), trackTop + trackH + dp(8));
        canvas.drawRoundRect(rect, dp(1), dp(1), paint);
        paint.setColor(FlowUi.color(getContext(), R.color.flow_surface));
        canvas.drawCircle(nowX, dp(10), dp(3.5f), paint);
        paint.setColor(textColor);
        canvas.drawCircle(nowX, dp(10), dp(2.2f), paint);

        // 刻度：0 / 6 / 12 / 18 / 24
        textPaint.setColor(mutedColor);
        float baseline = h - dp(4);
        String[] labels = {"0", "6", "12", "18", "24"};
        float[] fractions = {0f, 0.25f, 0.5f, 0.75f, 1f};
        for (int i = 0; i < labels.length; i++) {
            float x = left + usable * fractions[i];
            if (i == 0) textPaint.setTextAlign(Paint.Align.LEFT);
            else if (i == labels.length - 1) textPaint.setTextAlign(Paint.Align.RIGHT);
            else textPaint.setTextAlign(Paint.Align.CENTER);
            canvas.drawText(labels[i], x, baseline, textPaint);
        }

        // 空状态提示（在轨道上方左对齐）
        if (empty) {
            textPaint.setTextAlign(Paint.Align.LEFT);
            textPaint.setColor(FlowUi.color(getContext(), R.color.flow_faint));
            canvas.drawText(emptyHint, left, dp(17), textPaint);
        }
    }
}
