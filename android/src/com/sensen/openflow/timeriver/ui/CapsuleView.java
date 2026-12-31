package com.sensen.openflow.timeriver.ui;

import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.drawable.GradientDrawable;
import android.text.TextUtils;
import android.view.Gravity;
import android.view.MotionEvent;
import android.view.View;
import android.view.ViewConfiguration;
import android.widget.ImageButton;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.TextView;

import com.sensen.openflow.timeriver.R;

/**
 * 河流胶囊：对齐插件 .openflow-river-capsule 的外观（药丸、主题色描边与 14% 混色底、左侧圆点 + 光晕、
 * 等宽数字）。收起时只显示「名称 + 计时」，点击展开后出现暂停 / 继续 与停止按钮。
 * 按住拖动时由父层通过 Listener 更新悬浮窗位置；未移动的轻点仍然是点击展开。
 */
public final class CapsuleView extends LinearLayout {

    public interface Listener {
        void onPauseResume();
        void onStop();
        void onExpandedChanged(boolean expanded);
        void onDragStart();
        void onDrag(float dx, float dy);
        void onDragEnd();
    }

    private final int surface;
    private final int border;
    private final int accent;
    private final int danger;

    private final DotView dot;
    private final TextView nameView;
    private final TextView timeView;
    private final View flexible;
    private final ImageButton pauseBtn;
    private final ImageButton stopBtn;

    private Listener listener;
    private boolean interactive = true;
    private boolean draggable = true;
    private boolean expanded = false;
    private boolean active = true;
    private boolean paused = false;
    private boolean dragging = false;
    private int sessionColor;

    private final int touchSlop;
    private float downRawX;
    private float downRawY;

    public CapsuleView(Context c) {
        super(c);
        surface = c.getColor(R.color.flow_surface);
        border = c.getColor(R.color.flow_border);
        accent = c.getColor(R.color.flow_accent);
        danger = c.getColor(R.color.flow_danger);
        sessionColor = accent;
        touchSlop = ViewConfiguration.get(c).getScaledTouchSlop();

        setOrientation(HORIZONTAL);
        setGravity(Gravity.CENTER_VERTICAL);
        setClickable(true);
        setFocusable(true);
        setMinimumHeight(FlowUi.dp(c, 36));
        setElevation(FlowUi.dp(c, 6));
        setPadding(FlowUi.dp(c, 12), 0, FlowUi.dp(c, 15), 0);

        dot = new DotView(c);
        addView(dot, new LayoutParams(FlowUi.dp(c, 16), FlowUi.dp(c, 16)));

        nameView = FlowUi.baseTextCompat(c, "", R.dimen.flow_font_small, R.color.flow_text, true);
        nameView.setSingleLine(true);
        nameView.setEllipsize(TextUtils.TruncateAt.END);
        nameView.setMaxWidth(FlowUi.dp(c, 116));
        LayoutParams nameLp = new LayoutParams(LayoutParams.WRAP_CONTENT, LayoutParams.WRAP_CONTENT);
        nameLp.setMarginStart(FlowUi.dp(c, 3));
        addView(nameView, nameLp);

        timeView = FlowUi.baseTextCompat(c, "", R.dimen.flow_font_body, R.color.flow_text, true);
        timeView.setSingleLine(true);
        timeView.setFontFeatureSettings("tnum");
        LayoutParams timeLp = new LayoutParams(LayoutParams.WRAP_CONTENT, LayoutParams.WRAP_CONTENT);
        timeLp.setMarginStart(FlowUi.dp(c, 6));
        addView(timeView, timeLp);

        flexible = new View(c);
        addView(flexible, new LayoutParams(0, 1, 1f));
        flexible.setVisibility(GONE);

        pauseBtn = makeActionButton(c, R.drawable.ic_pause, accent);
        pauseBtn.setContentDescription(c.getString(R.string.action_pause));
        addView(pauseBtn);

        stopBtn = makeActionButton(c, R.drawable.ic_stop, danger);
        LayoutParams stopLp = new LayoutParams(FlowUi.dp(c, 28), FlowUi.dp(c, 28));
        stopLp.setMarginStart(FlowUi.dp(c, 5));
        stopBtn.setLayoutParams(stopLp);
        stopBtn.setContentDescription(c.getString(R.string.action_stop));
        addView(stopBtn);

        pauseBtn.setOnClickListener(new OnClickListener() {
            @Override public void onClick(View v) {
                if (listener != null) listener.onPauseResume();
            }
        });
        stopBtn.setOnClickListener(new OnClickListener() {
            @Override public void onClick(View v) {
                if (listener != null) listener.onStop();
            }
        });
        setOnClickListener(new OnClickListener() {
            @Override public void onClick(View v) {
                if (!interactive) return;
                setExpanded(!expanded, true);
            }
        });

        paintBackground();
        setExpanded(false, false);
    }

