package com.bluecench.app;
import java.io.IOException;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.util.*;
/** Finds Blue Cench devices on the same Wi-Fi or hotspot and links to them. Plain Java, so it is tested on a normal computer too. */
public final class Lan {
  public static final int PORT = 47474;
  private final Sink out; private final Links links; private final int port; private final String to;
  private volatile DatagramSocket udp; private volatile ServerSocket tcp; private volatile boolean on; private volatile byte[] mine;
  public Lan(Sink out, Links links, int port, String to) { this.out = out; this.links = links; this.port = port; this.to = to; }
  public synchronized boolean start(final String name, final String id) {
    stop(); on = true;
    try {
      final ServerSocket t = tcp = new ServerSocket(0, 16);
      final DatagramSocket u = udp = new DatagramSocket(null); u.setReuseAddress(true); u.setBroadcast(true); u.bind(new InetSocketAddress(port));
      final byte[] me = ("{\"bc\":1,\"k\":\"dev\",\"n\":" + Json.str(name) + ",\"id\":" + Json.str(id) + ",\"p\":" + t.getLocalPort() + "}").getBytes(StandardCharsets.UTF_8);
      mine = me;
      run("accept", new Runnable() { public void run() { while (on && !t.isClosed()) try { Socket s = t.accept(); s.setTcpNoDelay(true); s.setKeepAlive(true); links.add(new Links.Tcp(s), s.getInetAddress().getHostAddress(), "wifi", false); } catch (IOException e) { if (t.isClosed()) return; } } });
      run("listen", new Runnable() { public void run() { byte[] b = new byte[1024]; while (on && !u.isClosed()) try { DatagramPacket p = new DatagramPacket(b, b.length); u.receive(p); heard(new String(b, 0, p.getLength(), StandardCharsets.UTF_8), p.getAddress().getHostAddress(), id); } catch (IOException e) { if (u.isClosed()) return; } catch (RuntimeException ignored) { } } });
      run("say", new Runnable() { public void run() { while (on && !u.isClosed()) { for (InetAddress a : targets()) try { u.send(new DatagramPacket(me, me.length, a, port)); } catch (IOException ignored) { } try { Thread.sleep(3000); } catch (InterruptedException e) { return; } } } });
      return true;
    } catch (IOException e) { stop(); return false; }
  }
  private void heard(String s, String from, String me) {
    Map<String, String> m = Json.flat(s); if (!"1".equals(m.get("bc"))) return; int p = Integer.parseInt(m.get("p")); if (p < 1 || p > 65535) return; String n = cut(m.get("n"), 60), id = cut(m.get("id"), 24);
    if ("server".equals(m.get("k"))) out.event("{\"t\":\"server\",\"name\":" + Json.str(n) + ",\"url\":" + Json.str(("1".equals(m.get("s")) ? "https://" : "http://") + from + ":" + p) + "}");
    else if ("dev".equals(m.get("k")) && !me.equals(id)) { if ("1".equals(m.get("q"))) answer(from); out.event("{\"t\":\"found\",\"via\":\"wifi\",\"addr\":" + Json.str(from + ":" + p) + ",\"name\":" + Json.str(n) + ",\"id\":" + Json.str(id) + "}"); }
  }
  /** An iPhone cannot hear a broadcast, so answer it directly. */
  private void answer(String ip) { DatagramSocket u = udp; byte[] m = mine; if (u != null && m != null) try { u.send(new DatagramPacket(m, m.length, InetAddress.getByName(ip), port)); } catch (IOException ignored) { } }
  private static String cut(String s, int n) { return s == null ? "" : s.length() > n ? s.substring(0, n) : s; }
  private List<InetAddress> targets() {
    List<InetAddress> l = new ArrayList<InetAddress>();
    try { if (to != null) { l.add(InetAddress.getByName(to)); return l; } l.add(InetAddress.getByName("255.255.255.255"));
      for (NetworkInterface n : Collections.list(NetworkInterface.getNetworkInterfaces())) if (n.isUp() && !n.isLoopback()) for (InterfaceAddress a : n.getInterfaceAddresses()) if (a.getBroadcast() != null) l.add(a.getBroadcast()); } catch (Exception ignored) { }
    return l;
  }
  public void connect(String addr) throws IOException { int i = addr.lastIndexOf(':'); Socket s = new Socket(); try { s.connect(new InetSocketAddress(addr.substring(0, i), Integer.parseInt(addr.substring(i + 1))), 6000); s.setTcpNoDelay(true); s.setKeepAlive(true); } catch (IOException e) { s.close(); throw new IOException("That device did not answer."); } links.add(new Links.Tcp(s), addr, "wifi", true); }
  public synchronized void stop() { on = false; if (udp != null) udp.close(); try { if (tcp != null) tcp.close(); } catch (IOException ignored) { } udp = null; tcp = null; }
  static void run(String n, Runnable r) { Thread t = new Thread(r, "bc-" + n); t.setDaemon(true); t.start(); }
}
