package com.sensen.openflow.timeriver.ui;

import com.sensen.openflow.timeriver.core.RiverState;

/** 页面与宿主 Activity 之间的契约：页面只读状态、只发动作，不直接碰存储与权限。 */
public interface ScreenHost {

    RiverState state();

    boolean loading();

    boolean hasVault();

    boolean hasSpool();

    boolean hasNoticePermission();

    boolean canDrawOverlays();

    boolean capsuleShowing();

    /** 用户是否希望显示悬浮胶囊（独立于系统悬浮窗权限的持久开关）。 */
    boolean ballEnabled();

    void setBallEnabled(boolean enabled);

    String themeMode();

    void enqueueOp(String op);

    void pickFolder(boolean spool);

    void requestNotice();

    void openOverlay();

    void openAppNotificationSettings();

    void sendTestNotification();

    void setThemeMode(String mode);

    void selectTab(int index);

    void toast(String message);

    void refreshNow();
}
