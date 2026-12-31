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

    /** App 独立开始一段河流：写 spool start 批次，空闲时由插件消费。 */
    void startRiver(String name, String category);

    /** 是否已有本地提交、等待 Obsidian 同步的 start 请求。 */
    boolean pendingStart();

    void pickFolder(boolean spool);

    void requestNotice();

    void openOverlay();

    void openAppNotificationSettings();

    /** 通过 obsidian://openflow 协议唤起插件的某个视图（panel / river / action / report / today）。 */
    void openInObsidian(String action);

    void sendTestNotification();

    void setThemeMode(String mode);

    void selectTab(int index);

    void toast(String message);

    void refreshNow();
}
