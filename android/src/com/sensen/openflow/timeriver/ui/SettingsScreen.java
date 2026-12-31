package com.sensen.openflow.timeriver.ui;

import android.content.Context;
import android.content.pm.PackageInfo;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;

import com.sensen.openflow.timeriver.R;

import java.util.LinkedHashMap;
import java.util.Map;

/** 「设置」页：存储与授权、系统权限、外观、关于。 */
public final class SettingsScreen {

    private final Context c;
    private final ScreenHost host;

    private final ScrollView view;
    private final ActionRow vaultRow;
    private final ActionRow spoolRow;
    private final ActionRow noticeRow;
    private final ActionRow overlayRow;
    private final ActionRow testRow;
    private final Map<String, TextView> themeChips = new LinkedHashMap<>();

    public SettingsScreen(Context context, ScreenHost host) {
        this.c = context;
        this.host = host;

        ScrollView scroll = new ScrollView(c);
        scroll.setFillViewport(true);
        scroll.setLayoutParams(new ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        scroll.setVerticalScrollBarEnabled(false);
        view = scroll;

        LinearLayout root = FlowUi.column(c);
        int gutter = FlowUi.dim(c, R.dimen.flow_gutter);
        root.setPadding(gutter, FlowUi.dp(c, 6), gutter, FlowUi.dp(c, 24));
        scroll.addView(root, new ScrollView.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));

        // ===== 存储与授权 =====
        addSection(root, c.getString(R.string.settings_section_storage), 8);
        LinearLayout storageCard = rowCard();
        vaultRow = new ActionRow(R.drawable.ic_folder,
                c.getString(R.string.settings_vault_title), c.getString(R.string.settings_vault_desc),
                new Runnable() { @Override public void run() { host.pickFolder(false); } });
        spoolRow = new ActionRow(R.drawable.ic_spool,
                c.getString(R.string.settings_spool_title), c.getString(R.string.settings_spool_desc),
                new Runnable() { @Override public void run() { host.pickFolder(true); } });
        addCardRow(storageCard, vaultRow.view, true);
        addCardRow(storageCard, spoolRow.view, false);
        root.addView(storageCard);
        TextView storageNote = note(c.getString(R.string.settings_storage_note));
        root.addView(storageNote, noteLp());

        // ===== 系统权限 =====
        addSection(root, c.getString(R.string.settings_section_system), 18);
        LinearLayout systemCard = rowCard();
        noticeRow = new ActionRow(R.drawable.ic_bell,
                c.getString(R.string.settings_notice_title), c.getString(R.string.settings_notice_desc),
                new Runnable() {
                    @Override public void run() {
                        if (host.hasNoticePermission()) host.openAppNotificationSettings(); else host.requestNotice();
                    }
                });
        overlayRow = new ActionRow(R.drawable.ic_overlay,
                c.getString(R.string.settings_overlay_title), c.getString(R.string.settings_overlay_desc),
                new Runnable() { @Override public void run() { host.openOverlay(); } });
        testRow = new ActionRow(R.drawable.ic_send,
                c.getString(R.string.settings_test_title), c.getString(R.string.settings_test_desc),
                new Runnable() { @Override public void run() { host.sendTestNotification(); } });
        addCardRow(systemCard, noticeRow.view, true);
        addCardRow(systemCard, overlayRow.view, false);
        addCardRow(systemCard, testRow.view, false);
        root.addView(systemCard);

        // ===== Obsidian 联动 =====
        addSection(root, c.getString(R.string.settings_section_obsidian), 18);
        LinearLayout obsidianCard = rowCard();
        addCardRow(obsidianCard, new LinkRow(R.drawable.ic_open_external,
                c.getString(R.string.obsidian_open_panel), c.getString(R.string.obsidian_open_panel_desc),
                new Runnable() { @Override public void run() { host.openInObsidian("panel"); } }).view, true);
        addCardRow(obsidianCard, new LinkRow(R.drawable.ic_river,
                c.getString(R.string.obsidian_open_river), c.getString(R.string.obsidian_open_river_desc),
                new Runnable() { @Override public void run() { host.openInObsidian("river"); } }).view, false);
        addCardRow(obsidianCard, new LinkRow(R.drawable.ic_today,
                c.getString(R.string.obsidian_open_action), c.getString(R.string.obsidian_open_action_desc),
                new Runnable() { @Override public void run() { host.openInObsidian("action"); } }).view, false);
        addCardRow(obsidianCard, new LinkRow(R.drawable.ic_report,
                c.getString(R.string.obsidian_open_report), c.getString(R.string.obsidian_open_report_desc),
                new Runnable() { @Override public void run() { host.openInObsidian("report"); } }).view, false);
        addCardRow(obsidianCard, new LinkRow(R.drawable.ic_file,
                c.getString(R.string.obsidian_open_today), c.getString(R.string.obsidian_open_today_desc),
                new Runnable() { @Override public void run() { host.openInObsidian("today"); } }).view, false);
        root.addView(obsidianCard);
        root.addView(note(c.getString(R.string.settings_obsidian_note)), noteLp());

        // ===== 外观 =====
        addSection(root, c.getString(R.string.settings_section_appearance), 18);
        LinearLayout lookCard = FlowUi.card(c);
        lookCard.setPadding(FlowUi.dp(c, 12), FlowUi.dp(c, 12), FlowUi.dp(c, 12), FlowUi.dp(c, 12));

        TextView themeTitle = FlowUi.baseTextCompat(c, c.getString(R.string.settings_theme_title), R.dimen.flow_font_body, R.color.flow_text, true);
        lookCard.addView(themeTitle);
        LinearLayout chips = FlowUi.row(c);
        LinearLayout.LayoutParams chipsLp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        chipsLp.topMargin = FlowUi.dp(c, 8);
        lookCard.addView(chips, chipsLp);
        addThemeChip(chips, FlowTheme.MODE_SYSTEM, c.getString(R.string.settings_theme_system), 0);
        addThemeChip(chips, FlowTheme.MODE_LIGHT, c.getString(R.string.settings_theme_light), 1);
        addThemeChip(chips, FlowTheme.MODE_DARK, c.getString(R.string.settings_theme_dark), 2);
        TextView themeNote = note(c.getString(R.string.settings_theme_note));
        LinearLayout.LayoutParams tNoteLp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        tNoteLp.topMargin = FlowUi.dp(c, 6);
        lookCard.addView(themeNote, tNoteLp);

        View div = new View(c);
        div.setBackgroundColor(c.getColor(R.color.flow_hairline_soft));
        LinearLayout.LayoutParams divLp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, Math.max(1, FlowUi.dp(c, 0.5f)));
        divLp.topMargin = FlowUi.dp(c, 12);
        divLp.bottomMargin = FlowUi.dp(c, 12);
        lookCard.addView(div, divLp);

