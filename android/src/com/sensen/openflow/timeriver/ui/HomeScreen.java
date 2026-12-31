package com.sensen.openflow.timeriver.ui;

import android.content.Context;
import android.content.res.ColorStateList;
import android.graphics.drawable.GradientDrawable;
import android.os.Handler;
import android.os.Looper;
import android.text.InputType;
import android.text.TextUtils;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.widget.EditText;
import android.widget.HorizontalScrollView;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;

import com.sensen.openflow.timeriver.R;
import com.sensen.openflow.timeriver.core.RiverState;

import java.util.ArrayList;
import java.util.List;

/** 首页「河流」：当前段、今日河流、独立开始、连接状态与悬浮胶囊预览。 */
public final class HomeScreen {

    private final Context c;
    private final ScreenHost host;

    private final ScrollView view;
    private final TextView heroName;
    private final TextView heroTag;
    private final TextView heroTimer;
    private final TextView heroMeta;
    private final DayRiverView riverView;
    private final LinearLayout heroActions;
    private final TextView btnPrimary;
    private final TextView btnSecondary;

    private final StatusCell vaultCell;
    private final StatusCell spoolCell;
    private final StatusCell noticeCell;
    private final StatusCell overlayCell;

    private final ToggleView capsuleSwitch;
    private final CapsuleView capsulePreview;
    private final TextView capsuleHint;

    private final LinearLayout startCard;
    private final EditText startInput;
    private final HorizontalScrollView startChipScroll;
    private final LinearLayout startChips;
    private final TextView startButton;
    private final List<String> startCats = new ArrayList<>();
    private String chosenCategory = "";
    private String catsKey = "";

    private final Handler handler = new Handler(Looper.getMainLooper());
    private boolean demoPaused = false;
    private boolean suppressSwitch = false;

    public HomeScreen(Context context, ScreenHost host) {
        this.c = context;
        this.host = host;

        ScrollView scroll = new ScrollView(c);
        scroll.setFillViewport(true);
        scroll.setLayoutParams(new ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        scroll.setVerticalScrollBarEnabled(false);
        this.view = scroll;

        LinearLayout root = FlowUi.column(c);
        int gutter = FlowUi.dim(c, R.dimen.flow_gutter);
        root.setPadding(gutter, FlowUi.dp(c, 8), gutter, FlowUi.dp(c, 28));
        scroll.addView(root, new ScrollView.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));

        // ===== 当前段卡片 =====
        LinearLayout hero = FlowUi.card(c);
        hero.setPadding(FlowUi.dp(c, 14), FlowUi.dp(c, 14), FlowUi.dp(c, 14), FlowUi.dp(c, 14));
        root.addView(hero, FlowUi.matchWidthLp(ViewGroup.LayoutParams.WRAP_CONTENT));

        LinearLayout heroTop = FlowUi.row(c);
        ImageView heroDot = FlowUi.icon(c, R.drawable.ic_river, R.dimen.flow_icon_md, R.color.flow_accent);
        heroTop.addView(heroDot);
        heroName = FlowUi.baseTextCompat(c, "", R.dimen.flow_font_title, R.color.flow_text, true);
        heroName.setSingleLine(true);
        heroName.setEllipsize(TextUtils.TruncateAt.END);
        LinearLayout.LayoutParams nameLp = new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f);
        nameLp.setMarginStart(FlowUi.dp(c, 8));
        heroTop.addView(heroName, nameLp);
        heroTag = FlowUi.tag(c, "", false);
        heroTop.addView(heroTag);
        hero.addView(heroTop);

        heroTimer = FlowUi.baseTextCompat(c, "00:00", R.dimen.flow_font_timer, R.color.flow_text, true);
        heroTimer.setFontFeatureSettings("tnum");
        heroTimer.setLetterSpacing(-0.02f);
        LinearLayout.LayoutParams timerLp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        timerLp.topMargin = FlowUi.dp(c, 10);
        hero.addView(heroTimer, timerLp);

        heroMeta = FlowUi.baseTextCompat(c, "", R.dimen.flow_font_small, R.color.flow_muted, false);
        heroMeta.setLineSpacing(0f, 1.4f);
        LinearLayout.LayoutParams metaLp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        metaLp.topMargin = FlowUi.dp(c, 8);
        hero.addView(heroMeta, metaLp);

