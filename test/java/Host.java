import com.bluecench.app.*; import java.io.*; import java.util.*;
/** Test only: runs the Android network classes on a normal computer. Lines in: id TAB method TAB a TAB b */
public class Host { public static void main(String[] x) throws Exception {
  final PrintStream o = new PrintStream(new FileOutputStream(FileDescriptor.out), true, "UTF-8"); Sink s = new Sink() { public void event(String j) { synchronized (o) { o.println(j); } } }; final Links l = new Links(s); final Lan n = new Lan(s, l, Integer.parseInt(x[0]), "127.255.255.255");
  BufferedReader r = new BufferedReader(new InputStreamReader(System.in, "UTF-8")); String q; while ((q = r.readLine()) != null) { String[] a = q.split("\t", -1); String e = ""; try { if (a[1].equals("start")) n.start(a[2], a[3]); else if (a[1].equals("connect")) n.connect(a[2]); else if (a[1].equals("send")) l.send(a[2], Json.unb64(a[3])); else if (a[1].equals("close")) l.close(a[2]); else if (a[1].equals("stop")) { n.stop(); l.closeAll(); } } catch (Exception z) { e = "" + z.getMessage(); } s.event("{\"r\":" + a[0] + ",\"e\":" + Json.str(e) + "}"); }
} }
