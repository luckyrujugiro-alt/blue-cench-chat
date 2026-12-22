package com.bluecench.app;
import android.annotation.SuppressLint;
import android.bluetooth.*;
import android.content.*;
import java.io.*;
import java.util.*;
/** Bluetooth: listens for other Blue Cench devices, finds devices around, and opens links to them. */
@SuppressLint("MissingPermission")
final class Bt {
  static final UUID ID = UUID.fromString("b1c3ec4a-7a11-4e2f-9d6b-47474b43454e");
  private final Context c; private final Sink out; private final Links links; private volatile boolean on; private volatile BluetoothServerSocket srv; private BroadcastReceiver rx;
  Bt(Context c, Sink out, Links links) { this.c = c.getApplicationContext(); this.out = out; this.links = links; }
  BluetoothAdapter radio() { BluetoothManager m = (BluetoothManager) c.getSystemService(Context.BLUETOOTH_SERVICE); return m == null ? null : m.getAdapter(); }
  private void state(boolean ok, String note) { out.event("{\"t\":\"state\",\"bt\":" + ok + ",\"note\":" + Json.str(note) + "}"); }
  boolean ready() { try { BluetoothAdapter a = radio(); return a != null && a.isEnabled(); } catch (SecurityException e) { return false; } }
  synchronized boolean start() {
    if (rx == null) {
      rx = new BroadcastReceiver() { @Override public void onReceive(Context x, Intent i) { try {
        String a = i.getAction();
        if (BluetoothDevice.ACTION_FOUND.equals(a) || BluetoothDevice.ACTION_NAME_CHANGED.equals(a)) { BluetoothDevice d = i.getParcelableExtra(BluetoothDevice.EXTRA_DEVICE); if (d != null && d.getName() != null) found(d); }
        else if (BluetoothAdapter.ACTION_STATE_CHANGED.equals(a)) { int s = i.getIntExtra(BluetoothAdapter.EXTRA_STATE, 0); if (s == BluetoothAdapter.STATE_ON && on) listen(); else if (s == BluetoothAdapter.STATE_OFF) state(false, "Bluetooth is off"); }
      } catch (SecurityException e) { state(false, "Bluetooth is not allowed yet"); } } };
      IntentFilter f = new IntentFilter(BluetoothDevice.ACTION_FOUND); f.addAction(BluetoothDevice.ACTION_NAME_CHANGED); f.addAction(BluetoothAdapter.ACTION_STATE_CHANGED); if (android.os.Build.VERSION.SDK_INT >= 33) c.registerReceiver(rx, f, 2 /* RECEIVER_EXPORTED: Bluetooth news comes from the system */); else c.registerReceiver(rx, f);
    }
    on = true; return listen();
  }
  private synchronized boolean listen() {
    shut(srv); srv = null;
    BluetoothAdapter a = radio(); if (a == null) { state(false, "This device has no Bluetooth"); return false; }
    try {
      if (!a.isEnabled()) { state(false, "Bluetooth is off"); return false; }
      final BluetoothServerSocket s = srv = a.listenUsingInsecureRfcommWithServiceRecord("Blue Cench", ID); state(true, "");
      Lan.run("bt-accept", new Runnable() { public void run() { while (on && srv == s) try { BluetoothSocket k = s.accept(); links.add(new P(k), k.getRemoteDevice().getAddress(), "bt", false); } catch (IOException e) { return; } catch (SecurityException e) { return; } } });
      return true;
    } catch (SecurityException e) { state(false, "Bluetooth is not allowed yet"); } catch (IOException e) { state(false, "Bluetooth is busy"); }
    return false;
  }
  private void found(BluetoothDevice d) { out.event("{\"t\":\"found\",\"via\":\"bt\",\"addr\":" + Json.str(d.getAddress()) + ",\"name\":" + Json.str(d.getName()) + ",\"paired\":" + (d.getBondState() == BluetoothDevice.BOND_BONDED) + "}"); }
  /** Lists paired devices at once, then the ones around. Takes about 12 seconds. */
  void scan() throws IOException, InterruptedException {
    BluetoothAdapter a = radio(); if (a == null || !a.isEnabled()) return;
    for (BluetoothDevice d : a.getBondedDevices()) found(d);
    if (a.isDiscovering()) a.cancelDiscovery(); if (!a.startDiscovery()) return;
    for (int i = 0; i < 26; i++) { Thread.sleep(500); if (i > 2 && !a.isDiscovering()) break; }
  }
  void connect(String addr) throws IOException {
    BluetoothAdapter a = radio(); if (a == null || !a.isEnabled()) throw new IOException("Bluetooth is off."); a.cancelDiscovery(); BluetoothDevice d = a.getRemoteDevice(addr); BluetoothSocket s = null;
    for (int t = 0; t < 3; t++) try { s = t == 0 ? d.createInsecureRfcommSocketToServiceRecord(ID) : t == 1 ? d.createRfcommSocketToServiceRecord(ID) : (BluetoothSocket) BluetoothDevice.class.getMethod("createRfcommSocket", int.class).invoke(d, 22); s.connect(); links.add(new P(s), addr, "bt", true); return; } catch (SecurityException e) { throw new IOException("Bluetooth is not allowed yet."); } catch (Exception e) { if (s != null) try { s.close(); } catch (IOException ignored) { } }
    throw new IOException("That device did not answer.");
  }
  synchronized void stop() { on = false; shut(srv); srv = null; if (rx != null) { try { c.unregisterReceiver(rx); } catch (IllegalArgumentException ignored) { } rx = null; } try { BluetoothAdapter a = radio(); if (a != null && a.isDiscovering()) a.cancelDiscovery(); } catch (SecurityException ignored) { } }
  private static void shut(BluetoothServerSocket s) { if (s != null) try { s.close(); } catch (IOException ignored) { } }
  private static final class P implements Links.Pipe { private final BluetoothSocket s; P(BluetoothSocket s) { this.s = s; } public InputStream in() throws IOException { return s.getInputStream(); } public OutputStream out() throws IOException { return s.getOutputStream(); } public void shut() { try { s.close(); } catch (IOException ignored) { } } }
}
