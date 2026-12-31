package com.sensen.openflow.timeriver;

import android.Manifest;
import android.app.*;
import android.content.*;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.*;
import android.provider.Settings;
import android.view.*;
import android.graphics.PixelFormat;
import android.widget.*;
import com.sensen.openflow.timeriver.core.RiverState;
import com.sensen.openflow.timeriver.core.RiverStore;

/** TimeRiver MVP: reads data.json, writes only spool batches, and mirrors the active state. */
public final class MainActivity extends Activity {
    private static final int VAULT = 70, SPOOL = 71, NOTICE = 72;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private RiverStore store; private RiverState state = RiverState.IDLE; private String pending;
    private TextView status; private LinearLayout actions; private View capsule; private WindowManager wm;
    private final Runnable poll = new Runnable() { public void run() { refresh(); handler.postDelayed(this, 2000); } };
    @Override public void onCreate(Bundle b) { super.onCreate(b); store = new RiverStore(this); wm=getSystemService(WindowManager.class); build(); startTimerService(); }
    private void startTimerService() { Intent i = new Intent(this, com.sensen.openflow.timeriver.svc.TimerService.class); try { if (Build.VERSION.SDK_INT >= 26) startForegroundService(i); else startService(i); } catch (SecurityException ignored) { } }
    @Override protected void onResume() { super.onResume(); refresh(); handler.removeCallbacks(poll); handler.post(poll); }
    @Override protected void onPause() { handler.removeCallbacks(poll); hideCapsule(); super.onPause(); }
    private void build() {
        ScrollView scroll=new ScrollView(this); LinearLayout root=new LinearLayout(this); root.setOrientation(LinearLayout.VERTICAL); root.setPadding(dp(20),dp(24),dp(20),dp(20)); scroll.addView(root);
        TextView title=text(root,"TimeRiver",28); title.setTextColor(0xff177cb0); text(root,"OpenFlow 伴生河流 · 只读状态，spool 写动作",14);
        status=text(root,"正在检查授权…",18); actions=new LinearLayout(this); actions.setOrientation(LinearLayout.VERTICAL); root.addView(actions);
        Button vault=button(root,"授权 OpenFlow 知识库（只读）",v->pick(false)); Button spool=button(root,"授权 openflow/spool（读写）",v->pick(true));
        Button notice=button(root,"开启系统通知",v->requestNotice()); Button overlay=button(root,"开启悬浮窗",v->openOverlay()); Button preview=button(root,"显示悬浮胶囊",v->showCapsule());
        setContentView(scroll); refresh();
    }
    private void refresh() {
        new Thread(() -> { RiverState s; try{s=store.hasVault()?store.read():RiverState.IDLE;}catch(Exception e){s=RiverState.IDLE;} final RiverState got=s; runOnUiThread(()->render(got)); }).start();
    }
    private void render(RiverState s) { state=s; boolean active=s.start>0; String p=store.hasSpool()?"spool 已授权":"spool 未授权"; String v=store.hasVault()?"知识库已授权":"知识库未授权"; status.setText(v+" · "+p+"\n"+(active?s.name+" · "+clock(s.elapsed(System.currentTimeMillis())):("空闲"))+(s.pausedAt>0?" · 已暂停":"")); actions.removeAllViews();
        if(active && store.hasSpool()) { if(s.pausedAt>0) action("继续", "resume"); else action("暂停", "pause"); action("停止", "stop"); }
        if(active && Settings.canDrawOverlays(this)) showCapsule(); else hideCapsule();
    }
    private void action(String label,String op){ Button b=new Button(this); b.setText(label); b.setOnClickListener(v->enqueue(op)); actions.addView(b); }
    private void enqueue(String op) { if(state.start==0)return; new Thread(()->{try{String f=store.enqueue(op,System.currentTimeMillis(),state); pending=f; runOnUiThread(()->{toast("已排队："+op); render(state);});}catch(Exception e){runOnUiThread(()->toast(e.getMessage()));}}).start(); }
    private void pick(boolean spool){ startActivityForResult(store.picker(spool),spool?SPOOL:VAULT); }
    @Override protected void onActivityResult(int r,int c,Intent d){super.onActivityResult(r,c,d);if(c!=RESULT_OK)return;try{store.accept(r==SPOOL,d);refresh();}catch(Exception e){toast(e.getMessage());}}
    private void requestNotice(){if(Build.VERSION.SDK_INT>=33)requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS},NOTICE);else startActivity(new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE,getPackageName()));}
    private void openOverlay(){try{startActivity(new Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION,Uri.parse("package:"+getPackageName())));}catch(Exception e){toast("请到系统设置开启悬浮窗");}}
    private void showCapsule(){if(capsule!=null||!Settings.canDrawOverlays(this)||state.start==0)return; TextView v=new TextView(this);v.setTextColor(Color.WHITE);v.setGravity(Gravity.CENTER);v.setPadding(dp(14),0,dp(14),0);v.setBackground(round(state.color));v.setOnClickListener(x->hideCapsule());WindowManager.LayoutParams p=new WindowManager.LayoutParams(-2,dp(42),WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY,WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE,PixelFormat.TRANSLUCENT);p.gravity=Gravity.TOP|Gravity.CENTER_HORIZONTAL;p.y=dp(8);try{wm.addView(v,p);capsule=v;}catch(Exception e){}}
    private void hideCapsule(){if(capsule!=null){try{wm.removeView(capsule);}catch(Exception e){}capsule=null;}}
    private GradientDrawable round(int c){GradientDrawable g=new GradientDrawable();g.setColor(c);g.setCornerRadius(dp(24));return g;}
    private TextView text(LinearLayout r,String s,int z){TextView t=new TextView(this);t.setText(s);t.setTextSize(z);t.setPadding(0,dp(8),0,dp(8));r.addView(t);return t;}
    private Button button(LinearLayout r,String s,View.OnClickListener l){Button b=new Button(this);b.setText(s);b.setOnClickListener(l);r.addView(b);return b;}
    private int dp(int x){return Math.round(x*getResources().getDisplayMetrics().density);} private void toast(String s){Toast.makeText(this,s==null?"操作失败":s,Toast.LENGTH_LONG).show();}
    private String clock(long ms){long sec=Math.max(0,ms/1000),h=sec/3600,m=(sec%3600)/60,s=sec%60;return h>0?String.format("%d:%02d:%02d",h,m,s):String.format("%02d:%02d",m,s);}
}
