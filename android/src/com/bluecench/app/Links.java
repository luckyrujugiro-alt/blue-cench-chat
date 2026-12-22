package com.bluecench.app;
import java.io.*;
import java.net.Socket;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicInteger;
/** Open links, over Wi-Fi or Bluetooth. Moves bytes only; everything in them is encrypted by the page. */
public final class Links {
  public interface Pipe { InputStream in() throws IOException; OutputStream out() throws IOException; void shut(); }
  public static final class Tcp implements Pipe { private final Socket s; public Tcp(Socket s) { this.s = s; } public InputStream in() throws IOException { return s.getInputStream(); } public OutputStream out() throws IOException { return s.getOutputStream(); } public void shut() { try { s.close(); } catch (IOException ignored) { } } }
  private final Sink sink; private final Map<String, Pipe> all = new ConcurrentHashMap<String, Pipe>(); private final AtomicInteger n = new AtomicInteger();
  public Links(Sink sink) { this.sink = sink; }
  public void add(final Pipe p, String addr, String via, boolean out) {
    if (all.size() > 60) { p.shut(); return; }
    final String id = (via.equals("bt") ? "b" : "w") + n.incrementAndGet(); all.put(id, p);
    sink.event("{\"t\":\"open\",\"conn\":\"" + id + "\",\"addr\":" + Json.str(addr) + ",\"via\":\"" + via + "\",\"out\":" + out + "}");
    Lan.run("read", new Runnable() { public void run() {
      byte[] b = new byte[16384]; try { InputStream in = p.in(); int k; while ((k = in.read(b)) > 0) sink.event("{\"t\":\"data\",\"conn\":\"" + id + "\",\"data\":\"" + Json.b64(b, k) + "\"}"); } catch (IOException ignored) { }
      all.remove(id); p.shut(); sink.event("{\"t\":\"closed\",\"conn\":\"" + id + "\"}");
    } });
  }
  public void send(String id, byte[] d) throws IOException { Pipe p = all.get(id); if (p == null) throw new IOException("closed"); synchronized (p) { OutputStream o = p.out(); o.write(d); o.flush(); } }
  public void close(String id) { Pipe p = all.get(id); if (p != null) p.shut(); }
  public void closeAll() { for (Pipe p : all.values()) p.shut(); }
}
