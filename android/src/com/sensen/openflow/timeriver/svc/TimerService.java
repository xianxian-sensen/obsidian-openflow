package com.sensen.openflow.timeriver.svc;

import android.app.*;
import android.content.*;
import android.os.*;
import android.provider.Settings;
import com.sensen.openflow.timeriver.MainActivity;
import com.sensen.openflow.timeriver.R;
import com.sensen.openflow.timeriver.core.RiverState;
import com.sensen.openflow.timeriver.core.RiverStore;

/** Background mirror: reads confirmed data.json and updates one ongoing notification. */
public final class TimerService extends Service {
    private static final int ID = 17; private static final String CHANNEL = "timer";
    private final Handler handler = new Handler(Looper.getMainLooper()); private RiverStore store;
    private final Runnable tick = new Runnable(){ public void run(){ update(); handler.postDelayed(this,2000); } };
    @Override public void onCreate(){ super.onCreate(); store=new RiverStore(this); NotificationManager nm=getSystemService(NotificationManager.class); nm.createNotificationChannel(new NotificationChannel(CHANNEL,"计时中",NotificationManager.IMPORTANCE_LOW)); startForeground(ID, notification(RiverState.IDLE)); }
    @Override public int onStartCommand(Intent i,int flags,int id){ handler.removeCallbacks(tick); handler.post(tick); return START_STICKY; }
    private void update(){ new Thread(()->{ RiverState s; try{s=store.hasVault()?store.read():RiverState.IDLE;}catch(Exception e){s=RiverState.IDLE;} final RiverState got=s; handler.post(()->{ NotificationManager nm=getSystemService(NotificationManager.class); nm.notify(ID,notification(got)); }); }).start(); }
    private Notification notification(RiverState s){ Intent open=new Intent(this,MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP); PendingIntent pi=PendingIntent.getActivity(this,1,open,PendingIntent.FLAG_IMMUTABLE|PendingIntent.FLAG_UPDATE_CURRENT); Notification.Builder b=new Notification.Builder(this,CHANNEL).setSmallIcon(R.drawable.ic_river).setContentTitle("TimeRiver").setContentIntent(pi).setOngoing(s.start>0).setOnlyAlertOnce(true); if(s.start>0){b.setContentText(s.name+" · "+clock(s.elapsed(System.currentTimeMillis())));b.setUsesChronometer(true);b.setWhen(System.currentTimeMillis()-s.elapsed(System.currentTimeMillis()));}else b.setContentText("空闲"); return b.build(); }
    private String clock(long ms){long x=Math.max(0,ms/1000),h=x/3600,m=(x%3600)/60,s=x%60;return h>0?String.format("%d:%02d:%02d",h,m,s):String.format("%02d:%02d",m,s);}
    @Override public void onDestroy(){handler.removeCallbacks(tick);super.onDestroy();}
    @Override public android.os.IBinder onBind(Intent i){return null;}
}
