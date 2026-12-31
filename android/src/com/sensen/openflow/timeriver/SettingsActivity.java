package com.sensen.openflow.timeriver;

import android.app.Activity;
import android.os.Bundle;
import android.graphics.Color;
import android.view.Gravity;
import android.widget.TextView;

public final class SettingsActivity extends Activity {
    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        TextView v = new TextView(this);
        v.setGravity(Gravity.TOP); v.setPadding(32, 40, 32, 24); v.setTextSize(15); v.setTextColor(Color.DKGRAY);
        v.setText("TimeRiver 设置与调试\n\n存储访问：将使用 SAF 授权 vault 根目录（只读）与 openflow/spool（读写）。\n\n安全边界：App 不修改河流 Markdown、任务文件或 data.json；只有 spool 批次由插件消费。\n\n系统通知和悬浮窗权限可在首页重新检查。\n\n包名：com.sensen.openflow.timeriver");
        setContentView(v);
    }
}
