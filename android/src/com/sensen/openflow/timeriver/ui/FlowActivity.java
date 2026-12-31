package com.sensen.openflow.timeriver.ui;

import android.app.Activity;
import android.content.Context;
import android.graphics.drawable.ColorDrawable;
import android.os.Build;
import android.view.View;
import android.view.Window;

import com.sensen.openflow.timeriver.R;

/** 所有界面 Activity 的基类：注入 Flow 明暗主题，并按令牌着色系统栏。 */
public abstract class FlowActivity extends Activity {

    @Override
    protected void attachBaseContext(Context newBase) {
        super.attachBaseContext(FlowTheme.wrap(newBase));
    }

    /** 显式按当前资源（含强制明暗）刷新状态栏 / 导航栏，避免系统栏与页面主题不一致。 */
    protected void applySystemBars() {
        Window window = getWindow();
        window.setStatusBarColor(getColor(R.color.flow_bg));
        window.setNavigationBarColor(getColor(R.color.flow_surface));
        window.setBackgroundDrawable(new ColorDrawable(getColor(R.color.flow_bg)));
        View decor = window.getDecorView();
        int flags = decor.getSystemUiVisibility();
        int lightStatus = View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;
        int lightNav = Build.VERSION.SDK_INT >= 26 ? View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR : 0;
        if (FlowTheme.isNight(this)) {
            flags &= ~(lightStatus | lightNav);
        } else {
            flags |= (lightStatus | lightNav);
        }
        decor.setSystemUiVisibility(flags);
    }
}
