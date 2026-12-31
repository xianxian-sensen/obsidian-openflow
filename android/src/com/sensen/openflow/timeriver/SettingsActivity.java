package com.sensen.openflow.timeriver;

import android.content.Intent;
import android.os.Bundle;

import com.sensen.openflow.timeriver.ui.FlowActivity;

/** 兼容入口：旧的「设置与调试」独立页现在并入主界面的「设置」页签。 */
public final class SettingsActivity extends FlowActivity {

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        startActivity(new Intent(this, MainActivity.class)
                .putExtra(MainActivity.EXTRA_TAB, 2)
                .addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP));
        finish();
    }
}