        riverView = new DayRiverView(c);
        LinearLayout.LayoutParams riverLp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, FlowUi.dp(c, 56));
        riverLp.topMargin = FlowUi.dp(c, 12);
        hero.addView(riverView, riverLp);

        heroActions = FlowUi.row(c);
        LinearLayout.LayoutParams actionsLp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        actionsLp.topMargin = FlowUi.dp(c, 12);
        hero.addView(heroActions, actionsLp);

        btnPrimary = FlowUi.button(c, "", true);
        btnPrimary.setLayoutParams(new LinearLayout.LayoutParams(0, FlowUi.dim(c, R.dimen.flow_btn_h), 1f));
        heroActions.addView(btnPrimary);

        btnSecondary = FlowUi.button(c, "", false);
        LinearLayout.LayoutParams secLp = new LinearLayout.LayoutParams(0, FlowUi.dim(c, R.dimen.flow_btn_h), 1f);
        secLp.setMarginStart(FlowUi.dp(c, 10));
        btnSecondary.setLayoutParams(secLp);
        heroActions.addView(btnSecondary);

        // ===== 独立开始 =====
        startCard = FlowUi.card(c);
        startCard.setPadding(FlowUi.dp(c, 14), FlowUi.dp(c, 12), FlowUi.dp(c, 14), FlowUi.dp(c, 14));
        LinearLayout.LayoutParams startLp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        startLp.topMargin = FlowUi.dp(c, 10);
        root.addView(startCard, startLp);

        startCard.addView(FlowUi.baseTextCompat(c, c.getString(R.string.home_start_title), R.dimen.flow_font_body, R.color.flow_text, true));
        TextView startDesc = FlowUi.baseTextCompat(c, c.getString(R.string.home_start_desc), R.dimen.flow_font_micro, R.color.flow_muted, false);
        startDesc.setLineSpacing(0f, 1.4f);
        LinearLayout.LayoutParams startDescLp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        startDescLp.topMargin = FlowUi.dp(c, 3);
        startCard.addView(startDesc, startDescLp);

        startInput = new EditText(c);
        startInput.setBackgroundResource(R.drawable.bg_input);
        startInput.setHint(c.getString(R.string.home_start_hint));
        startInput.setHintTextColor(c.getColor(R.color.flow_faint));
        startInput.setTextColor(c.getColor(R.color.flow_text));
        startInput.setTextSize(TypedValue.COMPLEX_UNIT_PX, c.getResources().getDimension(R.dimen.flow_font_body));
        startInput.setSingleLine(true);
        startInput.setInputType(InputType.TYPE_CLASS_TEXT);
        startInput.setPadding(FlowUi.dp(c, 10), 0, FlowUi.dp(c, 10), 0);
        LinearLayout.LayoutParams inputLp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, FlowUi.dim(c, R.dimen.flow_btn_h));
        inputLp.topMargin = FlowUi.dp(c, 10);
        startCard.addView(startInput, inputLp);

        startChipScroll = new HorizontalScrollView(c);
        startChipScroll.setHorizontalScrollBarEnabled(false);
        LinearLayout.LayoutParams chipsLp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        chipsLp.topMargin = FlowUi.dp(c, 8);
        startCard.addView(startChipScroll, chipsLp);
        startChips = FlowUi.row(c);
        startChipScroll.addView(startChips, new HorizontalScrollView.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT));

        startButton = FlowUi.button(c, c.getString(R.string.home_start_button), true);
        startButton.setLayoutParams(new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, FlowUi.dim(c, R.dimen.flow_btn_h)));
        startButton.setOnClickListener(new View.OnClickListener() {
            @Override public void onClick(View v) {
                String name = startInput.getText().toString().trim();
                if (TextUtils.isEmpty(name)) {
                    host.toast(c.getString(R.string.home_start_empty));
                    return;
                }
                host.startRiver(name, chosenCategory);
                startInput.setText("");
            }
        });
        LinearLayout.LayoutParams startBtnLp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, FlowUi.dim(c, R.dimen.flow_btn_h));
        startBtnLp.topMargin = FlowUi.dp(c, 10);
        startCard.addView(startButton, startBtnLp);

        // ===== 在 Obsidian 中打开 =====
        TextView openObsidian = FlowUi.baseTextCompat(c, c.getString(R.string.home_open_obsidian), R.dimen.flow_font_small, R.color.flow_accent, true);
        openObsidian.setGravity(Gravity.CENTER);
        openObsidian.setPadding(0, FlowUi.dp(c, 10), 0, FlowUi.dp(c, 10));
        FlowUi.selectable(openObsidian);
        openObsidian.setOnClickListener(new View.OnClickListener() {
            @Override public void onClick(View v) { host.openInObsidian("panel"); }
        });
        LinearLayout.LayoutParams openLp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        openLp.topMargin = FlowUi.dp(c, 6);
        root.addView(openObsidian, openLp);

        // ===== 连接状态 =====
        addSection(root, c.getString(R.string.home_section_status));

        LinearLayout statusCard = FlowUi.card(c);
        statusCard.setPadding(FlowUi.dp(c, 4), FlowUi.dp(c, 4), FlowUi.dp(c, 4), FlowUi.dp(c, 4));
        LinearLayout.LayoutParams statusLp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        statusLp.topMargin = FlowUi.dp(c, 8);
        root.addView(statusCard, statusLp);

        vaultCell = new StatusCell(R.drawable.ic_folder, c.getString(R.string.home_status_vault), new Runnable() {
            @Override public void run() { host.pickFolder(false); }
        });
        spoolCell = new StatusCell(R.drawable.ic_spool, c.getString(R.string.home_status_spool), new Runnable() {
            @Override public void run() { host.pickFolder(true); }
        });
        noticeCell = new StatusCell(R.drawable.ic_bell, c.getString(R.string.home_status_notice), new Runnable() {
            @Override public void run() {
                if (host.hasNoticePermission()) host.openAppNotificationSettings(); else host.requestNotice();
            }
        });
        overlayCell = new StatusCell(R.drawable.ic_overlay, c.getString(R.string.home_status_overlay), new Runnable() {
            @Override public void run() { host.openOverlay(); }
        });
        statusCard.addView(cellRow(vaultCell, spoolCell));
        View divider = new View(c);
        divider.setLayoutParams(new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, Math.max(1, FlowUi.dp(c, 0.5f))));
        divider.setBackgroundColor(c.getColor(R.color.flow_hairline_soft));
        LinearLayout.LayoutParams divLp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, Math.max(1, FlowUi.dp(c, 0.5f)));
        divLp.setMarginStart(FlowUi.dp(c, 12));
        divLp.setMarginEnd(FlowUi.dp(c, 12));
        statusCard.addView(divider, divLp);
        statusCard.addView(cellRow(noticeCell, overlayCell));

        // ===== 悬浮胶囊 =====
        addSection(root, c.getString(R.string.home_section_capsule));

        LinearLayout capsuleCard = FlowUi.card(c);
        capsuleCard.setPadding(FlowUi.dp(c, 14), FlowUi.dp(c, 12), FlowUi.dp(c, 14), FlowUi.dp(c, 12));
        LinearLayout.LayoutParams capsuleLp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        capsuleLp.topMargin = FlowUi.dp(c, 8);
        root.addView(capsuleCard, capsuleLp);

        LinearLayout capsuleTop = FlowUi.row(c);
        LinearLayout capsuleTexts = FlowUi.column(c);
        TextView capsuleTitle = FlowUi.baseTextCompat(c, c.getString(R.string.home_section_capsule), R.dimen.flow_font_body, R.color.flow_text, true);
        capsuleTexts.addView(capsuleTitle);
        TextView capsuleDesc = FlowUi.baseTextCompat(c, c.getString(R.string.home_capsule_desc), R.dimen.flow_font_micro, R.color.flow_muted, false);
        LinearLayout.LayoutParams descLp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        descLp.topMargin = FlowUi.dp(c, 3);
        capsuleTexts.addView(capsuleDesc, descLp);
        capsuleTop.addView(capsuleTexts, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));

        capsuleSwitch = new ToggleView(c);
        capsuleSwitch.setContentDescription(c.getString(R.string.home_section_capsule));
        capsuleSwitch.setOnChangeListener(new ToggleView.OnChangeListener() {
            @Override public void onChanged(boolean checked) {
                if (suppressSwitch) return;
                if (checked) {
                    if (!host.canDrawOverlays()) {
                        // 没有悬浮窗权限时先去系统授权；授权回来后开关按偏好与权限重新回填。
                        host.toast(c.getString(R.string.toast_need_overlay));
                        host.openOverlay();
                    } else {
                        host.setBallEnabled(true);
                        host.toast(c.getString(R.string.toast_ball_on));
                    }
                } else {
                    host.setBallEnabled(false);
                    host.toast(c.getString(R.string.toast_ball_off));
                }
                update();
            }
        });
        capsuleTop.addView(capsuleSwitch);
        capsuleCard.addView(capsuleTop);

        LinearLayout stage = new LinearLayout(c);
        stage.setOrientation(LinearLayout.HORIZONTAL);
        stage.setGravity(Gravity.CENTER);
        stage.setBackgroundResource(R.drawable.bg_preview_stage);
        LinearLayout.LayoutParams stageLp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, FlowUi.dp(c, 72));
        stageLp.topMargin = FlowUi.dp(c, 12);
        capsuleCard.addView(stage, stageLp);

        capsulePreview = new CapsuleView(c);
        stage.addView(capsulePreview, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        capsulePreview.setListener(new CapsuleView.Listener() {
            @Override public void onPauseResume() {
                RiverState s = host.state();
                if (s.start > 0) {
                    host.enqueueOp(s.pausedAt > 0 ? "resume" : "pause");
                } else {
                    demoPaused = !demoPaused;
                    update();
                }
            }

            @Override public void onStop() {
                RiverState s = host.state();
                if (s.start > 0) host.enqueueOp("stop");
                else {
                    demoPaused = false;
                    capsulePreview.setExpanded(false, false);
                    update();
                }
            }

            @Override public void onExpandedChanged(boolean expanded) {
                handler.removeCallbacks(collapse);
                if (expanded) handler.postDelayed(collapse, 6000);
            }

            @Override public void onDragStart() { }

            @Override public void onDrag(float dx, float dy) { }

            @Override public void onDragEnd() { }
        });
        capsulePreview.setDraggable(false);

        capsuleHint = FlowUi.baseTextCompat(c, "", R.dimen.flow_font_micro, R.color.flow_muted, false);
        capsuleHint.setLineSpacing(0f, 1.4f);
        LinearLayout.LayoutParams hintLp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        hintLp.topMargin = FlowUi.dp(c, 8);
        capsuleCard.addView(capsuleHint, hintLp);

        // ===== 页脚 =====
        TextView footer = FlowUi.baseTextCompat(c, c.getString(R.string.home_footer), R.dimen.flow_font_micro, R.color.flow_faint, false);
        footer.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams footLp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        footLp.topMargin = FlowUi.dp(c, 16);
        root.addView(footer, footLp);

        update();
    }

    private final Runnable collapse = new Runnable() {
        @Override public void run() {
            capsulePreview.setExpanded(false, false);
        }
    };

    public View view() {
        return view;
    }

    private void addSection(LinearLayout root, String text) {
        TextView tv = FlowUi.section(c, text);
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        lp.topMargin = FlowUi.dp(c, 18);
        lp.setMarginStart(FlowUi.dp(c, 4));
        root.addView(tv, lp);
    }

    private LinearLayout cellRow(StatusCell left, StatusCell right) {
        LinearLayout row = FlowUi.row(c);
        row.setLayoutParams(new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        row.addView(left.view, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
        View sep = new View(c);
        LinearLayout.LayoutParams sepLp = new LinearLayout.LayoutParams(Math.max(1, FlowUi.dp(c, 0.5f)), ViewGroup.LayoutParams.MATCH_PARENT);
        sepLp.topMargin = FlowUi.dp(c, 14);
        sepLp.bottomMargin = FlowUi.dp(c, 14);
        sep.setBackgroundColor(c.getColor(R.color.flow_hairline_soft));
        row.addView(sep, sepLp);
        row.addView(right.view, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
        return row;
    }

    /** 刷新动态内容（由宿主每 2 秒及状态变化时调用）。 */
    public void update() {
        RiverState s = host.state();
        boolean loading = host.loading();
        boolean active = s.start > 0;
        boolean paused = s.pausedAt > 0;
        long now = System.currentTimeMillis();

        if (!active) {
            heroName.setText(loading ? c.getString(R.string.home_connecting) : c.getString(R.string.home_idle_title));
            FlowUi.bindTag(heroTag, loading ? "…" : c.getString(R.string.state_idle), false);
            heroTimer.setText("00:00");
            heroTimer.setTextColor(c.getColor(R.color.flow_faint));
            heroMeta.setText(loading ? "" : c.getString(R.string.home_idle_body));
            heroMeta.setTextColor(c.getColor(R.color.flow_muted));
            riverView.bind(RiverState.IDLE, now);

            startCard.setVisibility(loading ? View.GONE : View.VISIBLE);
            boolean started = host.hasVault() && host.hasSpool();
            startButton.setEnabled(started);
            startButton.setAlpha(started ? 1f : 0.5f);
            bindStartCategories(s, started);

            boolean needVault = !host.hasVault();
            boolean needSpool = host.hasVault() && !host.hasSpool();
            if (loading || (!needVault && !needSpool)) {
                heroActions.setVisibility(View.GONE);
            } else {
                heroActions.setVisibility(View.VISIBLE);
                btnSecondary.setVisibility(View.GONE);
                btnPrimary.setVisibility(View.VISIBLE);
                btnPrimary.setText(needVault ? c.getString(R.string.action_connect) : c.getString(R.string.action_authorize) + " Spool");
                btnPrimary.setOnClickListener(new View.OnClickListener() {
                    @Override public void onClick(View v) { host.pickFolder(!needVault); }
                });
            }
        } else {
            startCard.setVisibility(View.GONE);
            heroActions.setVisibility(View.VISIBLE);
            boolean pending = host.pendingStart();
            heroName.setText(TextUtils.isEmpty(s.name) ? "未命名河流" : s.name);
            FlowUi.bindTag(heroTag, c.getString(pending ? R.string.home_pending_tag : (paused ? R.string.state_paused : R.string.state_running)), !paused && !pending);
            heroTimer.setText(FlowUi.formatClock(s.elapsed(now)));
            heroTimer.setTextColor(c.getColor(paused ? R.color.flow_muted : R.color.flow_text));

            long today = todayElapsed(s, now);
            String meta = c.getString(R.string.home_started_at, FlowUi.clockOfDay(s.start));
            if (paused) meta += " · " + c.getString(R.string.home_paused_at, FlowUi.clockOfDay(s.pausedAt));
            meta += " · " + c.getString(R.string.home_flowed_today, FlowUi.formatClock(today));
            if (pending) meta += " · " + c.getString(R.string.home_pending_meta);
            heroMeta.setText(meta);
            heroMeta.setTextColor(c.getColor(R.color.flow_muted));
            riverView.bind(s, now);

            btnPrimary.setVisibility(View.VISIBLE);
            btnSecondary.setVisibility(View.VISIBLE);
            btnPrimary.setText(c.getString(paused ? R.string.action_resume : R.string.action_pause));
            btnPrimary.setOnClickListener(new View.OnClickListener() {
                @Override public void onClick(View v) { host.enqueueOp(paused ? "resume" : "pause"); }
            });
            btnSecondary.setText(c.getString(R.string.action_stop));
            btnSecondary.setOnClickListener(new View.OnClickListener() {
                @Override public void onClick(View v) { host.enqueueOp("stop"); }
            });
        }

        boolean vault = host.hasVault();
        boolean spool = host.hasSpool();
        boolean notice = host.hasNoticePermission();
        boolean overlay = host.canDrawOverlays();
        vaultCell.render(vault, c.getString(vault ? R.string.home_status_vault_on : R.string.home_status_vault_off));
        spoolCell.render(spool, c.getString(spool ? R.string.home_status_spool_on : R.string.home_status_spool_off));
        noticeCell.render(notice, c.getString(notice ? R.string.home_status_notice_on : R.string.home_status_notice_off));
        overlayCell.render(overlay, c.getString(overlay ? R.string.home_status_overlay_on : R.string.home_status_overlay_off));

        boolean ballOn = host.ballEnabled();
        suppressSwitch = true;
        capsuleSwitch.setChecked(ballOn && overlay);
        suppressSwitch = false;

        // 预览：有进行中的河流就显示真实数据，否则显示演示数据
        if (active) {
            capsulePreview.bind(TextUtils.isEmpty(s.name) ? "" : s.name, FlowUi.formatClock(s.elapsed(now)), paused, s.color, true);
        } else {
            capsulePreview.bind("专注 · 阅读", "24:18", demoPaused, c.getColor(R.color.flow_accent_strong), true);
        }
        if (!ballOn) capsuleHint.setText(c.getString(R.string.home_capsule_off));
        else if (!overlay) capsuleHint.setText(c.getString(R.string.home_capsule_need_overlay));
        else capsuleHint.setText(c.getString(R.string.home_capsule_preview_hint));
    }

    /** 分类来自 data.json 的 data.river.categories；变化时才重建 chips，避免每 2 秒刷新闪烁。 */
    private void bindStartCategories(RiverState s, boolean ready) {
        List<String> cats = s.categories == null ? new ArrayList<String>() : s.categories;
        String key = TextUtils.join("\u0001", cats) + "|" + s.selectedCategory;
        if (!key.equals(catsKey)) {
            catsKey = key;
            startCats.clear();
            startCats.addAll(cats);
            if (chosenCategory == null || (!chosenCategory.isEmpty() && !startCats.contains(chosenCategory))) chosenCategory = "";
            if (chosenCategory.isEmpty() && startCats.contains(s.selectedCategory)) chosenCategory = s.selectedCategory;
            rebuildChips(s.selectedCategory);
        }
        boolean showChips = ready && !startCats.isEmpty();
        startChipScroll.setVisibility(showChips ? View.VISIBLE : View.GONE);
        startButton.setEnabled(ready);
    }

    private void rebuildChips(String selected) {
        startChips.removeAllViews();
        for (final String cat : startCats) {
            TextView chip = FlowUi.chip(c, cat, false);
            LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, FlowUi.dim(c, R.dimen.flow_chip_h));
            if (startChips.getChildCount() > 0) lp.setMarginStart(FlowUi.dp(c, 6));
            chip.setLayoutParams(lp);
            chip.setOnClickListener(new View.OnClickListener() {
                @Override public void onClick(View v) {
                    chosenCategory = cat;
                    rebuildChips(cat);
                }
            });
            FlowUi.bindChip(chip, cat.equals(chosenCategory));
            startChips.addView(chip);
        }
    }

    private long todayElapsed(RiverState s, long now) {
        long dayStart = FlowUi.startOfToday();
        long[][] segments = s.activeIntervals(dayStart, Math.min(now, dayStart + 24L * 3600L * 1000L));
        long sum = 0;
        for (long[] seg : segments) sum += seg[1] - seg[0];
        return sum;
    }

    /** 触感就绪：把权限与存储状态做成可点击的 2×2 状态格。 */
    private final class StatusCell {
        final LinearLayout view;
        final ImageView icon;
        final ImageView iconBox;
        final TextView value;

        StatusCell(int iconRes, String label, final Runnable action) {
            view = FlowUi.row(c);
            view.setPadding(FlowUi.dp(c, 8), FlowUi.dp(c, 10), FlowUi.dp(c, 6), FlowUi.dp(c, 10));
            FlowUi.selectable(view);
            view.setOnClickListener(new View.OnClickListener() {
                @Override public void onClick(View v) { action.run(); }
            });

            iconBox = FlowUi.icon(c, iconRes, R.dimen.flow_icon_sm, R.color.flow_muted);
            iconBox.setPadding(FlowUi.dp(c, 7), FlowUi.dp(c, 7), FlowUi.dp(c, 7), FlowUi.dp(c, 7));
            iconBox.setLayoutParams(new LinearLayout.LayoutParams(FlowUi.dp(c, 28), FlowUi.dp(c, 28)));
            iconBox.setImageResource(iconRes);
            view.addView(iconBox);
            icon = iconBox;

            LinearLayout texts = FlowUi.column(c);
            LinearLayout.LayoutParams textLp = new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f);
            textLp.setMarginStart(FlowUi.dp(c, 7));
            view.addView(texts, textLp);

            TextView title = FlowUi.baseTextCompat(c, label, R.dimen.flow_font_small, R.color.flow_text, true);
            title.setSingleLine(true);
            texts.addView(title);

            value = FlowUi.baseTextCompat(c, "", R.dimen.flow_font_micro, R.color.flow_muted, false);
            value.setSingleLine(true);
            value.setEllipsize(TextUtils.TruncateAt.END);
            LinearLayout.LayoutParams valueLp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
            valueLp.topMargin = FlowUi.dp(c, 2);
            texts.addView(value, valueLp);
        }

        void render(boolean on, String text) {
            value.setText(text);
            int boxColor = c.getColor(on ? R.color.flow_accent_tint : R.color.flow_fill);
            GradientDrawable oval = new GradientDrawable();
            oval.setShape(GradientDrawable.OVAL);
            oval.setColor(boxColor);
            iconBox.setBackground(oval);
            iconBox.setImageTintList(ColorStateList.valueOf(c.getColor(on ? R.color.flow_accent : R.color.flow_muted)));
        }
    }
}
