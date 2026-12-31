package com.sensen.openflow.timeriver.ui;

import android.animation.ValueAnimator;
import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.RectF;
import android.view.View;

import com.sensen.openflow.timeriver.R;

/** 44×26dp 开关：开 = 主题强调色轨道 + on-accent 滑块；关 = fill 轨道 + surface 滑块。 */
public final class ToggleView extends View {

    public interface OnChangeListener {
        void onChanged(boolean checked);
    }

    private final Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final RectF rect = new RectF();
    private final float density;
    private final float trackW, trackH, thumbR, inset;

    private final int trackOn, trackOff, thumbOn, thumbOff, thumbStroke;

    private boolean checked;
    private float progress; // 0 = off, 1 = on
    private OnChangeListener listener;
    private ValueAnimator animator;

    public ToggleView(Context c) {
        super(c);
        density = c.getResources().getDisplayMetrics().density;
        trackW = dp(44);
        trackH = dp(26);
        thumbR = dp(10);
        inset = dp(3);
        trackOn = c.getColor(R.color.flow_accent);
        trackOff = c.getColor(R.color.flow_switch_track_off);
        thumbOn = c.getColor(R.color.flow_on_accent);
        thumbOff = c.getColor(R.color.flow_switch_thumb_off);
        thumbStroke = c.getColor(R.color.flow_switch_thumb_stroke);
        setClickable(true);
        setFocusable(true);
        setOnClickListener(new OnClickListener() {
            @Override public void onClick(View v) {
                boolean next = !checked;
                setCheckedAnimated(next);
                if (listener != null) listener.onChanged(next);
            }
        });
    }

    private float dp(float v) {
        return v * density;
    }

    public void setOnChangeListener(OnChangeListener l) {
        listener = l;
    }

    public boolean isChecked() {
        return checked;
    }

    /** 编程刷新状态（不触发回调、无动画）。 */
    public void setChecked(boolean value) {
        if (animator != null) {
            animator.cancel();
            animator = null;
        }
        checked = value;
        progress = value ? 1f : 0f;
        invalidate();
    }

    /** 用户点击触发的状态变化，带滑动过渡。 */
    private void setCheckedAnimated(boolean value) {
        checked = value;
        if (animator != null) animator.cancel();
        animator = ValueAnimator.ofFloat(progress, value ? 1f : 0f);
        animator.setDuration(160L);
        animator.addUpdateListener(new ValueAnimator.AnimatorUpdateListener() {
            @Override public void onAnimationUpdate(ValueAnimator animation) {
                progress = (Float) animation.getAnimatedValue();
                invalidate();
            }
        });
        animator.start();
    }

    @Override
    protected void onMeasure(int widthMeasureSpec, int heightMeasureSpec) {
        setMeasuredDimension(resolveSize(Math.round(trackW), widthMeasureSpec),
                resolveSize(Math.round(trackH), heightMeasureSpec));
    }

    @Override
    protected void onDraw(Canvas canvas) {
        super.onDraw(canvas);
        float w = getWidth(), h = getHeight();
        float top = (h - trackH) / 2f;
        float radius = trackH / 2f;
        int track = FlowUi.blend(trackOff, trackOn, progress);
        paint.setColor(track);
        rect.set(0, top, w, top + trackH);
        canvas.drawRoundRect(rect, radius, radius, paint);

        float cx = inset + thumbR + (w - inset * 2 - thumbR * 2) * progress;
        float cy = h / 2f;
        if (progress < 0.5f) {
            // 关闭态：滑块加一圈描边，浅色下也能和轨道分开
            paint.setStyle(Paint.Style.FILL);
            paint.setColor(thumbOff);
            canvas.drawCircle(cx, cy, thumbR, paint);
            paint.setStyle(Paint.Style.STROKE);
            paint.setStrokeWidth(dp(1));
            paint.setColor(thumbStroke);
            canvas.drawCircle(cx, cy, thumbR - dp(0.5f), paint);
            paint.setStyle(Paint.Style.FILL);
        } else {
            paint.setColor(thumbBlend(progress));
            canvas.drawCircle(cx, cy, thumbR, paint);
        }
    }

    private int thumbBlend(float p) {
        return FlowUi.blend(thumbOff, thumbOn, Math.max(0f, Math.min(1f, (p - 0.5f) * 2f)));
    }
}