    private ImageButton makeActionButton(Context c, int iconRes, int tint) {
        ImageButton b = new ImageButton(c);
        b.setLayoutParams(new LayoutParams(FlowUi.dp(c, 28), FlowUi.dp(c, 28)));
        b.setPadding(FlowUi.dp(c, 6), FlowUi.dp(c, 6), FlowUi.dp(c, 6), FlowUi.dp(c, 6));
        b.setScaleType(ImageView.ScaleType.CENTER_INSIDE);
        b.setBackgroundResource(R.drawable.ripple_circle);
        b.setImageResource(iconRes);
        b.setImageTintList(android.content.res.ColorStateList.valueOf(tint));
        return b;
    }

    public void setListener(Listener listener) {
        this.listener = listener;
    }

    public void setInteractive(boolean interactive) {
        this.interactive = interactive;
        setClickable(interactive);
    }

    /** 首页里的预览不需要拖动，只响应点击展开。 */
    public void setDraggable(boolean draggable) {
        this.draggable = draggable;
    }

    public boolean isExpanded() {
        return expanded;
    }

    public void setExpanded(boolean expanded, boolean notify) {
        this.expanded = expanded;
        pauseBtn.setVisibility(expanded ? VISIBLE : GONE);
        stopBtn.setVisibility(expanded ? VISIBLE : GONE);
        flexible.setVisibility(expanded ? VISIBLE : GONE);
        setPadding(FlowUi.dp(getContext(), 12), 0, FlowUi.dp(getContext(), expanded ? 6 : 15), 0);
        if (notify && listener != null) listener.onExpandedChanged(expanded);
        requestLayout();
    }

    /**
     * @param name 河流名（可为空）
     * @param time 已流时长文本，例如 12:34
     * @param paused 是否暂停
     * @param sessionColor 河流颜色（0 表示用主题色）
     * @param active 是否有进行中的段；false 时显示中性外观
     */
    public void bind(String name, String time, boolean paused, int sessionColor, boolean active) {
        this.paused = paused;
        this.active = active;
        this.sessionColor = sessionColor == 0 ? accent : (sessionColor | 0xFF000000);
        boolean hasName = !TextUtils.isEmpty(name);
        nameView.setVisibility(hasName ? VISIBLE : GONE);
        nameView.setText(hasName ? name : "");
        timeView.setText(time);
        pauseBtn.setImageResource(paused ? R.drawable.ic_play : R.drawable.ic_pause);
        pauseBtn.setImageTintList(android.content.res.ColorStateList.valueOf(this.sessionColor));
        stopBtn.setImageTintList(android.content.res.ColorStateList.valueOf(danger));
        dot.bind(paused, this.sessionColor);
        paintBackground();
    }

