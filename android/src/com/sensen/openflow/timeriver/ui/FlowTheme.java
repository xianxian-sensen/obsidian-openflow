package com.sensen.openflow.timeriver.ui;

import android.content.Context;
import android.content.ContextWrapper;
import android.content.SharedPreferences;
import android.content.res.Configuration;
import android.content.res.Resources;

/**
 * 明暗主题：跟随系统 / 浅色 / 深色。
 * 通过覆盖 Configuration.uiMode 让 values-night 资源生效，与插件 theme-dark 两套令牌一一对应。
 */
public final class FlowTheme {

    public static final String MODE_SYSTEM = "system";
    public static final String MODE_LIGHT = "light";
    public static final String MODE_DARK = "dark";

    private static final String PREFS = "flow_ui";
    private static final String KEY_MODE = "theme_mode";

    private FlowTheme() { }

    private static SharedPreferences prefs(Context c) {
        return c.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    public static String mode(Context c) {
        String m = prefs(c).getString(KEY_MODE, MODE_SYSTEM);
        return MODE_DARK.equals(m) || MODE_LIGHT.equals(m) ? m : MODE_SYSTEM;
    }

    public static void setMode(Context c, String mode) {
        String m = MODE_DARK.equals(mode) || MODE_LIGHT.equals(mode) ? mode : MODE_SYSTEM;
        prefs(c).edit().putString(KEY_MODE, m).apply();
    }

    public static boolean isNight(Context c) {
        int uiMode = c.getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK;
        return uiMode == Configuration.UI_MODE_NIGHT_YES;
    }

    /** 在 attachBaseContext 里包一层，把显式选择的明暗模式注入资源配置。 */
    public static Context wrap(Context base) {
        final String mode = mode(base);
        if (MODE_SYSTEM.equals(mode)) return base;

        Configuration cfg = new Configuration(base.getResources().getConfiguration());
        int night = MODE_DARK.equals(mode) ? Configuration.UI_MODE_NIGHT_YES : Configuration.UI_MODE_NIGHT_NO;
        cfg.uiMode = (cfg.uiMode & ~Configuration.UI_MODE_NIGHT_MASK) | night;
        final Context themed = base.createConfigurationContext(cfg);
        return new ContextWrapper(base) {
            @Override
            public Resources getResources() {
                return themed.getResources();
            }

            @Override
            public Resources.Theme getTheme() {
                return themed.getTheme();
            }

            @Override
            public void setTheme(int resid) {
                themed.setTheme(resid);
            }
        };
    }
}
