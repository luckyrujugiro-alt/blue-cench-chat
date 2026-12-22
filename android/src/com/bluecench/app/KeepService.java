package com.bluecench.app;
import android.app.*;
import android.content.*;
import android.content.pm.ServiceInfo;
import android.os.*;
/** Keeps nearby chat reachable while another app is open. Shows a quiet notification, as Android requires. */
public class KeepService extends Service {
  @Override public IBinder onBind(Intent i) { return null; }
  @Override public int onStartCommand(Intent i, int f, int id) {
    PendingIntent p = PendingIntent.getActivity(this, 0, new Intent(this, MainActivity.class), PendingIntent.FLAG_IMMUTABLE);
    Notification.Builder b = Build.VERSION.SDK_INT >= 26 ? new Notification.Builder(this, "nearby") : new Notification.Builder(this);
    Notification n = b.setSmallIcon(android.R.drawable.stat_sys_data_bluetooth).setContentTitle("Nearby is on").setContentText("People around you can reach you without internet.").setContentIntent(p).setOngoing(true).build();
    try { if (Build.VERSION.SDK_INT >= 29) startForeground(1, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_CONNECTED_DEVICE); else startForeground(1, n); } catch (RuntimeException e) { stopSelf(); }
    return START_NOT_STICKY;
  }
}