    private void paintBackground() {
        if (dragging) {
            setScaleX(1.03f);
            setScaleY(1.03f);
            setElevation(FlowUi.dp(getContext(), 12));
        } else {
            setScaleX(1f);
            setScaleY(1f);
            setElevation(FlowUi.dp(getContext(), 6));
        }
        int fill;
        int stroke;
        if (!active) {
            fill = surface;
            stroke = border;
        } else {
            fill = FlowUi.blend(surface, sessionColor, 0.14f);
            stroke = FlowUi.blend(border, sessionColor, 0.34f);
        }
        GradientDrawable g = FlowUi.pillDrawable(fill, FlowUi.dp(getContext(), 1), stroke);
        setBackground(g);
    }

    // ---------- 拖动 ----------

    private void startDrag() {
        dragging = true;
        paintBackground();
        if (listener != null) listener.onDragStart();
    }

    /** 手指落在子按钮上时，靠拦截把后续滑动交给拖动；落在空白处时由 onTouchEvent 处理。 */
    @Override
    public boolean onInterceptTouchEvent(MotionEvent ev) {
        if (!interactive || !draggable) return super.onInterceptTouchEvent(ev);
        switch (ev.getActionMasked()) {
            case MotionEvent.ACTION_DOWN:
                dragging = false;
                downRawX = ev.getRawX();
                downRawY = ev.getRawY();
                return false;
            case MotionEvent.ACTION_MOVE:
                if (!dragging && (Math.abs(ev.getRawX() - downRawX) > touchSlop
                        || Math.abs(ev.getRawY() - downRawY) > touchSlop)) {
                    startDrag();
                }
                return dragging;
            default:
                return false;
        }
    }

    @Override
    public boolean onTouchEvent(MotionEvent ev) {
        int action = ev.getActionMasked();
        if (action == MotionEvent.ACTION_DOWN) {
            if (interactive && draggable) {
                dragging = false;
                downRawX = ev.getRawX();
                downRawY = ev.getRawY();
            }
            return super.onTouchEvent(ev);
        }
        if (action == MotionEvent.ACTION_MOVE) {
            if (!dragging && interactive && draggable
                    && (Math.abs(ev.getRawX() - downRawX) > touchSlop
                    || Math.abs(ev.getRawY() - downRawY) > touchSlop)) {
                startDrag();
                // 拖动一旦开始，View 自身的按压/点击状态作废，松手后不再触发展开。
                MotionEvent cancel = MotionEvent.obtain(ev);
                cancel.setAction(MotionEvent.ACTION_CANCEL);
                super.onTouchEvent(cancel);
                cancel.recycle();
            }
            if (dragging) {
                if (listener != null) listener.onDrag(ev.getRawX() - downRawX, ev.getRawY() - downRawY);
                return true;
            }
            return super.onTouchEvent(ev);
        }
        if (action == MotionEvent.ACTION_UP || action == MotionEvent.ACTION_CANCEL) {
            if (dragging) {
                dragging = false;
                paintBackground();
                if (listener != null) listener.onDragEnd();
                return true;
            }
            return super.onTouchEvent(ev);
        }
        return super.onTouchEvent(ev);
    }

    /** 左侧圆点：9dp 实心 + 主题色 18% 光晕；暂停时实心透明度 0.52（对齐插件 [data-state=paused]）。 */
    private static final class DotView extends View {
        private final Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
        private boolean paused;
        private int color;
        private final float density;

        DotView(Context c) {
            super(c);
            density = c.getResources().getDisplayMetrics().density;
            color = c.getColor(R.color.flow_accent);
        }

        void bind(boolean paused, int color) {
            this.paused = paused;
            this.color = color;
            invalidate();
        }

        @Override
        protected void onDraw(Canvas canvas) {
            super.onDraw(canvas);
            float cx = getWidth() / 2f, cy = getHeight() / 2f;
            float r = 4.5f * density;
            paint.setColor(FlowUi.withAlpha(color, 0.18f));
            canvas.drawCircle(cx, cy, 7.5f * density, paint);
            paint.setColor(FlowUi.withAlpha(color, paused ? 0.52f : 1f));
            canvas.drawCircle(cx, cy, r, paint);
        }
    }
}