        LinearLayout accentRow = FlowUi.row(c);
        ImageView accentIcon = FlowUi.icon(c, R.drawable.ic_droplet, R.dimen.flow_icon_md, R.color.flow_accent);
        accentIcon.setPadding(FlowUi.dp(c, 7), FlowUi.dp(c, 7), FlowUi.dp(c, 7), FlowUi.dp(c, 7));
        accentIcon.setLayoutParams(new LinearLayout.LayoutParams(FlowUi.dp(c, 30), FlowUi.dp(c, 30)));
        accentIcon.setImageResource(R.drawable.ic_droplet);
        accentIcon.setBackground(oval(c.getColor(R.color.flow_accent_tint)));
        accentRow.addView(accentIcon);

        LinearLayout accentTexts = FlowUi.column(c);
        LinearLayout.LayoutParams accentTextLp = new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f);
        accentTextLp.setMarginStart(FlowUi.dp(c, 8));
        accentRow.addView(accentTexts, accentTextLp);
        accentTexts.addView(FlowUi.baseTextCompat(c, c.getString(R.string.settings_accent_title), R.dimen.flow_font_body, R.color.flow_text, true));
        TextView accentValue = FlowUi.baseTextCompat(c, c.getString(R.string.settings_accent_value), R.dimen.flow_font_small, R.color.flow_muted, false);
        LinearLayout.LayoutParams avLp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        avLp.topMargin = FlowUi.dp(c, 3);
        accentTexts.addView(accentValue, avLp);
        TextView accentNote = FlowUi.baseTextCompat(c, c.getString(R.string.settings_accent_note), R.dimen.flow_font_micro, R.color.flow_faint, false);
        LinearLayout.LayoutParams anLp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        anLp.topMargin = FlowUi.dp(c, 2);
        accentTexts.addView(accentNote, anLp);

        LinearLayout swatches = FlowUi.row(c);
        int[] colors = {R.color.mint_400, R.color.mint_500, R.color.mint_700};
        for (int i = 0; i < colors.length; i++) {
            View sw = new View(c);
            LinearLayout.LayoutParams swLp = new LinearLayout.LayoutParams(FlowUi.dp(c, 14), FlowUi.dp(c, 14));
            if (i > 0) swLp.setMarginStart(FlowUi.dp(c, 4));
            sw.setLayoutParams(swLp);
            GradientDrawable g = new GradientDrawable();
            g.setShape(GradientDrawable.OVAL);
            g.setColor(c.getColor(colors[i]));
            sw.setBackground(g);
            swatches.addView(sw);
        }
        accentRow.addView(swatches);
        lookCard.addView(accentRow);
        root.addView(lookCard);

        // ===== 关于 =====
        addSection(root, c.getString(R.string.settings_section_about), 18);
        LinearLayout aboutCard = FlowUi.card(c);
        aboutCard.setPadding(FlowUi.dp(c, 12), FlowUi.dp(c, 12), FlowUi.dp(c, 12), FlowUi.dp(c, 12));

        LinearLayout brand = FlowUi.row(c);
        ImageView logo = FlowUi.icon(c, R.drawable.ic_river, R.dimen.flow_icon_lg, R.color.flow_accent);
        logo.setPadding(FlowUi.dp(c, 8), FlowUi.dp(c, 8), FlowUi.dp(c, 8), FlowUi.dp(c, 8));
        logo.setLayoutParams(new LinearLayout.LayoutParams(FlowUi.dp(c, 36), FlowUi.dp(c, 36)));
        logo.setImageResource(R.drawable.ic_river);
        logo.setBackground(oval(c.getColor(R.color.flow_accent_tint)));
        brand.addView(logo);
        LinearLayout brandTexts = FlowUi.column(c);
        LinearLayout.LayoutParams brandLp = new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f);
        brandLp.setMarginStart(FlowUi.dp(c, 10));
        brand.addView(brandTexts, brandLp);
        brandTexts.addView(FlowUi.baseTextCompat(c, c.getString(R.string.app_name), R.dimen.flow_font_title, R.color.flow_text, true));
        TextView brandSub = FlowUi.baseTextCompat(c, c.getString(R.string.app_subtitle), R.dimen.flow_font_micro, R.color.flow_muted, false);
        LinearLayout.LayoutParams bsLp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        bsLp.topMargin = FlowUi.dp(c, 3);
        brandTexts.addView(brandSub, bsLp);
        aboutCard.addView(brand);

        View adiv = new View(c);
        adiv.setBackgroundColor(c.getColor(R.color.flow_hairline_soft));
        LinearLayout.LayoutParams adivLp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, Math.max(1, FlowUi.dp(c, 0.5f)));
        adivLp.topMargin = FlowUi.dp(c, 12);
        adivLp.bottomMargin = FlowUi.dp(c, 10);
        aboutCard.addView(adiv, adivLp);

        aboutCard.addView(FlowUi.baseTextCompat(c, c.getString(R.string.settings_about_version, versionName()), R.dimen.flow_font_small, R.color.flow_text, false));
        TextView pkg = FlowUi.baseTextCompat(c, c.getString(R.string.settings_about_package, c.getPackageName()), R.dimen.flow_font_micro, R.color.flow_faint, false);
        pkg.setTypeface(Typeface.create("monospace", Typeface.NORMAL));
        LinearLayout.LayoutParams pkgLp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        pkgLp.topMargin = FlowUi.dp(c, 4);
        aboutCard.addView(pkg, pkgLp);
        TextView boundary = FlowUi.baseTextCompat(c, c.getString(R.string.settings_about_boundary), R.dimen.flow_font_small, R.color.flow_muted, false);
        boundary.setLineSpacing(0f, 1.5f);
        LinearLayout.LayoutParams bLp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        bLp.topMargin = FlowUi.dp(c, 8);
        aboutCard.addView(boundary, bLp);
        root.addView(aboutCard);

        update();
    }

    public View view() {
        return view;
    }

    private void addSection(LinearLayout root, String text, int topDp) {
        TextView tv = FlowUi.section(c, text);
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        lp.topMargin = FlowUi.dp(c, topDp);
        lp.setMarginStart(FlowUi.dp(c, 4));
        root.addView(tv, lp);
    }

    private LinearLayout rowCard() {
        LinearLayout card = FlowUi.card(c);
        card.setPadding(FlowUi.dp(c, 4), FlowUi.dp(c, 4), FlowUi.dp(c, 4), FlowUi.dp(c, 4));
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        lp.topMargin = FlowUi.dp(c, 8);
        card.setLayoutParams(lp);
        return card;
    }

    private void addCardRow(LinearLayout card, View row, boolean first) {
        if (!first) {
            View hairline = new View(c);
            hairline.setBackgroundColor(c.getColor(R.color.flow_hairline_soft));
            LinearLayout.LayoutParams hLp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, Math.max(1, FlowUi.dp(c, 0.5f)));
            hLp.setMarginStart(FlowUi.dp(c, 44));
            card.addView(hairline, hLp);
        }
        card.addView(row, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
    }

    private TextView note(String text) {
        TextView tv = FlowUi.baseTextCompat(c, text, R.dimen.flow_font_micro, R.color.flow_muted, false);
        tv.setLineSpacing(0f, 1.5f);
        return tv;
    }

    private LinearLayout.LayoutParams noteLp() {
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        lp.topMargin = FlowUi.dp(c, 8);
        lp.setMarginStart(FlowUi.dp(c, 4));
        lp.setMarginEnd(FlowUi.dp(c, 4));
        return lp;
    }

    private void addThemeChip(LinearLayout parent, final String mode, String label, int index) {
        TextView chip = FlowUi.chip(c, label, false);
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(0, FlowUi.dim(c, R.dimen.flow_chip_h), 1f);
        if (index > 0) lp.setMarginStart(FlowUi.dp(c, 6));
        chip.setLayoutParams(lp);
        chip.setOnClickListener(new View.OnClickListener() {
            @Override public void onClick(View v) {
                if (!mode.equals(host.themeMode())) host.setThemeMode(mode);
            }
        });
        parent.addView(chip);
        themeChips.put(mode, chip);
    }

    private GradientDrawable oval(int color) {
        GradientDrawable g = new GradientDrawable();
        g.setShape(GradientDrawable.OVAL);
        g.setColor(color);
        return g;
    }

    private String versionName() {
        try {
            PackageInfo info = c.getPackageManager().getPackageInfo(c.getPackageName(), 0);
            return info.versionName == null ? c.getString(R.string.ui_version) : info.versionName;
        } catch (Exception e) {
            return c.getString(R.string.ui_version);
        }
    }

    public void update() {
        boolean vault = host.hasVault();
        boolean spool = host.hasSpool();
        boolean notice = host.hasNoticePermission();
        boolean overlay = host.canDrawOverlays();

        vaultRow.render(vault, c.getString(vault ? R.string.status_connected : R.string.status_unconnected),
                c.getString(vault ? R.string.action_reauthorize : R.string.action_authorize), vault);
        spoolRow.render(spool, c.getString(spool ? R.string.status_connected : R.string.status_unconnected),
                c.getString(spool ? R.string.action_reauthorize : R.string.action_authorize), spool);
        noticeRow.render(notice, c.getString(notice ? R.string.status_enabled : R.string.status_disabled),
                c.getString(notice ? R.string.action_open_settings : R.string.action_enable), notice);
        overlayRow.render(overlay, c.getString(overlay ? R.string.status_enabled : R.string.status_disabled),
                c.getString(overlay ? R.string.action_open_settings : R.string.action_enable), overlay);
        testRow.render(true, "", c.getString(R.string.action_send), true, false);

        String mode = host.themeMode();
        for (Map.Entry<String, TextView> entry : themeChips.entrySet()) {
            FlowUi.bindChip(entry.getValue(), entry.getKey().equals(mode));
        }
    }

    /** 联动入口：图标 + 标题/说明 + 右侧外链箭头，整行可点。 */
    private final class LinkRow {
        final LinearLayout view;

        LinkRow(int iconRes, String titleText, String descText, final Runnable action) {
            view = FlowUi.row(c);
            view.setPadding(FlowUi.dp(c, 8), FlowUi.dp(c, 10), FlowUi.dp(c, 8), FlowUi.dp(c, 10));
            FlowUi.selectable(view);
            view.setOnClickListener(new View.OnClickListener() {
                @Override public void onClick(View v) { action.run(); }
            });

            ImageView icon = FlowUi.icon(c, iconRes, R.dimen.flow_icon_sm, R.color.flow_accent);
            icon.setPadding(FlowUi.dp(c, 7), FlowUi.dp(c, 7), FlowUi.dp(c, 7), FlowUi.dp(c, 7));
            icon.setLayoutParams(new LinearLayout.LayoutParams(FlowUi.dp(c, 28), FlowUi.dp(c, 28)));
            icon.setImageResource(iconRes);
            GradientDrawable bg = new GradientDrawable();
            bg.setShape(GradientDrawable.OVAL);
            bg.setColor(c.getColor(R.color.flow_fill));
            icon.setBackground(bg);
            view.addView(icon);

            LinearLayout texts = FlowUi.column(c);
            LinearLayout.LayoutParams textLp = new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f);
            textLp.setMarginStart(FlowUi.dp(c, 8));
            view.addView(texts, textLp);

            texts.addView(FlowUi.baseTextCompat(c, titleText, R.dimen.flow_font_body, R.color.flow_text, true));
            TextView desc = FlowUi.baseTextCompat(c, descText, R.dimen.flow_font_micro, R.color.flow_muted, false);
            LinearLayout.LayoutParams descLp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
            descLp.topMargin = FlowUi.dp(c, 3);
            texts.addView(desc, descLp);

            ImageView arrow = FlowUi.icon(c, R.drawable.ic_open_external, R.dimen.flow_icon_sm, R.color.flow_faint);
            arrow.setImageResource(R.drawable.ic_open_external);
            view.addView(arrow);
        }
    }

    /** 设置项：图标 + 标题/说明 + 状态标签 + 小按钮。 */
    private final class ActionRow {
        final LinearLayout view;
        final ImageView icon;
        final TextView tag;
        final TextView button;
        final GradientDrawable iconBg = new GradientDrawable();

        ActionRow(int iconRes, String titleText, String descText, final Runnable action) {
            view = FlowUi.row(c);
            view.setPadding(FlowUi.dp(c, 8), FlowUi.dp(c, 8), FlowUi.dp(c, 6), FlowUi.dp(c, 8));

            icon = FlowUi.icon(c, iconRes, R.dimen.flow_icon_sm, R.color.flow_accent);
            icon.setPadding(FlowUi.dp(c, 7), FlowUi.dp(c, 7), FlowUi.dp(c, 7), FlowUi.dp(c, 7));
            icon.setLayoutParams(new LinearLayout.LayoutParams(FlowUi.dp(c, 28), FlowUi.dp(c, 28)));
            icon.setImageResource(iconRes);
            iconBg.setShape(GradientDrawable.OVAL);
            iconBg.setColor(c.getColor(R.color.flow_fill));
            icon.setBackground(iconBg);
            view.addView(icon);

            LinearLayout texts = FlowUi.column(c);
            LinearLayout.LayoutParams textLp = new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f);
            textLp.setMarginStart(FlowUi.dp(c, 8));
            view.addView(texts, textLp);

            TextView title = FlowUi.baseTextCompat(c, titleText, R.dimen.flow_font_body, R.color.flow_text, true);
            texts.addView(title);
            TextView desc = FlowUi.baseTextCompat(c, descText, R.dimen.flow_font_micro, R.color.flow_muted, false);
            desc.setLineSpacing(0f, 1.3f);
            LinearLayout.LayoutParams descLp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
            descLp.topMargin = FlowUi.dp(c, 3);
            texts.addView(desc, descLp);

            LinearLayout right = FlowUi.column(c);
            right.setGravity(Gravity.END);
            LinearLayout.LayoutParams rightLp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
            rightLp.setMarginStart(FlowUi.dp(c, 6));
            view.addView(right, rightLp);

            tag = FlowUi.tag(c, "", false);
            right.addView(tag);

            button = FlowUi.smallButton(c, "", false);
            LinearLayout.LayoutParams btnLp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, FlowUi.dim(c, R.dimen.flow_btn_h_sm));
            btnLp.topMargin = FlowUi.dp(c, 5);
            button.setLayoutParams(btnLp);
            button.setOnClickListener(new View.OnClickListener() {
                @Override public void onClick(View v) { action.run(); }
            });
            right.addView(button);
        }

        void render(boolean on, String tagText, String buttonText, boolean accent) {
            render(on, tagText, buttonText, accent, true);
        }

        void render(boolean on, String tagText, String buttonText, boolean accent, boolean showTag) {
            tag.setVisibility(showTag && !tagText.isEmpty() ? View.VISIBLE : View.GONE);
            if (showTag) FlowUi.bindTag(tag, tagText, on);
            button.setText(buttonText);
            iconBg.setColor(c.getColor(on ? R.color.flow_accent_tint : R.color.flow_fill));
            icon.setImageTintList(android.content.res.ColorStateList.valueOf(c.getColor(on ? R.color.flow_accent : R.color.flow_muted)));
            // 已授权/已开启时按钮保持中性；未完成时用强调色提示下一步。
            button.setTextColor(c.getColor(on ? R.color.flow_muted : R.color.flow_accent));
        }
    }
}
